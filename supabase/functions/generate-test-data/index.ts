import { createClient } from "npm:@supabase/supabase-js@2";
import { wrapWithSecurity } from "../_shared/security-prompt.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface GenerateTestDataRequest {
  artifactId: string;
  ontologyId?: string;
  qaCount?: number; // Number of Q&A pairs (default 10)
}

interface QAPair {
  query: string;
  result: string;
}

interface TestSet {
  input_data: string;
  qa_pairs: QAPair[];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    // Verify auth
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const supabaseAuth = createClient(SUPABASE_URL!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: claimsError } = await supabaseAuth.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = claimsData.claims.sub as string;
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);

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

    const { artifactId, ontologyId, qaCount = 10 }: GenerateTestDataRequest = await req.json();

    if (!artifactId) {
      return new Response(JSON.stringify({ error: "Missing artifactId" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Generating 1 test text with ${qaCount} Q&A pairs for artifact: ${artifactId}`);

    // Fetch artifact with domain
    const { data: artifactData, error: artifactError } = await supabase
      .from("artifacts")
      .select(`
        id, name, description, domain_id,
        domains!inner (
          id, name, description, workflow_example
        )
      `)
      .eq("id", artifactId)
      .single();

    if (artifactError || !artifactData) {
      console.error("Artifact not found:", artifactError);
      return new Response(JSON.stringify({ error: "Artifact not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch ontology data
    let ontologyData: any = null;
    if (ontologyId) {
      const { data } = await supabase
        .from("ontologies")
        .select("ttl_content, concept_cloud")
        .eq("id", ontologyId)
        .single();
      ontologyData = data;
    } else {
      // Fallback: get first ontology for artifact
      const { data } = await supabase
        .from("ontologies")
        .select("id, ttl_content, concept_cloud")
        .eq("artifact_id", artifactId)
        .order("created_at", { ascending: true })
        .limit(1)
        .single();
      ontologyData = data;
    }

    const domainData = artifactData.domains as any;

    // Fetch prompt from database
    const { data: promptData, error: promptError } = await supabase
      .from("prompts")
      .select("content, model")
      .eq("name", "test-data-generator")
      .single();
    
    const testModel = promptData?.model || "google/gemini-3-flash-preview";

    if (promptError || !promptData) {
      console.error("Prompt not found:", promptError);
      return new Response(JSON.stringify({ error: "Prompt 'test-data-generator' not found in database" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Build context
    const ttlContent = ontologyData?.ttl_content || "Онтология не сгенерирована";

    const systemPrompt = promptData.content
      .replace(/\{\{ARTIFACT_NAME\}\}/g, artifactData.name)
      .replace(/\{\{ARTIFACT_DESCRIPTION\}\}/g, artifactData.description || "Не указано")
      .replace(/\{\{DOMAIN_NAME\}\}/g, domainData?.name || "Не указан")
      .replace(/\{\{DOMAIN_DESCRIPTION\}\}/g, domainData?.description || "Не указано")
      .replace(/\{\{TTL_ONTOLOGY\}\}/g, ttlContent)
      .replace(/\{\{QA_COUNT\}\}/g, String(qaCount));

    console.log("Calling AI gateway for test data generation...");

    const aiStartTime = Date.now();

    // Call AI gateway with tool calling for structured output
    const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: testModel,
        messages: [
          { role: "system", content: wrapWithSecurity(systemPrompt) },
          { role: "user", content: `Сгенерируй 1 тестовый текст для артефакта "${artifactData.name}" и ${qaCount} вопросов, покрывающих всю онтологию документа.` },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "generate_test_data",
              description: "Генерирует один тестовый текст и набор вопросов, покрывающих всю онтологию документа.",
              parameters: {
                type: "object",
                properties: {
                  input_text: {
                    type: "string",
                    description: "Исходный текст - реалистичная вариация документа по шаблону (300-600 слов)"
                  },
                  qa_pairs: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        query: {
                          type: "string",
                          description: "Вопрос к тексту, использующий русские лейблы из онтологии"
                        },
                        result: {
                          type: "string",
                          description: "Ожидаемый ответ (1-3 слова или число)"
                        },
                        question_type: {
                          type: "string",
                          enum: ["attribute", "relation", "navigation", "aggregation", "condition"],
                          description: "Тип вопроса для обеспечения разнообразия"
                        }
                      },
                      required: ["query", "result", "question_type"],
                      additionalProperties: false
                    },
                    description: "Массив вопросов, покрывающих всю онтологию"
                  }
                },
                required: ["input_text", "qa_pairs"],
                additionalProperties: false
              }
            }
          }
        ],
        tool_choice: { type: "function", function: { name: "generate_test_data" } },
        temperature: 0.7,
      }),
    });

    const aiResponseTime = Date.now() - aiStartTime;

    // Helper to log AI request
    const logAIRequest = async (status: string, inputTokens = 0, outputTokens = 0, errorMsg?: string) => {
      try {
        const costCredits = ((inputTokens + outputTokens) / 1000) * 0.0001;
        await supabase.from("ai_request_logs").insert({
          user_id: userId,
          model: testModel,
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          cost_credits: costCredits,
          response_time_ms: aiResponseTime,
          status,
          error_message: errorMsg?.substring(0, 500) || null,
        });
      } catch (e) {
        console.error("Failed to log AI request:", e);
      }
    };

    if (!aiResponse.ok) {
      const errorText = await aiResponse.text();
      console.error("AI gateway error:", aiResponse.status, errorText);
      
      await logAIRequest(aiResponse.status === 429 ? "rate_limited" : "error", 0, 0, errorText);

      if (aiResponse.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded, please try again later" }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (aiResponse.status === 402) {
        return new Response(JSON.stringify({ error: "Payment required, please add credits" }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (aiResponse.status === 500) {
        return new Response(JSON.stringify({ error: "AI service temporarily unavailable, please try again" }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: `AI service error: ${aiResponse.status}` }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiResult = await aiResponse.json();

    // Log successful AI call
    const inputTokens = aiResult.usage?.prompt_tokens || Math.ceil(systemPrompt.length / 4);
    const outputTokens = aiResult.usage?.completion_tokens || 0;
    await logAIRequest("success", inputTokens, outputTokens);
    
    // Extract tool call result
    const toolCall = aiResult.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall || toolCall.function.name !== "generate_test_data") {
      console.error("Unexpected AI response format:", aiResult);
      return new Response(JSON.stringify({ error: "Invalid AI response format" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let inputText: string;
    let qaPairs: QAPair[];
    try {
      const args = JSON.parse(toolCall.function.arguments);
      inputText = args.input_text;
      qaPairs = args.qa_pairs;
    } catch (e) {
      console.error("Failed to parse tool call arguments:", e);
      return new Response(JSON.stringify({ error: "Failed to parse AI response" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!inputText || !Array.isArray(qaPairs) || qaPairs.length === 0) {
      console.error("Invalid test data generated");
      return new Response(JSON.stringify({ error: "Invalid test data generated" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Generated 1 test text with ${qaPairs.length} Q&A pairs`);

    // Create records for each Q&A pair, all sharing the same input text
    const testDataRecords = qaPairs.map(qa => ({
      artifact_id: artifactId,
      ontology_id: ontologyId || ontologyData?.id || null,
      input_data: inputText,
      query: qa.query || "",
      result: qa.result || "",
    }));

    if (testDataRecords.length === 0) {
      return new Response(JSON.stringify({ error: "No Q&A pairs generated" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: insertedData, error: insertError } = await supabase
      .from("artifact_test_data")
      .insert(testDataRecords)
      .select();

    if (insertError) {
      console.error("Failed to insert test data:", insertError);
      return new Response(JSON.stringify({ error: "Failed to save test data" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Saved ${insertedData?.length || 0} test records`);

    return new Response(JSON.stringify({
      success: true,
      totalRecords: insertedData?.length || 0,
      inputTextPreview: inputText.slice(0, 200) + "...",
      examples: insertedData,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Test data generation error:", error);
    return new Response(JSON.stringify({ 
      error: error instanceof Error ? error.message : "Unknown error" 
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});