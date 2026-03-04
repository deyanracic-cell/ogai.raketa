import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { wrapWithSecurity } from "../_shared/security-prompt.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface ChatRequest {
  messages: { role: "user" | "assistant"; content: string }[];
  stepId: string;
  sessionId?: string;
  documentContent?: string;
  fileAttachments?: { name: string; mimeType: string; base64: string }[];
  outputArtifactName?: string;
  conceptCloud?: string[];
  selectedOntologyIds?: string[];
  testPreprocessing?: boolean;
  testToolId?: string;
}

interface McpToolDef {
  id: string;
  name: string;
  description: string | null;
  config: {
    url?: string;
    auth_type?: string;
    auth_config?: Record<string, string>;
    headers?: Record<string, string>;
  };
  tool_type: string;
}

interface StepArtifactTool {
  artifact_id: string;
  domain_tool_id: string;
  direction: string;
}

// ── Helper: call MCP tool ───────────────────────────────────
async function callMcpTool(
  tool: McpToolDef,
  methodName: string,
  args: Record<string, unknown>
): Promise<any> {
  if (!tool.config?.url) throw new Error(`Tool ${tool.name} has no URL`);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(tool.config.headers || {}),
  };

  if (tool.config.auth_type === "bearer" && tool.config.auth_config?.token) {
    headers["Authorization"] = `Bearer ${tool.config.auth_config.token}`;
  } else if (tool.config.auth_type === "api_key" && tool.config.auth_config?.key && tool.config.auth_config?.header_name) {
    headers[tool.config.auth_config.header_name] = tool.config.auth_config.key;
  }

  // For API tools (like Wikipedia), make a direct GET/POST call
  if (tool.tool_type === "api") {
    const url = new URL(tool.config.url);
    for (const [k, v] of Object.entries(args)) {
      url.searchParams.set(k, String(v));
    }
    const res = await fetch(url.toString(), { headers });
    if (!res.ok) throw new Error(`API ${tool.name} returned ${res.status}`);
    return await res.json();
  }

  // For MCP tools, use JSON-RPC
  // 1. Initialize
  const initRes = await fetch(tool.config.url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "ogai-runtime", version: "1.0.0" } },
    }),
  });
  if (!initRes.ok) throw new Error(`MCP init failed: ${initRes.status}`);
  const initData = await initRes.json();
  const sessionId = initRes.headers.get("mcp-session-id");

  // 2. Notify initialized
  await fetch(tool.config.url, {
    method: "POST",
    headers: { ...headers, ...(sessionId ? { "mcp-session-id": sessionId } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
  }).then(r => r.text()).catch(() => {});

  // 3. Call tool
  const callRes = await fetch(tool.config.url, {
    method: "POST",
    headers: { ...headers, ...(sessionId ? { "mcp-session-id": sessionId } : {}) },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 2,
      method: "tools/call",
      params: { name: methodName, arguments: args },
    }),
  });
  if (!callRes.ok) throw new Error(`MCP call failed: ${callRes.status}`);
  const callData = await callRes.json();
  return callData.result;
}

// ── Helper: list available methods from a tool ──────────────
async function listToolMethods(tool: McpToolDef): Promise<{ name: string; description?: string; inputSchema?: any }[]> {
  if (!tool.config?.url) return [];

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(tool.config.headers || {}),
  };

  if (tool.config.auth_type === "bearer" && tool.config.auth_config?.token) {
    headers["Authorization"] = `Bearer ${tool.config.auth_config.token}`;
  } else if (tool.config.auth_type === "api_key" && tool.config.auth_config?.key && tool.config.auth_config?.header_name) {
    headers[tool.config.auth_config.header_name] = tool.config.auth_config.key;
  }

  if (tool.tool_type === "api") {
    // For REST APIs, return a rich description using the tool's DB description
    const apiDescription = [
      tool.description || "REST API",
      `Базовый URL: ${tool.config.url}`,
      "Аргументы передаются как query-параметры (query string) в GET-запрос.",
      "Этот метод можно указать НЕСКОЛЬКО РАЗ с разными параметрами, чтобы получить разные данные по одному запросу.",
    ].join(" ");

    return [{
      name: "request",
      description: apiDescription,
      inputSchema: {
        type: "object",
        description: "Query-параметры для API запроса. Определяются на основе описания API и запроса пользователя.",
        properties: {
          __note: { type: "string", description: "Укажи реальные query-параметры API вместо этого поля" }
        }
      }
    }];
  }

  try {
    // MCP: initialize → list tools
    const initRes = await fetch(tool.config.url, {
      method: "POST", headers,
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "ogai-discovery", version: "1.0.0" } },
      }),
    });
    if (!initRes.ok) return [];
    const sessionId = initRes.headers.get("mcp-session-id");

    await fetch(tool.config.url, {
      method: "POST",
      headers: { ...headers, ...(sessionId ? { "mcp-session-id": sessionId } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    }).then(r => r.text()).catch(() => {});

    const toolsRes = await fetch(tool.config.url, {
      method: "POST",
      headers: { ...headers, ...(sessionId ? { "mcp-session-id": sessionId } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    });
    if (!toolsRes.ok) return [];
    const toolsData = await toolsRes.json();
    return (toolsData.result?.tools || []).map((t: any) => ({
      name: t.name,
      description: t.description || null,
      inputSchema: t.inputSchema || null,
    }));
  } catch {
    return [];
  }
}

// ── Helper: non-streaming AI call for pre/post processing ───
async function callAI(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userMessage: string
): Promise<{ content: string; inputTokens: number; outputTokens: number }> {
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: wrapWithSecurity(systemPrompt) },
        { role: "user", content: userMessage },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`AI call failed (${res.status}): ${err.substring(0, 200)}`);
  }

  const data = await res.json();
  return {
    content: data.choices?.[0]?.message?.content || "",
    inputTokens: data.usage?.prompt_tokens || 0,
    outputTokens: data.usage?.completion_tokens || 0,
  };
}

// ── Helper: log AI request ──────────────────────────────────
async function logAiRequest(
  supabase: any,
  params: {
    userId: string;
    sessionId?: string;
    stepId?: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    responseTimeMs: number;
    status: string;
    errorMessage?: string;
  }
) {
  const totalTokens = params.inputTokens + params.outputTokens;
  const costCredits = (totalTokens / 1000) * 0.0001;
  await supabase.from("ai_request_logs").insert({
    user_id: params.userId,
    session_id: params.sessionId || null,
    step_id: params.stepId || null,
    model: params.model,
    input_tokens: params.inputTokens,
    output_tokens: params.outputTokens,
    total_tokens: totalTokens,
    cost_credits: costCredits,
    response_time_ms: params.responseTimeMs,
    status: params.status,
    error_message: params.errorMessage?.substring(0, 500) || null,
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  
  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    // Get auth token and verify user (MANDATORY)
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);
    const supabaseAuth = createClient(SUPABASE_URL!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: authError } = await supabaseAuth.auth.getClaims(token);
    if (authError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = claimsData.claims.sub as string;

    // Check token balance
    const { data: balance } = await supabase
      .from("user_balances")
      .select("token_balance")
      .eq("user_id", userId)
      .single();

    if ((balance?.token_balance ?? 0) < 1) {
      return new Response(JSON.stringify({ 
        error: "Недостаточно токенов на балансе. Обратитесь к администратору для пополнения.",
        code: "INSUFFICIENT_BALANCE"
      }), {
        status: 402,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { 
      messages, 
      stepId, 
      sessionId, 
      documentContent: clientDocumentContent,
      fileAttachments,
      outputArtifactName: clientOutputName,
      conceptCloud: clientConceptCloud,
      selectedOntologyIds,
      testPreprocessing,
      testToolId,
    }: ChatRequest = await req.json();

    // Parse binary file attachments (PDF etc.) into text
    let documentContent = clientDocumentContent;
    if (fileAttachments && fileAttachments.length > 0) {
      const parsedParts: string[] = [];
      for (const att of fileAttachments) {
        if (att.mimeType === 'application/pdf' || att.name.endsWith('.pdf')) {
          try {
            const { extractText } = await import("npm:unpdf@0.12.1");
            const binaryStr = atob(att.base64);
            const bytes = new Uint8Array(binaryStr.length);
            for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
            const { text } = await extractText(bytes);
            parsedParts.push(`--- ${att.name} ---\n${text}`);
          } catch (e) {
            console.error(`Failed to parse PDF ${att.name}:`, e);
            parsedParts.push(`--- ${att.name} ---\n[Ошибка при чтении PDF: ${e instanceof Error ? e.message : String(e)}]`);
          }
        } else {
          // Try to decode as text
          try {
            const text = atob(att.base64);
            parsedParts.push(`--- ${att.name} ---\n${text}`);
          } catch {
            parsedParts.push(`--- ${att.name} ---\n[Не удалось прочитать файл]`);
          }
        }
      }
      const parsedText = parsedParts.join('\n\n');
      documentContent = documentContent 
        ? documentContent + '\n\n' + parsedText 
        : parsedText;
      if (documentContent.length > 50000) {
        documentContent = documentContent.substring(0, 50000) + "\n...[документ обрезан]";
      }
    }

    // ══════════════════════════════════════════════════════════════
    // TEST PREPROCESSING MODE — standalone test for a specific tool
    // ══════════════════════════════════════════════════════════════
    if (testPreprocessing && testToolId) {
      const testStart = Date.now();
      const preprocessLogs: any[] = [];

      try {
        // Load tool
        const { data: toolRow, error: toolErr } = await supabase
          .from("domain_tools")
          .select("id, name, description, config, tool_type")
          .eq("id", testToolId)
          .single();

        if (toolErr || !toolRow) {
          return new Response(JSON.stringify({ error: "Tool not found" }), {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const testTool: McpToolDef = {
          id: toolRow.id,
          name: toolRow.name,
          description: toolRow.description,
          config: (toolRow.config as any) || {},
          tool_type: toolRow.tool_type,
        };

        // Load prompts
        const [{ data: discoveryPromptData }, { data: transformPromptData }] = await Promise.all([
          supabase.from("prompts").select("content, model").eq("name", "mcp-preprocessor").single(),
          supabase.from("prompts").select("content, model").eq("name", "mcp-preprocessor-transform").single(),
        ]);

        if (!discoveryPromptData?.content) {
          return new Response(JSON.stringify({ error: 'Промпт "mcp-preprocessor" не найден' }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Step 1: Discover methods
        const discoverStart = Date.now();
        preprocessLogs.push({ stage: "Обнаружение методов", status: "running", message: `Запрос списка методов ${testTool.name}...` });

        let methods: any[] = [];
        try {
          methods = await listToolMethods(testTool);
          preprocessLogs[preprocessLogs.length - 1] = {
            stage: "Обнаружение методов",
            status: "success",
            message: `Найдено ${methods.length} метод(ов)`,
            durationMs: Date.now() - discoverStart,
            content: methods.map((m: any) => `**${m.name}**: ${m.description || '—'}`).join('\n'),
          };
        } catch (e) {
          preprocessLogs[preprocessLogs.length - 1] = {
            stage: "Обнаружение методов",
            status: "error",
            message: e instanceof Error ? e.message : String(e),
            durationMs: Date.now() - discoverStart,
          };
          return new Response(JSON.stringify({ preprocessLogs }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Step 2: Load ontology from step (optional)
        let testOntologyContent = "";
        if (stepId) {
          const { data: ontRows } = await supabase
            .from("step_domain_ontologies")
            .select("ontology_id, ontologies(name, ttl_content)")
            .eq("step_id", stepId);
          const parts: string[] = [];
          for (const r of (ontRows || []) as any[]) {
            if (r.ontologies?.ttl_content) parts.push(`# ${r.ontologies.name}\n${r.ontologies.ttl_content}`);
          }
          testOntologyContent = parts.join("\n\n");
        }

        // Step 3: AI decides which methods to call
        const aiStart = Date.now();
        preprocessLogs.push({ stage: "AI: выбор методов", status: "running", message: "AI анализирует методы через призму онтологии..." });

        const methodsDescription = methods.length > 0
          ? methods.map((m: any) => `- **${m.name}**: ${m.description || 'нет описания'}\n  Schema: ${JSON.stringify(m.inputSchema || {})}`).join("\n")
          : testTool.description || "Нет доступных методов";

        const userQuery = messages[messages.length - 1]?.content || "";

        const discoveryPrompt = discoveryPromptData.content
          .replace(/\{\{TOOL_TYPE\}\}/g, testTool.tool_type || "api")
          .replace(/\{\{TOOL_NAME\}\}/g, testTool.name)
          .replace(/\{\{ARTIFACT_NAME\}\}/g, "тестовый документ")
          .replace(/\{\{TOOL_METHODS\}\}/g, methodsDescription)
          .replace(/\{\{ONTOLOGY_SECTION\}\}/g, testOntologyContent || "Онтология не задана")
          .replace(/\{\{USER_QUERY\}\}/g, userQuery);

        const discoveryResult = await callAI(
          LOVABLE_API_KEY!,
          discoveryPromptData.model || "google/gemini-3-flash-preview",
          discoveryPrompt,
          `Определи какие методы инструмента "${testTool.name}" нужно вызвать.`
        );

        // Parse
        let calls: { method: string; args: Record<string, unknown> }[] = [];
        let reasoning = "";
        try {
          const mdMatch = discoveryResult.content.match(/```json\s*([\s\S]*?)\s*```/);
          const rawMatch = discoveryResult.content.match(/\{[\s\S]*"calls"[\s\S]*\}/);
          const jsonStr = mdMatch ? mdMatch[1] : (rawMatch ? rawMatch[0] : null);
          if (jsonStr) {
            const parsed = JSON.parse(jsonStr);
            calls = parsed.calls || [];
            reasoning = parsed.reasoning || "";
          }
        } catch {
          // ignore parse error
        }

        preprocessLogs[preprocessLogs.length - 1] = {
          stage: "AI: выбор методов",
          status: "success",
          message: `Запланировано ${calls.length} вызов(ов)`,
          durationMs: Date.now() - aiStart,
          tokens: { input: discoveryResult.inputTokens, output: discoveryResult.outputTokens },
          content: reasoning
            ? `**Обоснование:** ${reasoning}\n\n**Запланированные вызовы:**\n${calls.map((c, i) => `${i + 1}. \`${c.method}\`: \`${JSON.stringify(c.args)}\``).join('\n')}`
            : `**Запланированные вызовы:**\n${calls.map((c, i) => `${i + 1}. \`${c.method}\`: \`${JSON.stringify(c.args)}\``).join('\n')}`,
        };

        if (calls.length === 0) {
          preprocessLogs.push({
            stage: "Результат",
            status: "error",
            message: "AI не запланировал ни одного вызова",
            content: discoveryResult.content.substring(0, 500),
          });
          return new Response(JSON.stringify({ preprocessLogs }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Step 4: Execute calls and collect results
        const rawResults: { method: string; args: Record<string, unknown>; data: any }[] = [];
        for (const call of calls) {
          const callStart = Date.now();
          const callLabel = `Вызов: ${call.method}(${Object.entries(call.args || {}).map(([k,v]) => `${k}=${String(v).substring(0,30)}`).join(', ')})`;
          preprocessLogs.push({ stage: callLabel, status: "running", message: "Выполнение запроса..." });
          try {
            const result = await callMcpTool(testTool, call.method, call.args || {});
            const resultStr = JSON.stringify(result, null, 2);
            rawResults.push({ method: call.method, args: call.args, data: result });
            preprocessLogs[preprocessLogs.length - 1] = {
              stage: callLabel,
              status: "success",
              message: `Получено ${resultStr.length} символов`,
              durationMs: Date.now() - callStart,
              content: "```json\n" + resultStr.substring(0, 2000) + (resultStr.length > 2000 ? "\n... (truncated)" : "") + "\n```",
              rawContent: resultStr,
            };
          } catch (e) {
            preprocessLogs[preprocessLogs.length - 1] = {
              stage: callLabel,
              status: "error",
              message: e instanceof Error ? e.message : String(e),
              durationMs: Date.now() - callStart,
            };
          }
        }

        // Step 5: AI transforms raw data → Markdown (using mcp-preprocessor-transform prompt)
        if (transformPromptData?.content && rawResults.length > 0) {
          const transformStart = Date.now();
          preprocessLogs.push({ stage: "AI: трансформация в Markdown", status: "running", message: "AI преобразует данные по онтологии..." });

          try {
            const rawDataForTransform = rawResults.map(r =>
              `### ${r.method}(${JSON.stringify(r.args)})\n${JSON.stringify(r.data, null, 2).substring(0, 3000)}`
            ).join("\n\n---\n\n");

            const transformPrompt = transformPromptData.content
              .replace(/\{\{TOOL_TYPE\}\}/g, testTool.tool_type || "api")
              .replace(/\{\{TOOL_NAME\}\}/g, testTool.name)
              .replace(/\{\{ARTIFACT_NAME\}\}/g, "тестовый документ")
              .replace(/\{\{ONTOLOGY_SECTION\}\}/g, testOntologyContent || "Онтология не задана")
              .replace(/\{\{USER_QUERY\}\}/g, userQuery)
              .replace(/\{\{RAW_DATA\}\}/g, rawDataForTransform);

            const transformResult = await callAI(
              LOVABLE_API_KEY!,
              transformPromptData.model || "google/gemini-3-flash-preview",
              transformPrompt,
              `Преобразуй данные от инструмента "${testTool.name}" в структурированный Markdown-документ.`
            );

            preprocessLogs[preprocessLogs.length - 1] = {
              stage: "AI: трансформация в Markdown",
              status: "success",
              message: `Markdown сформирован (${transformResult.content.length} симв.)`,
              durationMs: Date.now() - transformStart,
              tokens: { input: transformResult.inputTokens, output: transformResult.outputTokens },
              content: transformResult.content,
              rawContent: transformResult.content,
            };

            // Step 6: Generate TTL from Markdown + ontology
            if (testOntologyContent) {
              const ttlStart = Date.now();
              preprocessLogs.push({ stage: "AI: генерация TTL", status: "running", message: "AI создаёт экземпляры онтологии из извлечённых данных..." });

              try {
                const ttlSystemPrompt = `Ты эксперт по OWL/RDF онтологиям. На основе структурированных данных и базовой онтологии создай набор RDF-экземпляров в формате Turtle (TTL).

Правила:
- Используй префикс @prefix : <http://example.org/instance#>
- Создавай только экземпляры (individuals), не изменяй схему онтологии
- Используй русские rdfs:label для всех экземпляров
- Добавляй rdfs:comment с кратким описанием
- Указывай типы (rdf:type) из онтологии
- Связывай экземпляры между собой через свойства онтологии

Базовая онтология:
${testOntologyContent.substring(0, 3000)}`;

                const ttlResult = await callAI(
                  LOVABLE_API_KEY!,
                  "google/gemini-3-flash-preview",
                  ttlSystemPrompt,
                  `Данные для создания TTL-экземпляров:\n\n${transformResult.content.substring(0, 3000)}`
                );

                // Extract TTL from response
                const ttlMatch = ttlResult.content.match(/```(?:turtle|ttl)?\s*([\s\S]*?)\s*```/);
                const ttlContent = ttlMatch ? ttlMatch[1] : ttlResult.content;

                preprocessLogs[preprocessLogs.length - 1] = {
                  stage: "AI: генерация TTL",
                  status: "success",
                  message: `TTL сформирован (${ttlContent.length} симв.)`,
                  durationMs: Date.now() - ttlStart,
                  tokens: { input: ttlResult.inputTokens, output: ttlResult.outputTokens },
                  content: "```turtle\n" + ttlContent + "\n```",
                  rawContent: ttlContent,
                };
              } catch (e) {
                preprocessLogs[preprocessLogs.length - 1] = {
                  stage: "AI: генерация TTL",
                  status: "error",
                  message: e instanceof Error ? e.message : String(e),
                  durationMs: Date.now() - ttlStart,
                };
              }
            }
          } catch (e) {
            preprocessLogs[preprocessLogs.length - 1] = {
              stage: "AI: трансформация в Markdown",
              status: "error",
              message: e instanceof Error ? e.message : String(e),
              durationMs: Date.now() - transformStart,
            };
          }
        }

        preprocessLogs.push({
          stage: "✓ Пайплайн завершён",
          status: "success",
          message: `Все этапы выполнены за ${Date.now() - testStart}мс`,
          durationMs: Date.now() - testStart,
        });

        return new Response(JSON.stringify({ preprocessLogs }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } catch (e) {
        preprocessLogs.push({
          stage: "Ошибка",
          status: "error",
          message: e instanceof Error ? e.message : String(e),
        });
        return new Response(JSON.stringify({ preprocessLogs }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // ── Fetch step context from DB ──────────────────────────────
    let inputArtifactNames: string[] = [];
    let outputArtifactName = clientOutputName || "";
    let ontologyContent = "";
    let conceptCloud: string[] = clientConceptCloud || [];
    let agentSystemPrompt: string | null = null;
    let agentPromptId: string | null = null;
    let agentTools: string[] = [];
    let outputTemplateSection = "";
    let artifactOntologyContent = "";

    // MCP runtime data
    let stepToolDefs: McpToolDef[] = [];
    let stepArtifactTools: StepArtifactTool[] = [];
    let allDomainTools: McpToolDef[] = [];

    if (stepId) {
      // Verify user has access to this step's workflow via account membership
      const { data: stepAccess, error: accessError } = await supabase
        .from("steps")
        .select("id, workflows(project_id, projects(domain_id, domains(account_id)))")
        .eq("id", stepId)
        .single();

      if (accessError || !stepAccess) {
        return new Response(JSON.stringify({ error: "Step not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const accountId = (stepAccess as any).workflows?.projects?.domains?.account_id;
      const projectId = (stepAccess as any).workflows?.project_id;
      if (accountId) {
        const { data: membership } = await supabase
          .from("account_members")
          .select("role")
          .eq("account_id", accountId)
          .eq("user_id", userId)
          .single();

        if (!membership) {
          // Check if user is a project member
          let isProjectMember = false;
          if (projectId) {
            const { data: projMember } = await supabase
              .from("project_members")
              .select("role")
              .eq("project_id", projectId)
              .eq("user_id", userId)
              .single();
            isProjectMember = !!projMember;
          }

          if (!isProjectMember) {
            const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
            if (!isAdmin) {
              return new Response(JSON.stringify({ error: "Forbidden" }), {
                status: 403,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
              });
            }
          }
        }
      }

      // Fetch in parallel: input artifacts, output artifacts, agent, step ontologies, step tools, step artifact tools
      const [inputRes, outputRes, agentRes, ontologiesRes, stepToolsRes, stepArtToolsRes] = await Promise.all([
        supabase
          .from("step_input_artifacts")
          .select("artifact_id, artifacts(name, description)")
          .eq("step_id", stepId),
        supabase
          .from("step_output_artifacts")
          .select("artifact_id, artifacts(name, description)")
          .eq("step_id", stepId),
        supabase
          .from("agents")
          .select("system_prompt, prompt_id, tools")
          .eq("step_id", stepId)
          .maybeSingle(),
        supabase
          .from("step_domain_ontologies")
          .select("ontology_id, ontologies(id, name, ttl_content, concept_cloud)")
          .eq("step_id", stepId),
        supabase
          .from("step_tools")
          .select("domain_tool_id, domain_tools(id, name, description, config, tool_type, is_enabled)")
          .eq("step_id", stepId)
          .eq("is_enabled", true),
        supabase
          .from("step_artifact_tools")
          .select("artifact_id, domain_tool_id, direction, domain_tools(id, name, description, config, tool_type)")
          .eq("step_id", stepId),
      ]);

      // Build step tool definitions
      stepToolDefs = ((stepToolsRes.data || []) as any[])
        .filter((r: any) => r.domain_tools?.is_enabled)
        .map((r: any) => ({
          id: r.domain_tools.id,
          name: r.domain_tools.name,
          description: r.domain_tools.description,
          config: r.domain_tools.config || {},
          tool_type: r.domain_tools.tool_type,
        }));

      // Build step artifact tools
      stepArtifactTools = ((stepArtToolsRes.data || []) as any[]).map((r: any) => ({
        artifact_id: r.artifact_id,
        domain_tool_id: r.domain_tool_id,
        direction: r.direction,
      }));

      // Collect all domain tools referenced by artifact tools
      allDomainTools = [
        ...stepToolDefs,
        ...((stepArtToolsRes.data || []) as any[])
          .filter((r: any) => r.domain_tools)
          .map((r: any) => ({
            id: r.domain_tools.id,
            name: r.domain_tools.name,
            description: r.domain_tools.description,
            config: r.domain_tools.config || {},
            tool_type: r.domain_tools.tool_type,
          })),
      ];
      // Dedupe
      const seenIds = new Set<string>();
      allDomainTools = allDomainTools.filter(t => {
        if (seenIds.has(t.id)) return false;
        seenIds.add(t.id);
        return true;
      });

      // Also fetch artifact ontologies for the output artifact
      const outputArtifactId = (outputRes.data || [])[0]?.artifact_id;
      if (outputArtifactId) {
        const { data: artOntLinks } = await supabase
          .from("artifact_ontologies")
          .select("ontology_id, ontologies(id, name, ttl_content)")
          .eq("artifact_id", outputArtifactId);
        
        const artOntParts: string[] = [];
        for (const row of (artOntLinks || []) as any[]) {
          const ont = row.ontologies;
          if (ont?.ttl_content) {
            artOntParts.push(`# ${ont.name}\n${ont.ttl_content}`);
          }
        }
        artifactOntologyContent = artOntParts.join("\n\n");
      }

      // Input artifact names
      inputArtifactNames = (inputRes.data || [])
        .map((r: any) => r.artifacts?.name)
        .filter(Boolean);

      // Output artifact name and description (template)
      const outputArt = (outputRes.data || [])[0];
      let outputArtifactDescription = "";
      if (!outputArtifactName && outputArt?.artifacts?.name) {
        outputArtifactName = outputArt.artifacts.name;
      }
      if (outputArt?.artifacts?.description) {
        outputArtifactDescription = outputArt.artifacts.description;
      }

      // Agent config
      if (agentRes.data) {
        agentSystemPrompt = agentRes.data.system_prompt;
        agentPromptId = agentRes.data.prompt_id;
        agentTools = agentRes.data.tools || [];
      }

      // Step domain ontologies
      const ontologyParts: string[] = [];
      for (const row of (ontologiesRes.data || []) as any[]) {
        const ont = row.ontologies;
        if (!ont) continue;

        if (selectedOntologyIds && selectedOntologyIds.length > 0) {
          if (!selectedOntologyIds.includes(ont.id)) continue;
        }

        if (ont.ttl_content) {
          ontologyParts.push(`# ${ont.name}\n${ont.ttl_content}`);
        }

        if (ont.concept_cloud?.length > 0 && conceptCloud.length === 0) {
          conceptCloud.push(...ont.concept_cloud);
        }
      }
      if (artifactOntologyContent) {
        ontologyParts.push(artifactOntologyContent);
      }
      ontologyContent = ontologyParts.join("\n\n");

      // Build output template section
      if (outputArtifactDescription) {
        outputTemplateSection = `--- ШАБЛОН ВЫХОДНОГО ДОКУМЕНТА ---\n${outputArtifactDescription}\n--- КОНЕЦ ШАБЛОНА ---\n\nСтрого следуй структуре и формату указанного шаблона выходного документа.`;
      }
    }

    console.log(`Context: inputs=[${inputArtifactNames.join(", ")}], output="${outputArtifactName}", template=${outputTemplateSection ? "yes" : "no"}, ontologies=${ontologyContent ? ontologyContent.length + " chars" : "none"}, artOntology=${artifactOntologyContent ? artifactOntologyContent.length + " chars" : "none"}, concepts=${conceptCloud.length}, tools=[${agentTools.join(", ")}], stepTools=${stepToolDefs.length}, artifactTools=${stepArtifactTools.length}`);

    // ══════════════════════════════════════════════════════════════
    // PHASE 1: PRE-PROCESSING — autonomous tool discovery & data extraction
    // ══════════════════════════════════════════════════════════════
    let preprocessedDocuments: string[] = [];

    const inputArtifactToolBindings = stepArtifactTools.filter(sat => sat.direction === "input");
    if (inputArtifactToolBindings.length > 0) {
      console.log(`Pre-processing: ${inputArtifactToolBindings.length} input artifact tool bindings`);

      // Load both prompts: discovery and transform
      const [{ data: discoveryPromptData }, { data: transformPromptData }] = await Promise.all([
        supabase.from("prompts").select("content, model").eq("name", "mcp-preprocessor").single(),
        supabase.from("prompts").select("content, model").eq("name", "mcp-preprocessor-transform").single(),
      ]);

      if (!discoveryPromptData?.content) {
        throw new Error('Промпт "mcp-preprocessor" не найден в базе данных.');
      }
      if (!transformPromptData?.content) {
        throw new Error('Промпт "mcp-preprocessor-transform" не найден в базе данных.');
      }

      const userQuery = messages[messages.length - 1]?.content || "";

      for (const binding of inputArtifactToolBindings) {
        const tool = allDomainTools.find(t => t.id === binding.domain_tool_id);
        if (!tool || !tool.config?.url) continue;

        const artifactName = inputArtifactNames.find((_n, _i) => true) || "документ";
        const preStart = Date.now();

        try {
          // Step 1: Discover available methods
          console.log(`Pre-processing: discovering methods for ${tool.name}`);
          const methods = await listToolMethods(tool);
          const methodsDescription = methods.length > 0
            ? methods.map(m => `- **${m.name}**: ${m.description || 'нет описания'}\n  Schema: ${JSON.stringify(m.inputSchema || {})}`).join("\n")
            : "Нет доступных методов";

          // Step 2: AI decides which methods to call
          const discoveryPrompt = discoveryPromptData.content
            .replace(/\{\{TOOL_TYPE\}\}/g, tool.tool_type || "mcp")
            .replace(/\{\{TOOL_NAME\}\}/g, tool.name)
            .replace(/\{\{ARTIFACT_NAME\}\}/g, artifactName)
            .replace(/\{\{TOOL_METHODS\}\}/g, methodsDescription)
            .replace(/\{\{ONTOLOGY_SECTION\}\}/g, ontologyContent ? ontologyContent : "Онтология не задана")
            .replace(/\{\{USER_QUERY\}\}/g, userQuery);

          const discoveryResult = await callAI(
            LOVABLE_API_KEY!,
            discoveryPromptData.model || "google/gemini-3-flash-preview",
            discoveryPrompt,
            `Определи какие методы инструмента "${tool.name}" нужно вызвать для подготовки документа "${artifactName}".`
          );

          // Log discovery AI call
          await logAiRequest(supabase, {
            userId, sessionId, stepId,
            model: discoveryPromptData.model || "google/gemini-3-flash-preview",
            inputTokens: discoveryResult.inputTokens,
            outputTokens: discoveryResult.outputTokens,
            responseTimeMs: Date.now() - preStart,
            status: "success",
          });

          // Step 3: Parse AI's decision and execute calls
          let calls: { method: string; args: Record<string, unknown> }[] = [];
          let reasoning = "";
          try {
            // Try markdown JSON block first, then bare JSON
            const mdMatch = discoveryResult.content.match(/```json\s*([\s\S]*?)\s*```/);
            const rawMatch = discoveryResult.content.match(/\{[\s\S]*"calls"[\s\S]*\}/);
            const jsonStr = mdMatch ? mdMatch[1] : (rawMatch ? rawMatch[0] : null);
            if (jsonStr) {
              const parsed = JSON.parse(jsonStr);
              calls = parsed.calls || [];
              reasoning = parsed.reasoning || "";
              console.log(`Pre-processing reasoning for ${tool.name}: ${reasoning.substring(0, 200)}`);
            }
          } catch {
            console.log(`Pre-processing: could not parse AI decision for ${tool.name}. Response: ${discoveryResult.content.substring(0, 300)}`);
          }

          if (calls.length === 0) {
            console.log(`Pre-processing: AI decided no methods needed for ${tool.name}, empty document`);
            preprocessedDocuments.push(`[${tool.name}]\nДанные не найдены — инструмент не содержит подходящих методов для данного документа.`);
            continue;
          }

          // Step 4: Execute the calls
          const allResults: any[] = [];
          for (const call of calls) {
            try {
              console.log(`Pre-processing: calling ${tool.name}.${call.method}`);
              const result = await callMcpTool(tool, call.method, call.args || {});
              allResults.push({ method: call.method, data: result });
            } catch (callErr) {
              console.error(`Pre-processing: call ${call.method} failed:`, callErr);
              allResults.push({ method: call.method, error: callErr instanceof Error ? callErr.message : String(callErr) });
            }
          }

          // Step 5: AI transforms fetched data into document
          const transformStart = Date.now();
          const transformPrompt = transformPromptData.content
            .replace(/\{\{TOOL_TYPE\}\}/g, tool.tool_type || "mcp")
            .replace(/\{\{TOOL_NAME\}\}/g, tool.name)
            .replace(/\{\{ARTIFACT_NAME\}\}/g, artifactName)
            .replace(/\{\{MCP_RESPONSE\}\}/g, JSON.stringify(allResults, null, 2))
            .replace(/\{\{ONTOLOGY_SECTION\}\}/g, ontologyContent ? ontologyContent : "Онтология не задана");

          const transformResult = await callAI(
            LOVABLE_API_KEY!,
            transformPromptData.model || "google/gemini-3-flash-preview",
            transformPrompt,
            `Преобразуй полученные данные из ${tool.name} во входной документ "${artifactName}".`
          );

          preprocessedDocuments.push(`[Данные из ${tool.name}]\n${transformResult.content}`);

          // Log transform AI call
          await logAiRequest(supabase, {
            userId, sessionId, stepId,
            model: transformPromptData.model || "google/gemini-3-flash-preview",
            inputTokens: transformResult.inputTokens,
            outputTokens: transformResult.outputTokens,
            responseTimeMs: Date.now() - transformStart,
            status: "success",
          });

          console.log(`Pre-processing done for ${tool.name}: ${transformResult.content.length} chars`);
        } catch (e) {
          console.error(`Pre-processing error for ${tool.name}:`, e);
          await logAiRequest(supabase, {
            userId, sessionId, stepId,
            model: discoveryPromptData.model || "google/gemini-3-flash-preview",
            inputTokens: 0, outputTokens: 0,
            responseTimeMs: Date.now() - preStart,
            status: "error",
            errorMessage: e instanceof Error ? e.message : String(e),
          });
        }
      }
    }

    // ── Resolve prompt template ─────────────────────────────────
    let basePrompt = "";
    let promptModel = "google/gemini-3-flash-preview";

    if (agentSystemPrompt) {
      basePrompt = agentSystemPrompt;
      console.log("Using agent custom system_prompt");
    } else {
      const promptName = agentPromptId ? undefined : "default";
      let promptQuery = supabase.from("prompts").select("content, model");
      
      if (agentPromptId) {
        promptQuery = promptQuery.eq("id", agentPromptId);
      } else {
        promptQuery = promptQuery.eq("name", "default");
      }

      const { data: promptData } = await promptQuery.single();

      if (promptData?.content) {
        basePrompt = promptData.content;
        if (promptData.model) {
          promptModel = promptData.model;
        }
        console.log(`Using prompt from DB${agentPromptId ? ` (id: ${agentPromptId})` : " (default)"}, model: ${promptModel}`);
      } else {
        throw new Error(`Промпт ${agentPromptId ? `с ID ${agentPromptId}` : '"default"'} не найден в базе данных. Обратитесь к администратору.`);
      }
    }

    // ── Build sections ──────────────────────────────────────────
    const inputLabel = inputArtifactNames.length > 0 ? inputArtifactNames.join(", ") : "документ";

    let ontologySection = "";
    if (ontologyContent) {
      ontologySection = `При выполнении задачи следуй онтологии:\n--- ОНТОЛОГИЯ ---\n${ontologyContent}\n--- КОНЕЦ ОНТОЛОГИИ ---\n\nВ ответе возвращай только результат, являющийся проекцией этой онтологии.`;
    }

    let conceptCloudSection = "";
    if (conceptCloud.length > 0) {
      conceptCloudSection = `Ключевые понятия предметной области: ${conceptCloud.join(", ")}.`;
    }

    let documentSection = "";
    if (documentContent) {
      documentSection = `--- ВХОДНОЙ ДОКУМЕНТ ---\n${documentContent}\n--- КОНЕЦ ДОКУМЕНТА ---`;
    }

    // Append preprocessed MCP data to document section
    if (preprocessedDocuments.length > 0) {
      const mcpSection = preprocessedDocuments.join("\n\n");
      documentSection = documentSection
        ? `${documentSection}\n\n--- ДАННЫЕ ИЗ ВНЕШНИХ СИСТЕМ ---\n${mcpSection}\n--- КОНЕЦ ДАННЫХ ---`
        : `--- ДАННЫЕ ИЗ ВНЕШНИХ СИСТЕМ ---\n${mcpSection}\n--- КОНЕЦ ДАННЫХ ---`;
    }

    let toolsSection = "";
    if (agentTools.length > 0) {
      toolsSection = `Доступные инструменты: ${agentTools.join(", ")}.`;
    }

    // Replace placeholders in prompt
    const contextualPrompt = basePrompt
      .replace(/\{\{INPUT_ARTIFACT\}\}/g, inputLabel)
      .replace(/\{\{OUTPUT_ARTIFACT\}\}/g, outputArtifactName || "результат")
      .replace(/\{\{ONTOLOGY_SECTION\}\}/g, ontologySection)
      .replace(/\{\{CONCEPT_CLOUD_SECTION\}\}/g, conceptCloudSection)
      .replace(/\{\{DOCUMENT_SECTION\}\}/g, documentSection)
      .replace(/\{\{TOOLS_SECTION\}\}/g, toolsSection)
      .replace(/\{\{OUTPUT_TEMPLATE_SECTION\}\}/g, outputTemplateSection)
      .replace(/\n{3,}/g, "\n\n")
      + (outputTemplateSection && !basePrompt.includes("{{OUTPUT_TEMPLATE_SECTION}}") ? "\n\n" + outputTemplateSection : "");

    // ══════════════════════════════════════════════════════════════
    // PHASE 2: MAIN REQUEST — with tool_calling for step-level MCP tools
    // ══════════════════════════════════════════════════════════════
    console.log(`Calling AI gateway with model: ${promptModel}, prompt length: ${contextualPrompt.length}, mcpTools: ${stepToolDefs.length}`);

    // Build tools array for the LLM if step has MCP tools
    const llmTools: any[] = [];
    if (stepToolDefs.length > 0) {
      for (const tool of stepToolDefs) {
        // Fetch available methods from MCP if possible — for now, expose the tool as a generic callable
        llmTools.push({
          type: "function",
          function: {
            name: `mcp_${tool.name}`,
            description: tool.description || `Вызов инструмента ${tool.name}`,
            parameters: {
              type: "object",
              properties: {
                method: { type: "string", description: "Название метода MCP-инструмента" },
                arguments: { type: "object", description: "Аргументы для вызова метода", additionalProperties: true },
              },
              required: ["method"],
            },
          },
        });
      }
    }

    const aiRequestBody: any = {
      model: promptModel,
      messages: [
        { role: "system", content: wrapWithSecurity(contextualPrompt) },
        ...messages,
      ],
    };

    if (llmTools.length > 0) {
      aiRequestBody.tools = llmTools;
      aiRequestBody.tool_choice = "auto";
      // Non-streaming for tool_calling
      const mainStart = Date.now();
      let currentMessages = [...aiRequestBody.messages];
      let finalContent = "";
      let totalInputTokens = 0;
      let totalOutputTokens = 0;
      let iteration = 0;
      const MAX_TOOL_ITERATIONS = 5;

      while (iteration < MAX_TOOL_ITERATIONS) {
        iteration++;
        const iterRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ...aiRequestBody, messages: currentMessages, stream: false }),
        });

        if (!iterRes.ok) {
          const errText = await iterRes.text();
          console.error(`AI tool_calling error (iter ${iteration}):`, iterRes.status, errText);
          await logAiRequest(supabase, {
            userId, sessionId, stepId,
            model: promptModel,
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            responseTimeMs: Date.now() - mainStart,
            status: "error",
            errorMessage: errText.substring(0, 500),
          });
          return new Response(JSON.stringify({ error: "Ошибка AI-сервиса" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const iterData = await iterRes.json();
        totalInputTokens += iterData.usage?.prompt_tokens || 0;
        totalOutputTokens += iterData.usage?.completion_tokens || 0;

        const choice = iterData.choices?.[0];
        if (!choice) break;

        const assistantMsg = choice.message;
        currentMessages.push(assistantMsg);

        // Check if the model wants to call tools
        if (choice.finish_reason === "tool_calls" && assistantMsg.tool_calls?.length > 0) {
          for (const tc of assistantMsg.tool_calls) {
            const toolName = tc.function.name.replace(/^mcp_/, "");
            const toolDef = stepToolDefs.find(t => t.name === toolName);
            let toolResult: any;

            if (toolDef) {
              try {
                const args = JSON.parse(tc.function.arguments || "{}");
                console.log(`Tool call: ${toolName}.${args.method || "call"}(${JSON.stringify(args.arguments || {})})`);
                toolResult = await callMcpTool(toolDef, args.method || "call", args.arguments || {});
              } catch (e) {
                console.error(`Tool call error ${toolName}:`, e);
                toolResult = { error: e instanceof Error ? e.message : String(e) };
              }
            } else {
              toolResult = { error: `Unknown tool: ${toolName}` };
            }

            currentMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify(toolResult),
            });
          }
          continue; // Next iteration to let LLM process tool results
        }

        // No more tool calls — we have the final response
        finalContent = assistantMsg.content || "";
        break;
      }

      const mainResponseTime = Date.now() - mainStart;

      // Log main request
      await logAiRequest(supabase, {
        userId, sessionId, stepId,
        model: promptModel,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        responseTimeMs: mainResponseTime,
        status: "success",
      });

      // Deduct tokens
      await supabase.rpc("check_and_deduct_tokens", {
        _user_id: userId,
        _tokens_needed: totalInputTokens + totalOutputTokens,
      });

      console.log(`Main request (tool_calling) done: ${totalInputTokens} in, ${totalOutputTokens} out, ${mainResponseTime}ms, iterations: ${iteration}`);

      // ══════════════════════════════════════════════════════════════
      // PHASE 3: POST-PROCESSING — upload results to MCP
      // ══════════════════════════════════════════════════════════════
      const outputArtifactToolBindings = stepArtifactTools.filter(sat => sat.direction === "output");
      if (outputArtifactToolBindings.length > 0 && finalContent) {
        console.log(`Post-processing: ${outputArtifactToolBindings.length} output artifact tool bindings`);

        const { data: postPromptData } = await supabase
          .from("prompts")
          .select("content, model")
          .eq("name", "mcp-postprocessor")
          .single();

        if (!postPromptData?.content) {
          console.error('Промпт "mcp-postprocessor" не найден, пропускаем пост-процессинг');
        } else {
          for (const binding of outputArtifactToolBindings) {
            const tool = allDomainTools.find(t => t.id === binding.domain_tool_id);
            if (!tool || !tool.config?.url) continue;

            const postStart = Date.now();
            try {
              const postPrompt = postPromptData.content
                .replace(/\{\{TOOL_TYPE\}\}/g, tool.tool_type || "mcp")
                .replace(/\{\{TOOL_NAME\}\}/g, tool.name)
                .replace(/\{\{ARTIFACT_NAME\}\}/g, outputArtifactName || "результат")
                .replace(/\{\{AGENT_RESULT\}\}/g, finalContent)
                .replace(/\{\{ONTOLOGY_SECTION\}\}/g, ontologyContent ? `Онтология:\n${ontologyContent}` : "");

              const postResult = await callAI(LOVABLE_API_KEY!, postPromptData.model || "google/gemini-3-flash-preview", postPrompt, `Подготовь результат для загрузки в ${tool.name}.`);

              // Try to parse JSON and upload to MCP
              try {
                const uploadData = JSON.parse(postResult.content);
                await callMcpTool(tool, "upload", uploadData);
                console.log(`Post-processing: uploaded to ${tool.name}`);
              } catch {
                // If not valid JSON, try uploading as content
                await callMcpTool(tool, "upload", { content: postResult.content });
                console.log(`Post-processing: uploaded raw content to ${tool.name}`);
              }

              await logAiRequest(supabase, {
                userId, sessionId, stepId,
                model: postPromptData.model || "google/gemini-3-flash-preview",
                inputTokens: postResult.inputTokens,
                outputTokens: postResult.outputTokens,
                responseTimeMs: Date.now() - postStart,
                status: "success",
              });
            } catch (e) {
              console.error(`Post-processing error for ${tool.name}:`, e);
              await logAiRequest(supabase, {
                userId, sessionId, stepId,
                model: postPromptData.model || "google/gemini-3-flash-preview",
                inputTokens: 0,
                outputTokens: 0,
                responseTimeMs: Date.now() - postStart,
                status: "error",
                errorMessage: e instanceof Error ? e.message : String(e),
              });
            }
          }
        }
      }

      // Return non-streaming response formatted as SSE for compatibility
      const sseData = `data: ${JSON.stringify({
        choices: [{ delta: { content: finalContent }, finish_reason: "stop" }],
        usage: { prompt_tokens: totalInputTokens, completion_tokens: totalOutputTokens },
      })}\n\ndata: [DONE]\n\n`;

      return new Response(sseData, {
        headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
      });
    }

    // ══════════════════════════════════════════════════════════════
    // STANDARD STREAMING PATH (no MCP tool_calling)
    // ══════════════════════════════════════════════════════════════
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: promptModel,
        messages: [
          { role: "system", content: wrapWithSecurity(contextualPrompt) },
          ...messages,
        ],
        stream: true,
      }),
    });

    if (!response.ok) {
      const responseTime = Date.now() - startTime;
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);

      if (userId) {
        await logAiRequest(supabase, {
          userId, sessionId, stepId,
          model: promptModel,
          inputTokens: 0,
          outputTokens: 0,
          responseTimeMs: responseTime,
          status: response.status === 429 ? "rate_limited" : "error",
          errorMessage: errorText.substring(0, 500),
        });
      }

      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Превышен лимит запросов, попробуйте позже." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Требуется пополнение баланса." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "Ошибка AI-сервиса" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Stream response with usage tracking
    const { readable, writable } = new TransformStream();
    
    (async () => {
      const reader = response.body!.getReader();
      const writer = writable.getWriter();
      const decoder = new TextDecoder();
      
      let inputTokens = 0;
      let outputTokens = 0;
      let fullContent = "";
      
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          
          await writer.write(value);
          
          const text = decoder.decode(value, { stream: true });
          const lines = text.split("\n");
          
          for (const line of lines) {
            if (line.startsWith("data: ") && line !== "data: [DONE]") {
              try {
                const json = JSON.parse(line.slice(6));
                if (json.usage) {
                  inputTokens = json.usage.prompt_tokens || inputTokens;
                  outputTokens = json.usage.completion_tokens || outputTokens;
                }
                if (json.choices?.[0]?.delta?.content) {
                  fullContent += json.choices[0].delta.content;
                }
              } catch {
                // Ignore parse errors for partial chunks
              }
            }
          }
        }
        
        await writer.close();
        
        const responseTime = Date.now() - startTime;
        
        if (inputTokens === 0) {
          inputTokens = Math.ceil(contextualPrompt.length / 4) + messages.reduce((acc, m) => acc + Math.ceil(m.content.length / 4), 0);
        }
        if (outputTokens === 0) {
          outputTokens = Math.ceil(fullContent.length / 4);
        }
        
        const costCredits = ((inputTokens + outputTokens) / 1000) * 0.0001;
        
        if (userId) {
          const totalTokens = inputTokens + outputTokens;
          
          await logAiRequest(supabase, {
            userId, sessionId, stepId,
            model: promptModel,
            inputTokens,
            outputTokens,
            responseTimeMs: responseTime,
            status: "success",
          });

          await supabase.rpc("check_and_deduct_tokens", {
            _user_id: userId,
            _tokens_needed: totalTokens,
          });
        }

        // ── POST-PROCESSING for streaming path ──────────────────
        const outputArtifactToolBindings = stepArtifactTools.filter(sat => sat.direction === "output");
        if (outputArtifactToolBindings.length > 0 && fullContent) {
          console.log(`Post-processing (streaming path): ${outputArtifactToolBindings.length} bindings`);

          const { data: postPromptData } = await supabase
            .from("prompts")
            .select("content, model")
            .eq("name", "mcp-postprocessor")
            .single();

          if (postPromptData?.content) {
            for (const binding of outputArtifactToolBindings) {
              const tool = allDomainTools.find(t => t.id === binding.domain_tool_id);
              if (!tool || !tool.config?.url) continue;

              const postStart = Date.now();
              try {
                const postPrompt = postPromptData.content
                  .replace(/\{\{TOOL_TYPE\}\}/g, tool.tool_type || "mcp")
                  .replace(/\{\{TOOL_NAME\}\}/g, tool.name)
                  .replace(/\{\{ARTIFACT_NAME\}\}/g, outputArtifactName || "результат")
                  .replace(/\{\{AGENT_RESULT\}\}/g, fullContent)
                  .replace(/\{\{ONTOLOGY_SECTION\}\}/g, ontologyContent ? `Онтология:\n${ontologyContent}` : "");

                const postResult = await callAI(LOVABLE_API_KEY!, postPromptData.model || "google/gemini-3-flash-preview", postPrompt, `Подготовь результат для загрузки в ${tool.name}.`);

                try {
                  const uploadData = JSON.parse(postResult.content);
                  await callMcpTool(tool, "upload", uploadData);
                } catch {
                  await callMcpTool(tool, "upload", { content: postResult.content });
                }

                await logAiRequest(supabase, {
                  userId, sessionId, stepId,
                  model: postPromptData.model || "google/gemini-3-flash-preview",
                  inputTokens: postResult.inputTokens,
                  outputTokens: postResult.outputTokens,
                  responseTimeMs: Date.now() - postStart,
                  status: "success",
                });
              } catch (e) {
                console.error(`Post-processing error:`, e);
                await logAiRequest(supabase, {
                  userId, sessionId, stepId,
                  model: postPromptData.model || "google/gemini-3-flash-preview",
                  inputTokens: 0, outputTokens: 0,
                  responseTimeMs: Date.now() - postStart,
                  status: "error",
                  errorMessage: e instanceof Error ? e.message : String(e),
                });
              }
            }
          }
        }

        console.log(`Request completed: ${inputTokens} in, ${outputTokens} out, ${responseTime}ms`);
      } catch (e) {
        console.error("Stream processing error:", e);
        await writer.abort(e);
      }
    })();

    return new Response(readable, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("Chat error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Неизвестная ошибка" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
