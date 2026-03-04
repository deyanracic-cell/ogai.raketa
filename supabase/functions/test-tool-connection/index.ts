import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Auth check
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: authError } = await supabaseAuth.auth.getClaims(token);
    if (authError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { url, auth_type, auth_config, headers: customHeaders, tool_type } = await req.json();

    if (!url) {
      return new Response(JSON.stringify({ error: "URL is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Build request headers
    const reqHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      ...(customHeaders || {}),
    };

    if (auth_type === "bearer" && auth_config?.token) {
      reqHeaders["Authorization"] = `Bearer ${auth_config.token}`;
    } else if (auth_type === "api_key" && auth_config?.key && auth_config?.header_name) {
      reqHeaders[auth_config.header_name] = auth_config.key;
    }

    // For REST API tools, skip MCP and return generic method
    if (tool_type === "api") {
      return new Response(JSON.stringify({
        success: true,
        serverInfo: { name: "REST API", version: "1.0" },
        tools: [
          {
            name: "request",
            description: "Выполнить HTTP-запрос к API. Параметры передаются через query string или body.",
            inputSchema: {
              type: "object",
              properties: {
                action: { type: "string", description: "Действие API (например, query для Wikipedia)" },
                params: { type: "object", description: "Параметры запроса" },
              },
            },
          },
        ],
      }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Try MCP Streamable HTTP: POST with initialize
    const initPayload = {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "ogai-test", version: "1.0.0" },
      },
    };

    let mcpSessionId: string | null = null;
    let serverInfo: any = null;
    let tools: any[] = [];

    try {
      const initRes = await fetch(url, {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify(initPayload),
      });

      if (!initRes.ok) {
        const body = await initRes.text();
        return new Response(JSON.stringify({
          success: false,
          error: `MCP server returned ${initRes.status}: ${body.substring(0, 500)}`,
        }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Check content type before parsing JSON
      const contentType = initRes.headers.get("content-type") || "";
      if (!contentType.includes("application/json") && !contentType.includes("text/event-stream")) {
        const body = await initRes.text();
        return new Response(JSON.stringify({
          success: false,
          error: `Server returned non-JSON response (${contentType}): ${body.substring(0, 200)}`,
        }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      mcpSessionId = initRes.headers.get("mcp-session-id");
      const initData = await initRes.json();
      serverInfo = initData.result?.serverInfo || null;

      // Send initialized notification
      const notifPayload = {
        jsonrpc: "2.0",
        method: "notifications/initialized",
      };
      await fetch(url, {
        method: "POST",
        headers: {
          ...reqHeaders,
          ...(mcpSessionId ? { "mcp-session-id": mcpSessionId } : {}),
        },
        body: JSON.stringify(notifPayload),
      }).then(r => r.text()).catch(() => {});

      // List tools
      const toolsPayload = {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      };

      const toolsRes = await fetch(url, {
        method: "POST",
        headers: {
          ...reqHeaders,
          ...(mcpSessionId ? { "mcp-session-id": mcpSessionId } : {}),
        },
        body: JSON.stringify(toolsPayload),
      });

      if (toolsRes.ok) {
        const toolsData = await toolsRes.json();
        tools = toolsData.result?.tools || [];
      }
    } catch (fetchError) {
      return new Response(JSON.stringify({
        success: false,
        error: `Connection failed: ${fetchError.message}`,
      }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      serverInfo,
      tools: tools.map((t: any) => ({
        name: t.name,
        description: t.description || null,
        inputSchema: t.inputSchema || null,
      })),
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in test-tool-connection:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
