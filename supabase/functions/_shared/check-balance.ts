import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const INSUFFICIENT_BALANCE_RESPONSE = {
  error: "Недостаточно токенов на балансе. Обратитесь к администратору для пополнения.",
  code: "INSUFFICIENT_BALANCE"
};

export async function getUserAndCheckBalance(
  req: Request,
  corsHeaders: Record<string, string>,
  minTokens = 1
): Promise<{ userId: string; supabase: ReturnType<typeof createClient> } | Response> {
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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
  const { data: claimsData, error } = await supabaseAuth.auth.getClaims(token);
  
  if (error || !claimsData?.claims) {
    return new Response(JSON.stringify({ error: "Invalid token" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const userId = claimsData.claims.sub as string;
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Check token balance
  const { data: balance } = await supabase
    .from("user_balances")
    .select("token_balance")
    .eq("user_id", userId)
    .single();

  const currentBalance = balance?.token_balance ?? 0;

  if (currentBalance < minTokens) {
    return new Response(JSON.stringify(INSUFFICIENT_BALANCE_RESPONSE), {
      status: 402,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return { userId, supabase };
}

export async function deductTokens(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  tokensUsed: number
) {
  const { error } = await supabase.rpc("check_and_deduct_tokens", {
    _user_id: userId,
    _tokens_needed: tokensUsed,
  });
  
  if (error) {
    console.error("Failed to deduct tokens:", error);
  }
}
