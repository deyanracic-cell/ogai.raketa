import { createClient } from "npm:@supabase/supabase-js@2";
import { wrapWithSecurity } from "../_shared/security-prompt.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface TestItem {
  id: string;
  input_data: string;
  query: string;
  result: string;
}

interface StressTestRequest {
  testItems: TestItem[];
  ontologyTtl?: string;
}

interface TestResult {
  id: string;
  consistency: number; // 0-10, how many of 10 runs matched
  paraphrase: number;  // 0-3, how many of 3 paraphrases matched
  consistencyDetails?: string[];
  paraphraseDetails?: { question: string; answer: string; matched: boolean }[];
}

async function askQuestion(
  apiKey: string,
  inputText: string,
  question: string,
  ontologyTtl: string
): Promise<string> {
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
      body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        {
          role: "system",
          content: wrapWithSecurity(`Ты — AI-агент, отвечающий на вопросы по документу через призму онтологии.

Онтология (TTL):
\`\`\`turtle
${ontologyTtl}
\`\`\`

⚠️ КРИТИЧЕСКИЕ ПРАВИЛА ОТВЕТА:
- **СТРОГО ОДНО СЛОВО или ОДНО ЧИСЛО** — это обязательное правило!
- Примеры правильных ответов: "Иванов", "15", "красный", "2024", "да", "нет"
- Примеры НЕПРАВИЛЬНЫХ ответов: "Иван Иванов", "15 рублей", "красный цвет"
- Используй терминологию из онтологии
- Ответ должен быть извлечён из текста документа`)
        },
        {
          role: "user",
          content: `Документ:\n${inputText}\n\nВопрос: ${question}`
        }
      ],
      temperature: 0.1,
      max_tokens: 50,
    }),
  });

  if (!response.ok) {
    throw new Error(`AI request failed: ${response.status}`);
  }

  const result = await response.json();
  return result.choices?.[0]?.message?.content?.trim() || "";
}

async function generateParaphrases(
  apiKey: string,
  question: string
): Promise<string[]> {
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
      body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        {
          role: "system",
          content: wrapWithSecurity(`Сгенерируй 3 альтернативные формулировки вопроса. Смысл должен остаться тем же, но слова и структура предложения — другими.

ВАЖНО: Перефразировки должны быть сформулированы так, чтобы ответом было СТРОГО ОДНО СЛОВО или ОДНО ЧИСЛО!
Не меняй суть вопроса — только переформулируй его другими словами.

Верни ТОЛЬКО JSON массив из 3 строк, без пояснений:
["вопрос1", "вопрос2", "вопрос3"]`)
        },
        {
          role: "user",
          content: question
        }
      ],
      temperature: 0.7,
      max_tokens: 300,
    }),
  });

  if (!response.ok) {
    throw new Error(`Paraphrase generation failed: ${response.status}`);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content?.trim() || "[]";
  
  try {
    // Extract JSON array from response
    const match = content.match(/\[[\s\S]*\]/);
    if (match) {
      return JSON.parse(match[0]);
    }
  } catch (e) {
    console.error("Failed to parse paraphrases:", e);
  }
  
  return [];
}

function normalizeAnswer(answer: string): string {
  return answer
    .toLowerCase()
    .replace(/[.,!?;:«»"'()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function compareAnswers(actual: string, expected: string): boolean {
  const normActual = normalizeAnswer(actual);
  const normExpected = normalizeAnswer(expected);
  
  // Exact match
  if (normActual === normExpected) return true;
  
  // Contains match (for short answers)
  if (normActual.includes(normExpected) || normExpected.includes(normActual)) return true;
  
  return false;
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

    const { testItems, ontologyTtl = "" }: StressTestRequest = await req.json();

    if (!testItems || testItems.length === 0) {
      return new Response(JSON.stringify({ error: "No test items provided" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Starting stress test for ${testItems.length} items`);
    
    const results: TestResult[] = [];
    let totalAICalls = 0;
    const stressStartTime = Date.now();

    for (const item of testItems) {
      console.log(`Testing item ${item.id}: "${item.query.slice(0, 50)}..."`);
      
      // Consistency test: 10 runs
      const consistencyAnswers: string[] = [];
      let consistencyMatches = 0;
      
      for (let i = 0; i < 10; i++) {
        try {
          const answer = await askQuestion(
            LOVABLE_API_KEY,
            item.input_data,
            item.query,
            ontologyTtl
          );
          consistencyAnswers.push(answer);
          totalAICalls++;
          if (compareAnswers(answer, item.result)) {
            consistencyMatches++;
          }
        } catch (e) {
          console.error(`Consistency run ${i} failed:`, e);
          consistencyAnswers.push("ERROR");
        }
        
        // Small delay to avoid rate limiting
        await new Promise(r => setTimeout(r, 100));
      }

      // Paraphrase test: 3 variants
      const paraphrases = await generateParaphrases(LOVABLE_API_KEY, item.query);
      totalAICalls++; // paraphrase generation call
      const paraphraseDetails: { question: string; answer: string; matched: boolean }[] = [];
      let paraphraseMatches = 0;

      for (const paraphrase of paraphrases.slice(0, 3)) {
        try {
          const answer = await askQuestion(
            LOVABLE_API_KEY,
            item.input_data,
            paraphrase,
            ontologyTtl
          );
          totalAICalls++;
          const matched = compareAnswers(answer, item.result);
          paraphraseDetails.push({ question: paraphrase, answer, matched });
          if (matched) {
            paraphraseMatches++;
          }
        } catch (e) {
          console.error(`Paraphrase test failed:`, e);
          paraphraseDetails.push({ question: paraphrase, answer: "ERROR", matched: false });
        }
        
        await new Promise(r => setTimeout(r, 100));
      }

      results.push({
        id: item.id,
        consistency: consistencyMatches,
        paraphrase: paraphraseMatches,
        consistencyDetails: consistencyAnswers,
        paraphraseDetails,
      });
    }

    const totalResponseTime = Date.now() - stressStartTime;

    // Log aggregate AI usage for stress test
    try {
      const estimatedTokensPerCall = 500;
      const totalInputTokens = totalAICalls * estimatedTokensPerCall;
      const totalOutputTokens = totalAICalls * 20; // short answers
      const costCredits = ((totalInputTokens + totalOutputTokens) / 1000) * 0.0001;
      await supabase.from("ai_request_logs").insert({
        user_id: userId,
        model: "google/gemini-2.5-flash",
        input_tokens: totalInputTokens,
        output_tokens: totalOutputTokens,
        cost_credits: costCredits,
        response_time_ms: totalResponseTime,
        status: "success",
        error_message: `Stress test: ${totalAICalls} AI calls for ${testItems.length} items`,
      });
    } catch (e) {
      console.error("Failed to log stress test AI usage:", e);
    }

    console.log(`Stress test completed for ${results.length} items, ${totalAICalls} AI calls`);

    return new Response(JSON.stringify({
      success: true,
      results,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Stress test error:", error);
    return new Response(JSON.stringify({ 
      error: error instanceof Error ? error.message : "Unknown error" 
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
