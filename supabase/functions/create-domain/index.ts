import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { wrapWithSecurity } from "../_shared/security-prompt.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { messages, accountId, action, generationOptions } = await req.json();
    
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Extract user ID for logging and balance check
    const authHeader = req.headers.get("Authorization");
    let userId: string | null = null;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "");
      const supabaseAuth = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: claimsData } = await supabaseAuth.auth.getClaims(token);
      if (claimsData?.claims) userId = claimsData.claims.sub as string;
    }

    // Check token balance
    if (userId) {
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
    }

    // Logging helper
    const logAIRequest = async (model: string, responseTimeMs: number, status: string, inputTokens = 0, outputTokens = 0, errorMsg?: string) => {
      if (!userId) return;
      try {
        const costCredits = ((inputTokens + outputTokens) / 1000) * 0.0001;
        await supabase.from("ai_request_logs").insert({
          user_id: userId,
          model,
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          cost_credits: costCredits,
          response_time_ms: responseTimeMs,
          status,
          error_message: errorMsg?.substring(0, 500) || null,
        });
      } catch (e) {
        console.error("Failed to log AI request:", e);
      }
    };

    // Get the domain-creator prompt
    const { data: promptData, error: promptError } = await supabase
      .from("prompts")
      .select("content, model")
      .eq("name", "domain-creator")
      .single();

    if (promptError || !promptData) {
      console.error("Failed to fetch prompt:", promptError);
      throw new Error("Failed to fetch domain-creator prompt");
    }

    const systemPrompt = promptData.content;
    const promptModel = promptData.model || "google/gemini-3-flash-preview";

    // Verify account membership before any account-scoped action
    if (accountId && userId) {
      const { data: membership, error: membershipError } = await supabase
        .from("account_members")
        .select("role")
        .eq("account_id", accountId)
        .eq("user_id", userId)
        .single();

      if (membershipError || !membership) {
        // Check if super admin
        const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
        if (!isAdmin) {
          return new Response(JSON.stringify({ error: "Forbidden: No access to this account" }), {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
    }

    // If action is 'create', parse the last assistant message and create records
    if (action === "create" && accountId) {
      const lastAssistantMessage = messages.filter((m: any) => m.role === "assistant").pop();
      if (!lastAssistantMessage) {
        throw new Error("No assistant response to create from");
      }

      try {
        // Clean up the content - remove markdown code blocks if present
        let jsonContent = lastAssistantMessage.content;
        jsonContent = jsonContent.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        
        const structure = JSON.parse(jsonContent);
        
        // Create domain with description and workflow example
        const { data: domainData, error: domainError } = await supabase
          .from("domains")
          .insert({
            name: structure.domain.name,
            description: structure.domain.description || null,
            workflow_example: structure.workflowExample || null,
            account_id: accountId,
          })
          .select()
          .single();

        if (domainError) throw domainError;

        console.log(`Created domain: ${domainData.id}`);

        // Create artifacts with templates in description and return their IDs
        const artifactsToInsert = structure.artifacts.map((a: any) => ({
          name: a.name,
          description: a.template 
            ? `${a.description}\n\n---\n\n**Шаблон:**\n\n${a.template}`
            : a.description,
          domain_id: domainData.id,
        }));

        const { data: createdArtifacts, error: artifactsError } = await supabase
          .from("artifacts")
          .insert(artifactsToInsert)
          .select('id, name, description');

        if (artifactsError) throw artifactsError;

        console.log(`Created ${createdArtifacts?.length || 0} artifacts`);

        // Only create ontology modules if generation is requested
        if (generationOptions?.generateOntologies !== false) {
          // 1. Create ARTIFACT ontologies (glossaries) for each artifact
          const artifactOntologiesToInsert = createdArtifacts?.map((artifact: any, idx: number) => {
            const originalArtifact = structure.artifacts[idx];
            return {
              artifact_id: artifact.id,
              domain_id: domainData.id,
              name: `Глоссарий: ${artifact.name}`,
              ontology_type: 'artifact',
              concept_cloud: originalArtifact.conceptCloud || [],
              ttl_content: null, // Will be generated by background task
            };
          }) || [];

          if (artifactOntologiesToInsert.length > 0) {
            const { data: createdArtifactOntologies, error: artifactOntologyError } = await supabase
              .from("ontologies")
              .insert(artifactOntologiesToInsert)
              .select('id, artifact_id, name');

            if (artifactOntologyError) {
              console.error("Failed to create artifact ontologies:", artifactOntologyError);
            } else {
              console.log(`Created ${createdArtifactOntologies?.length || 0} artifact ontologies`);
            }
          }

          // 2. Create DOMAIN ontologies (expert lenses) if provided in structure
          const domainOntologies = structure.domainOntologies || [];
          if (domainOntologies.length > 0) {
            const domainOntologiesToInsert = domainOntologies.map((ontology: any) => ({
              artifact_id: null, // Domain ontologies are not tied to specific artifacts
              domain_id: domainData.id,
              name: ontology.name,
              ontology_type: 'domain',
              concept_cloud: ontology.conceptCloud || [],
              ttl_content: null, // Will be generated by background task
            }));

            const { data: createdDomainOntologies, error: domainOntologyError } = await supabase
              .from("ontologies")
              .insert(domainOntologiesToInsert)
              .select('id, name, concept_cloud');

            if (domainOntologyError) {
              console.error("Failed to create domain ontologies:", domainOntologyError);
            } else {
              console.log(`Created ${createdDomainOntologies?.length || 0} domain ontologies (expert lenses)`);
            }
          }
        }

        // Background generation function
        const generateOntologyForArtifact = async (artifact: any, originalArtifact: any) => {
          try {
            console.log(`Starting ontology generation for artifact: ${artifact.name}`);
            
            // Get ontology-generator prompt
            const { data: ontologyPromptData } = await supabase
              .from("prompts")
              .select("content, model")
              .eq("name", "ontology-generator")
              .single();

            if (!ontologyPromptData) {
              console.error("Ontology generator prompt not found");
              return;
            }
            
            const ontologyModel = ontologyPromptData.model || "google/gemini-3-flash-preview";

            // Get concept cloud from the original structure
            const conceptCloud = originalArtifact.conceptCloud || [];
            const conceptCloudText = conceptCloud.length > 0 ? conceptCloud.join(", ") : "Не указаны";

            // Replace placeholders in prompt
            const ontologySystemPrompt = ontologyPromptData.content
              .replace(/\{\{ARTIFACT_NAME\}\}/g, artifact.name)
              .replace(/\{\{ARTIFACT_DESCRIPTION\}\}/g, artifact.description || "Не указано")
              .replace(/\{\{CONCEPT_CLOUD\}\}/g, conceptCloudText)
              .replace(/\{\{DOMAIN_NAME\}\}/g, structure.domain.name || "Не указан")
              .replace(/\{\{DOMAIN_DESCRIPTION\}\}/g, structure.domain.description || "Не указано")
              .replace(/\{\{WORKFLOW_CONTEXT\}\}/g, "Артефакт пока не привязан к рабочим процессам.");

            // Call AI gateway for ontology generation
            const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${LOVABLE_API_KEY}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: ontologyModel,
                messages: [
                  { role: "system", content: wrapWithSecurity(ontologySystemPrompt) },
                  { role: "user", content: `Проанализируй артефакт "${artifact.name}" и сгенерируй для него TTL-онтологию.` },
                ],
                temperature: 0.3,
              }),
            });

            if (!aiResponse.ok) {
              console.error(`AI gateway error for ${artifact.name}:`, aiResponse.status);
              return;
            }

            const aiResult = await aiResponse.json();
            const content = aiResult.choices?.[0]?.message?.content;

            if (!content) {
              console.error(`Empty AI response for ${artifact.name}`);
              return;
            }

            // Parse JSON from response
            let parsedResult: { ttl_content: string; concept_cloud: string[] };
            try {
              const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
              const jsonStr = jsonMatch ? jsonMatch[1].trim() : content.trim();
              parsedResult = JSON.parse(jsonStr);
            } catch (parseError) {
              console.error(`Failed to parse ontology for ${artifact.name}:`, parseError);
              return;
            }

            // Update ontology with generated TTL
            const { error: updateError } = await supabase
              .from("ontologies")
              .update({
                ttl_content: parsedResult.ttl_content,
                concept_cloud: parsedResult.concept_cloud,
                generated_at: new Date().toISOString(),
              })
              .eq("artifact_id", artifact.id);

            if (updateError) {
              console.error(`Failed to update ontology for ${artifact.name}:`, updateError);
            } else {
              console.log(`Successfully generated ontology for ${artifact.name}`);
            }
          } catch (error) {
            console.error(`Error generating ontology for ${artifact.name}:`, error);
          }
        };

        // Test data and workflow generation removed — only Documents and Expert Lenses are generated

        const generateDomainOntologyTTL = async (ontologyId: string, name: string, conceptCloud: string[]) => {
          try {
            console.log(`Starting TTL generation for domain ontology: ${name}`);
            
            // Get ontology-generator prompt (for domain ontologies)
            const { data: ontologyPromptData } = await supabase
              .from("prompts")
              .select("content, model")
              .eq("name", "ontology-generator")
              .single();
            
            const domOntModel = ontologyPromptData?.model || "google/gemini-3-flash-preview";

            if (!ontologyPromptData) {
              console.error("Ontology generator prompt not found");
              return;
            }

            const conceptCloudText = conceptCloud.length > 0 ? conceptCloud.join(", ") : "Не указаны";

            // Replace placeholders for domain ontology
            const ontologySystemPrompt = ontologyPromptData.content
              .replace(/\{\{ARTIFACT_NAME\}\}/g, name)
              .replace(/\{\{ARTIFACT_DESCRIPTION\}\}/g, "Доменная онтология (экспертная линза)")
              .replace(/\{\{CONCEPT_CLOUD\}\}/g, conceptCloudText)
              .replace(/\{\{DOMAIN_NAME\}\}/g, domainData.name || "Не указан")
              .replace(/\{\{DOMAIN_DESCRIPTION\}\}/g, domainData.description || "Не указано")
              .replace(/\{\{WORKFLOW_CONTEXT\}\}/g, "Экспертная линза для анализа документов домена.");

            const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${LOVABLE_API_KEY}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: domOntModel,
                messages: [
                  { role: "system", content: wrapWithSecurity(ontologySystemPrompt) },
                  { role: "user", content: `Создай TTL-онтологию для экспертной линзы "${name}" с ключевыми понятиями: ${conceptCloudText}` },
                ],
                temperature: 0.3,
              }),
            });

            if (!aiResponse.ok) {
              console.error(`AI gateway error for domain ontology ${name}:`, aiResponse.status);
              return;
            }

            const aiResult = await aiResponse.json();
            const content = aiResult.choices?.[0]?.message?.content;

            if (!content) {
              console.error(`Empty AI response for domain ontology ${name}`);
              return;
            }

            // Parse JSON from response
            let parsedResult: { ttl_content: string; concept_cloud: string[] };
            try {
              const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
              const jsonStr = jsonMatch ? jsonMatch[1].trim() : content.trim();
              parsedResult = JSON.parse(jsonStr);
            } catch (parseError) {
              console.error(`Failed to parse domain ontology for ${name}:`, parseError);
              return;
            }

            // Update ontology with generated TTL
            const { error: updateError } = await supabase
              .from("ontologies")
              .update({
                ttl_content: parsedResult.ttl_content,
                concept_cloud: parsedResult.concept_cloud || conceptCloud,
                generated_at: new Date().toISOString(),
              })
              .eq("id", ontologyId);

            if (updateError) {
              console.error(`Failed to update domain ontology ${name}:`, updateError);
            } else {
              console.log(`Successfully generated TTL for domain ontology: ${name}`);
            }
          } catch (error) {
            console.error(`Error generating domain ontology TTL for ${name}:`, error);
          }
        };

        // Use EdgeRuntime.waitUntil for background processing
        const backgroundTask = async () => {
          console.log("Starting background generation tasks...");
          
          // Step 1: Generate artifact ontologies (glossaries)
          if (generationOptions?.generateOntologies !== false && createdArtifacts && createdArtifacts.length > 0) {
            console.log("Generating artifact ontologies (glossaries)...");
            for (let i = 0; i < createdArtifacts.length; i++) {
              const artifact = createdArtifacts[i];
              const originalArtifact = structure.artifacts[i];
              await generateOntologyForArtifact(artifact, originalArtifact);
            }
          }

          // Step 1b: Generate domain ontologies (expert lenses)
          if (generationOptions?.generateOntologies !== false) {
            const domainOntologies = structure.domainOntologies || [];
            if (domainOntologies.length > 0) {
              console.log("Generating domain ontologies (expert lenses)...");
              
              // Fetch the created domain ontologies to get their IDs
              const { data: createdDomainOnts } = await supabase
                .from("ontologies")
                .select("id, name, concept_cloud")
                .eq("domain_id", domainData.id)
                .eq("ontology_type", "domain");
              
              if (createdDomainOnts) {
                for (const ont of createdDomainOnts) {
                  await generateDomainOntologyTTL(ont.id, ont.name, ont.concept_cloud || []);
                }
              }
            }
          }
          
          console.log("Background generation tasks completed");
        };
        
        // @ts-ignore - EdgeRuntime is available in Supabase Edge Functions
        if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime.waitUntil) {
          // @ts-ignore
          EdgeRuntime.waitUntil(backgroundTask());
        } else {
          // Fallback: don't await, just start the task
          backgroundTask().catch(console.error);
        }

        return new Response(
          JSON.stringify({ 
            success: true, 
            domainId: domainData.id,
            artifactsCount: createdArtifacts?.length || 0,
            message: "Область знаний и документы созданы. Лупы экспертов генерируются в фоновом режиме." 
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } catch (parseError) {
        console.error("Failed to parse or create:", parseError);
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: "Не удалось распарсить структуру или создать записи" 
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Regular chat flow - call LLM
    const aiStartTime = Date.now();
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: promptModel,
        messages: [
          { role: "system", content: wrapWithSecurity(systemPrompt) },
          ...messages,
        ],
        stream: true,
      }),
    });

    const aiResponseTime = Date.now() - aiStartTime;

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      await logAIRequest(promptModel, aiResponseTime, response.status === 429 ? "rate_limited" : "error", 0, 0, errorText);
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Превышен лимит запросов, попробуйте позже." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Требуется пополнение баланса." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ error: "Ошибка AI-сервиса" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Log the streaming request
    const estimatedInputTokens = Math.ceil((systemPrompt.length + messages.reduce((acc: number, m: any) => acc + m.content.length, 0)) / 4);
    await logAIRequest(promptModel, aiResponseTime, "success", estimatedInputTokens, 0);

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (error) {
    console.error("create-domain error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
