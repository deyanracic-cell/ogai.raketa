import "https://deno.land/x/xhr@0.3.0/mod.ts";
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { wrapWithSecurity } from "../_shared/security-prompt.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { messages, projectId: rawProjectId, projectName, domainId, domainName, artifacts, ontologies: domainOntologies, action } = await req.json();
    let projectId = rawProjectId;
    if (!messages || !Array.isArray(messages)) {
      return new Response(
        JSON.stringify({ error: 'Messages array is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Extract user ID for logging and balance check
    const authHeader = req.headers.get("Authorization");
    let userId: string | null = null;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "");
      const supabaseAuth = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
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

    // Get custom prompt
    const { data: promptData, error: promptError } = await supabase
      .from('prompts')
      .select('content, model')
      .eq('name', 'workflow-creator')
      .single();
    
    if (promptError || !promptData?.content) {
      return new Response(
        JSON.stringify({ error: 'Промпт workflow-creator не найден в базе данных. Обратитесь к администратору.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let systemPrompt = promptData.content;
    const promptModel = promptData.model || 'google/gemini-2.5-flash';

    // Add context about project and domain
    if (projectName || domainName) {
      systemPrompt += `\n\nКонтекст: Процесс создаётся для проекта "${projectName || 'Без названия'}" в домене "${domainName || 'Без домена'}".`;
    }

    // Add artifacts context
    if (artifacts && Array.isArray(artifacts) && artifacts.length > 0) {
      const artifactsList = artifacts.map((a: { name: string; description?: string }) => `- ${a.name}${a.description ? ` (${a.description})` : ''}`).join('\n');
      systemPrompt += `\n\nДоступные Шаблоны домена:\n${artifactsList}`;
      systemPrompt += `\n\n**ВАЖНО:** Максимально используй существующие Шаблоны из списка выше. Предлагай создание новых Шаблонов (в поле newArtifacts) ТОЛЬКО если подходящего шаблона действительно нет в списке. Для каждого шага старайся найти наиболее подходящий существующий Шаблон по смыслу.`;
    } else {
      systemPrompt += `\n\nВ домене пока нет Шаблонов. Предложи создать необходимые Шаблоны — они будут созданы автоматически.`;
    }

    // Add ontologies (expert lenses) context
    if (domainOntologies && Array.isArray(domainOntologies) && domainOntologies.length > 0) {
      const ontologiesList = domainOntologies.map((o: { name: string }) => `- ${o.name}`).join('\n');
      systemPrompt += `\n\nДоступные Лупы экспертов домена:\n${ontologiesList}`;
      systemPrompt += `\n\n**ВАЖНО:** Максимально используй существующие Лупы экспертов из списка выше. НЕ предлагай создавать новые Лупы, если подходящая уже есть.`;
    } else {
      systemPrompt += `\n\nВ домене пока нет Луп экспертов.`;
    }

    // If action is 'create', parse structure and create in DB
    if (action === 'create') {
      console.log('Create action received. domainId:', domainId, 'projectId:', projectId);
      if (!domainId) {
        console.error('domainId is missing. Full request body keys:', Object.keys(await req.clone().json?.() || {}));
        return new Response(
          JSON.stringify({ error: 'domainId is required for workflow creation. Пожалуйста, выберите домен.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const lastAssistantMessage = [...messages].reverse().find((m: { role: string }) => m.role === 'assistant');
      if (!lastAssistantMessage) {
        return new Response(
          JSON.stringify({ error: 'No structure to create' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const jsonMatch = lastAssistantMessage.content.match(/```json\s*([\s\S]*?)```/);
      if (!jsonMatch) {
        return new Response(
          JSON.stringify({ error: 'Could not find workflow structure in message' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const structure = JSON.parse(jsonMatch[1]);
      console.log('Parsed workflow structure:', structure);

      // Auto-create project if needed
      if (projectId === 'auto' && domainId) {
        const projectName = structure.workflow.name || 'Новый проект';
        const { data: newProject, error: projError } = await supabase
          .from('projects')
          .insert({ domain_id: domainId, name: projectName })
          .select()
          .single();

        if (projError) {
          console.error('Project auto-creation error:', projError);
          throw projError;
        }
        projectId = newProject.id;
        console.log('Auto-created project:', newProject);
      }

      // --- Step 1: Create new artifacts if specified ---
      const existingArtifacts = artifacts && Array.isArray(artifacts) ? artifacts : [];
      const artifactNameToId: Record<string, string> = {};
      
      // Map existing artifacts
      for (const a of existingArtifacts) {
        artifactNameToId[a.name.toLowerCase()] = a.id;
      }

      // Create new artifacts from newArtifacts array
      if (structure.newArtifacts && Array.isArray(structure.newArtifacts)) {
        for (const newArt of structure.newArtifacts) {
          if (artifactNameToId[newArt.name.toLowerCase()]) continue; // Already exists
          
          const { data: artData, error: artError } = await supabase
            .from('artifacts')
            .insert({
              domain_id: domainId,
              name: newArt.name,
              description: newArt.description || null,
            })
            .select()
            .single();

          if (artError) {
            console.error('Artifact creation error:', artError);
            throw artError;
          }
          artifactNameToId[newArt.name.toLowerCase()] = artData.id;
          console.log('Created new artifact:', artData.name, artData.id);
        }
      }

      // Also check for artifacts referenced in steps that aren't in existing or newArtifacts
      const allReferencedNames = new Set<string>();
      for (const stage of structure.stages) {
        for (const step of stage.steps || []) {
          if (step.inputArtifacts && Array.isArray(step.inputArtifacts)) {
            step.inputArtifacts.forEach((name: string) => allReferencedNames.add(name));
          }
          if (step.outputArtifact) {
            allReferencedNames.add(step.outputArtifact);
          }
        }
      }

      // Create any missing artifacts
      for (const name of allReferencedNames) {
        if (artifactNameToId[name.toLowerCase()]) continue;
        
        const { data: artData, error: artError } = await supabase
          .from('artifacts')
          .insert({
            domain_id: domainId,
            name: name,
            description: null,
          })
          .select()
          .single();

        if (artError) {
          console.error('Artifact creation error for referenced:', artError);
          throw artError;
        }
        artifactNameToId[name.toLowerCase()] = artData.id;
        console.log('Created referenced artifact:', artData.name, artData.id);
      }

      // --- Step 2: Load domain ontologies for linking ---
      const ontologyNameToId: Record<string, string> = {};
      if (domainId) {
        const { data: ontData } = await supabase
          .from('ontologies')
          .select('id, name')
          .eq('domain_id', domainId)
          .eq('ontology_type', 'domain');
        
        if (ontData) {
          for (const o of ontData) {
            ontologyNameToId[o.name.toLowerCase()] = o.id;
          }
        }
      }

      // --- Step 3: Create workflow ---
      const { data: workflowData, error: workflowError } = await supabase
        .from('workflows')
        .insert({ project_id: projectId, name: structure.workflow.name })
        .select()
        .single();

      if (workflowError) {
        console.error('Workflow creation error:', workflowError);
        throw workflowError;
      }
      console.log('Created workflow:', workflowData);

      // --- Step 4: Create stages, steps, agents, and link artifacts/ontologies ---
      for (let stageIdx = 0; stageIdx < structure.stages.length; stageIdx++) {
        const stage = structure.stages[stageIdx];
        
        const { data: stageData, error: stageError } = await supabase
          .from('stages')
          .insert({
            workflow_id: workflowData.id,
            name: stage.name,
            color: String(stage.color || 1),
            sort_order: stageIdx,
          })
          .select()
          .single();

        if (stageError) {
          console.error('Stage creation error:', stageError);
          throw stageError;
        }
        console.log('Created stage:', stageData);

        if (stage.steps && Array.isArray(stage.steps)) {
          for (let stepIdx = 0; stepIdx < stage.steps.length; stepIdx++) {
            const step = stage.steps[stepIdx];
            
            const { data: stepData, error: stepError } = await supabase
              .from('steps')
              .insert({
                workflow_id: workflowData.id,
                stage_id: stageData.id,
                name: step.name,
                position_x: 100 + stepIdx * 200,
                position_y: 100 + stageIdx * 150,
              })
              .select()
              .single();

            if (stepError) {
              console.error('Step creation error:', stepError);
              throw stepError;
            }
            console.log('Created step:', stepData);

            // Create agent
            const { error: agentError } = await supabase
              .from('agents')
              .insert({ step_id: stepData.id, system_prompt: null, tools: [] });

            if (agentError) {
              console.error('Agent creation error:', agentError);
              throw agentError;
            }

            // Link input artifacts
            if (step.inputArtifacts && Array.isArray(step.inputArtifacts)) {
              for (const inputName of step.inputArtifacts) {
                const artId = artifactNameToId[inputName.toLowerCase()];
                if (artId) {
                  const { error: linkError } = await supabase
                    .from('step_input_artifacts')
                    .insert({ step_id: stepData.id, artifact_id: artId });
                  if (linkError) console.error('Input artifact link error:', linkError);
                  else console.log('Linked input artifact:', inputName, 'to step:', stepData.name);
                }
              }
            }

            // Link output artifact
            if (step.outputArtifact) {
              const artId = artifactNameToId[step.outputArtifact.toLowerCase()];
              if (artId) {
                const { error: linkError } = await supabase
                  .from('step_output_artifacts')
                  .insert({ step_id: stepData.id, artifact_id: artId });
                if (linkError) console.error('Output artifact link error:', linkError);
                else console.log('Linked output artifact:', step.outputArtifact, 'to step:', stepData.name);
              }
            }

            // Link expert lenses (domain ontologies)
            if (step.expertLenses && Array.isArray(step.expertLenses)) {
              for (const lensName of step.expertLenses) {
                const ontId = ontologyNameToId[lensName.toLowerCase()];
                if (ontId) {
                  const { error: linkError } = await supabase
                    .from('step_domain_ontologies')
                    .insert({ step_id: stepData.id, ontology_id: ontId });
                  if (linkError) console.error('Ontology link error:', linkError);
                  else console.log('Linked expert lens:', lensName, 'to step:', stepData.name);
                }
              }
            }
          }
        }
      }

      return new Response(
        JSON.stringify({ success: true, workflowId: workflowData.id }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Streaming chat response
    const aiStartTime = Date.now();
    const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${LOVABLE_API_KEY}`,
      },
      body: JSON.stringify({
        model: promptModel,
        messages: [
          { role: 'system', content: wrapWithSecurity(systemPrompt) },
          ...messages
        ],
        stream: true,
      }),
    });

    const aiResponseTime = Date.now() - aiStartTime;

    if (!response.ok) {
      const errorText = await response.text();
      console.error('AI API error:', errorText);
      await logAIRequest(promptModel, aiResponseTime, response.status === 429 ? "rate_limited" : "error", 0, 0, errorText);
      throw new Error(`AI API error: ${response.status}`);
    }

    const estimatedInputTokens = Math.ceil((systemPrompt.length + messages.reduce((acc: number, m: any) => acc + m.content.length, 0)) / 4);
    await logAIRequest(promptModel, aiResponseTime, "success", estimatedInputTokens, 0);

    return new Response(response.body, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });

  } catch (error) {
    console.error('Error in create-workflow function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
