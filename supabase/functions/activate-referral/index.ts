import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } =
      await userClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = claimsData.claims.sub as string;

    const { referral_code } = await req.json();
    if (!referral_code || typeof referral_code !== "string" || referral_code.length < 4 || referral_code.length > 20) {
      return new Response(
        JSON.stringify({ error: "Invalid referral code" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const code = referral_code.trim().toUpperCase();
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Find partner profile by referral code
    const { data: partnerProfile, error: ppError } = await adminClient
      .from("partner_profiles")
      .select("account_id")
      .eq("referral_code", code)
      .single();

    if (ppError || !partnerProfile) {
      return new Response(
        JSON.stringify({ error: "Referral code not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const partnerAccountId = partnerProfile.account_id;

    // Find user's own account
    const { data: userAccounts } = await adminClient
      .from("account_members")
      .select("account_id")
      .eq("user_id", userId);

    if (!userAccounts || userAccounts.length === 0) {
      return new Response(
        JSON.stringify({ error: "No account found for user" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const userAccountId = userAccounts[0].account_id;

    if (userAccountId === partnerAccountId) {
      return new Response(
        JSON.stringify({ error: "Cannot subscribe to own domains" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get partner's published domains with details
    const { data: publishedDomains } = await adminClient
      .from("domains")
      .select("id, name, description")
      .eq("account_id", partnerAccountId)
      .eq("status", "published");

    if (!publishedDomains || publishedDomains.length === 0) {
      return new Response(
        JSON.stringify({ message: "No published domains", subscribed: 0, copied_projects: 0 }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check existing subscriptions to avoid duplicates
    const { data: existingSubs } = await adminClient
      .from("account_domain_subscriptions")
      .select("domain_id")
      .eq("account_id", userAccountId)
      .eq("partner_account_id", partnerAccountId);

    const existingDomainIds = new Set(
      (existingSubs || []).map((s: { domain_id: string }) => s.domain_id)
    );

    const newDomains = publishedDomains.filter(
      (d: { id: string }) => !existingDomainIds.has(d.id)
    );

    // Create subscriptions for ontology access (read-only)
    const newSubs = newDomains.map((d: { id: string }) => ({
      account_id: userAccountId,
      domain_id: d.id,
      partner_account_id: partnerAccountId,
    }));

    if (newSubs.length > 0) {
      const { error: insertError } = await adminClient
        .from("account_domain_subscriptions")
        .insert(newSubs);

      if (insertError) {
        console.error("Insert error:", insertError);
        return new Response(
          JSON.stringify({ error: "Failed to create subscriptions" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Process each new domain: create mirror domain, copy artifacts & projects
    let copiedProjects = 0;

    for (const srcDomain of newDomains) {
      try {
        // Create mirror domain in subscriber's account
        const { data: mirrorDomain, error: domainErr } = await adminClient
          .from("domains")
          .insert({
            name: srcDomain.name,
            account_id: userAccountId,
            description: srcDomain.description,
            status: "draft",
          })
          .select("id")
          .single();

        if (domainErr || !mirrorDomain) {
          console.error("Error creating mirror domain:", domainErr);
          continue;
        }

        // === Copy artifacts (шаблоны) — editable by subscriber ===
        const { data: srcArtifacts } = await adminClient
          .from("artifacts")
          .select("id, name, description, tools_description")
          .eq("domain_id", srcDomain.id);

        const artifactIdMap = new Map<string, string>();

        for (const art of (srcArtifacts || [])) {
          const { data: newArt } = await adminClient
            .from("artifacts")
            .insert({
              name: art.name,
              description: art.description,
              tools_description: art.tools_description,
              domain_id: mirrorDomain.id,
            })
            .select("id")
            .single();

          if (newArt) artifactIdMap.set(art.id, newArt.id);
        }

        // === Copy artifact ontologies (type='artifact') ===
        const { data: srcArtOntologies } = await adminClient
          .from("ontologies")
          .select("id, name, artifact_id, ttl_content, concept_cloud, tool_type_id")
          .eq("domain_id", srcDomain.id)
          .eq("ontology_type", "artifact");

        const ontologyIdMap = new Map<string, string>();

        for (const ont of (srcArtOntologies || [])) {
          const newArtifactId = ont.artifact_id ? artifactIdMap.get(ont.artifact_id) : null;
          const { data: newOnt } = await adminClient
            .from("ontologies")
            .insert({
              name: ont.name,
              artifact_id: newArtifactId || null,
              domain_id: mirrorDomain.id,
              ttl_content: ont.ttl_content,
              concept_cloud: ont.concept_cloud,
              ontology_type: "artifact",
              tool_type_id: ont.tool_type_id,
            })
            .select("id")
            .single();

          if (newOnt) ontologyIdMap.set(ont.id, newOnt.id);
        }

        // === Copy artifact_ontologies junction ===
        for (const [srcArtId, newArtId] of artifactIdMap) {
          const { data: srcJunctions } = await adminClient
            .from("artifact_ontologies")
            .select("ontology_id")
            .eq("artifact_id", srcArtId);

          for (const j of (srcJunctions || [])) {
            const newOntId = ontologyIdMap.get(j.ontology_id) || j.ontology_id;
            await adminClient.from("artifact_ontologies").insert({
              artifact_id: newArtId,
              ontology_id: newOntId,
            });
          }
        }

        // === Copy artifact_test_data ===
        for (const [srcArtId, newArtId] of artifactIdMap) {
          const { data: srcTests } = await adminClient
            .from("artifact_test_data")
            .select("input_data, query, result, ontology_id")
            .eq("artifact_id", srcArtId);

          for (const t of (srcTests || [])) {
            const newOntId = t.ontology_id ? (ontologyIdMap.get(t.ontology_id) || t.ontology_id) : null;
            await adminClient.from("artifact_test_data").insert({
              artifact_id: newArtId,
              ontology_id: newOntId,
              input_data: t.input_data,
              query: t.query,
              result: t.result,
            });
          }
        }

        // === Copy published projects to mirror domain ===
        const { data: publishedProjects } = await adminClient
          .from("projects")
          .select("id, name")
          .eq("domain_id", srcDomain.id)
          .eq("is_published", true);

        for (const srcProject of (publishedProjects || [])) {
          try {
            const { data: newProject, error: projErr } = await adminClient
              .from("projects")
              .insert({
                name: srcProject.name,
                domain_id: mirrorDomain.id,
                is_published: false,
              })
              .select("id")
              .single();

            if (projErr || !newProject) {
              console.error("Error copying project:", projErr);
              continue;
            }

            // Get workflows for the source project
            const { data: srcWorkflows } = await adminClient
              .from("workflows")
              .select("id, name")
              .eq("project_id", srcProject.id);

            for (const srcWorkflow of (srcWorkflows || [])) {
              const { data: newWorkflow, error: wfErr } = await adminClient
                .from("workflows")
                .insert({
                  name: srcWorkflow.name,
                  project_id: newProject.id,
                })
                .select("id")
                .single();

              if (wfErr || !newWorkflow) continue;

              // Copy stages
              const { data: srcStages } = await adminClient
                .from("stages")
                .select("id, name, color, sort_order")
                .eq("workflow_id", srcWorkflow.id)
                .order("sort_order");

              const stageIdMap = new Map<string, string>();
              for (const srcStage of (srcStages || [])) {
                const { data: newStage } = await adminClient
                  .from("stages")
                  .insert({
                    name: srcStage.name,
                    color: srcStage.color,
                    sort_order: srcStage.sort_order,
                    workflow_id: newWorkflow.id,
                  })
                  .select("id")
                  .single();
                if (newStage) stageIdMap.set(srcStage.id, newStage.id);
              }

              // Copy steps
              const { data: srcSteps } = await adminClient
                .from("steps")
                .select("id, name, stage_id, position_x, position_y, is_valid")
                .eq("workflow_id", srcWorkflow.id);

              const stepIdMap = new Map<string, string>();
              for (const srcStep of (srcSteps || [])) {
                const { data: newStep } = await adminClient
                  .from("steps")
                  .insert({
                    name: srcStep.name,
                    stage_id: srcStep.stage_id ? (stageIdMap.get(srcStep.stage_id) || null) : null,
                    position_x: srcStep.position_x,
                    position_y: srcStep.position_y,
                    is_valid: srcStep.is_valid,
                    workflow_id: newWorkflow.id,
                  })
                  .select("id")
                  .single();
                if (newStep) stepIdMap.set(srcStep.id, newStep.id);
              }

              // Copy edges
              const { data: srcEdges } = await adminClient
                .from("edges")
                .select("source_step_id, target_step_id")
                .eq("workflow_id", srcWorkflow.id);

              for (const srcEdge of (srcEdges || [])) {
                const newSource = stepIdMap.get(srcEdge.source_step_id);
                const newTarget = stepIdMap.get(srcEdge.target_step_id);
                if (newSource && newTarget) {
                  await adminClient.from("edges").insert({
                    source_step_id: newSource,
                    target_step_id: newTarget,
                    workflow_id: newWorkflow.id,
                  });
                }
              }

              // Copy step artifacts and ontologies
              for (const [srcStepId, newStepId] of stepIdMap) {
                // Input artifacts — use mapped (copied) artifact IDs
                const { data: srcInputs } = await adminClient
                  .from("step_input_artifacts")
                  .select("artifact_id")
                  .eq("step_id", srcStepId);

                for (const input of (srcInputs || [])) {
                  const mappedArtId = artifactIdMap.get(input.artifact_id) || input.artifact_id;
                  await adminClient.from("step_input_artifacts").insert({
                    step_id: newStepId,
                    artifact_id: mappedArtId,
                  });
                }

                // Output artifacts — use mapped (copied) artifact IDs
                const { data: srcOutputs } = await adminClient
                  .from("step_output_artifacts")
                  .select("artifact_id")
                  .eq("step_id", srcStepId);

                for (const output of (srcOutputs || [])) {
                  const mappedArtId = artifactIdMap.get(output.artifact_id) || output.artifact_id;
                  await adminClient.from("step_output_artifacts").insert({
                    step_id: newStepId,
                    artifact_id: mappedArtId,
                  });
                }

                // Domain ontologies — keep ORIGINAL IDs (read-only via subscription)
                const { data: srcOnts } = await adminClient
                  .from("step_domain_ontologies")
                  .select("ontology_id")
                  .eq("step_id", srcStepId);

                for (const ont of (srcOnts || [])) {
                  await adminClient.from("step_domain_ontologies").insert({
                    step_id: newStepId,
                    ontology_id: ont.ontology_id,
                  });
                }

                // Agent config
                const { data: srcAgent } = await adminClient
                  .from("agents")
                  .select("system_prompt, tools, prompt_id")
                  .eq("step_id", srcStepId)
                  .maybeSingle();

                if (srcAgent) {
                  await adminClient.from("agents").insert({
                    step_id: newStepId,
                    system_prompt: srcAgent.system_prompt,
                    tools: srcAgent.tools,
                    prompt_id: srcAgent.prompt_id,
                  });
                }
              }
            }

            copiedProjects++;
          } catch (err) {
            console.error("Error copying project:", err);
          }
        }
      } catch (err) {
        console.error("Error processing domain:", err);
      }
    }

    // Clear referral_code from user metadata
    await adminClient.auth.admin.updateUserById(userId, {
      user_metadata: { referral_code: null },
    });

    return new Response(
      JSON.stringify({
        message: "Subscribed successfully",
        subscribed: newSubs.length,
        total_domains: publishedDomains.length,
        copied_projects: copiedProjects,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("activate-referral error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
