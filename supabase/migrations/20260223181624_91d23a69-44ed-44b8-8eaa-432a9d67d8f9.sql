
-- ============================================================
-- P1: Удаление дублирующих SELECT-политик
-- (ALL-политика уже покрывает SELECT, дубли создают лишнюю нагрузку)
-- ============================================================

-- agents
DROP POLICY IF EXISTS "Account members can view agents" ON public.agents;
DROP POLICY IF EXISTS "Super admins can view all agents" ON public.agents;

-- artifacts
DROP POLICY IF EXISTS "Account members can view artifacts" ON public.artifacts;
DROP POLICY IF EXISTS "Super admins can view all artifacts" ON public.artifacts;

-- artifact_ontologies
DROP POLICY IF EXISTS "Account members can view artifact ontologies" ON public.artifact_ontologies;
DROP POLICY IF EXISTS "Super admins can view all artifact ontologies" ON public.artifact_ontologies;

-- artifact_test_data
DROP POLICY IF EXISTS "Account members can view test data" ON public.artifact_test_data;
DROP POLICY IF EXISTS "Super admins can view all test data" ON public.artifact_test_data;

-- domain_tools
DROP POLICY IF EXISTS "Account members can view domain tools" ON public.domain_tools;
DROP POLICY IF EXISTS "Super admins can view all domain tools" ON public.domain_tools;

-- domains
DROP POLICY IF EXISTS "Account members can view domains" ON public.domains;
DROP POLICY IF EXISTS "Super admins can view all domains" ON public.domains;

-- edges
DROP POLICY IF EXISTS "Account members can view edges" ON public.edges;
DROP POLICY IF EXISTS "Super admins can view all edges" ON public.edges;

-- stages
DROP POLICY IF EXISTS "Account members can view stages" ON public.stages;
DROP POLICY IF EXISTS "Super admins can view all stages" ON public.stages;

-- steps
DROP POLICY IF EXISTS "Account members can view steps" ON public.steps;
DROP POLICY IF EXISTS "Super admins can view all steps" ON public.steps;

-- step_input_artifacts
DROP POLICY IF EXISTS "Account members can view step input artifacts" ON public.step_input_artifacts;
DROP POLICY IF EXISTS "Super admins can view all step input artifacts" ON public.step_input_artifacts;

-- step_output_artifacts
DROP POLICY IF EXISTS "Account members can view step artifacts" ON public.step_output_artifacts;
DROP POLICY IF EXISTS "Super admins can view all step output artifacts" ON public.step_output_artifacts;

-- step_domain_ontologies
DROP POLICY IF EXISTS "Account members can view step ontologies" ON public.step_domain_ontologies;
DROP POLICY IF EXISTS "Super admins can view all step ontologies" ON public.step_domain_ontologies;

-- step_tools
DROP POLICY IF EXISTS "Account members can view step tools" ON public.step_tools;
DROP POLICY IF EXISTS "Super admins can view all step tools" ON public.step_tools;

-- step_artifact_tools
DROP POLICY IF EXISTS "Account members can view step artifact tools" ON public.step_artifact_tools;
DROP POLICY IF EXISTS "Super admins can view all step artifact tools" ON public.step_artifact_tools;

-- account_domain_subscriptions
DROP POLICY IF EXISTS "Account members can view own subscriptions" ON public.account_domain_subscriptions;

-- accounts
DROP POLICY IF EXISTS "Super admins can view all accounts" ON public.accounts;

-- project_members
DROP POLICY IF EXISTS "Super admins can view all project members" ON public.project_members;

-- ontologies
DROP POLICY IF EXISTS "Account members can view ontologies" ON public.ontologies;
DROP POLICY IF EXISTS "Super admins can view all ontologies" ON public.ontologies;

-- ============================================================
-- P2: Создание индексов на FK-столбцах для ускорения RLS JOIN'ов
-- ============================================================

-- Core navigation FK columns used in multi-level JOINs
CREATE INDEX IF NOT EXISTS idx_steps_workflow_id ON public.steps(workflow_id);
CREATE INDEX IF NOT EXISTS idx_steps_stage_id ON public.steps(stage_id);
CREATE INDEX IF NOT EXISTS idx_workflows_project_id ON public.workflows(project_id);
CREATE INDEX IF NOT EXISTS idx_projects_domain_id ON public.projects(domain_id);
CREATE INDEX IF NOT EXISTS idx_domains_account_id ON public.domains(account_id);

-- Chat-related FK columns
CREATE INDEX IF NOT EXISTS idx_chat_sessions_step_id ON public.chat_sessions(step_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_id ON public.chat_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session_id ON public.chat_messages(session_id);

-- Step configuration FK columns
CREATE INDEX IF NOT EXISTS idx_step_input_artifacts_step_id ON public.step_input_artifacts(step_id);
CREATE INDEX IF NOT EXISTS idx_step_output_artifacts_step_id ON public.step_output_artifacts(step_id);
CREATE INDEX IF NOT EXISTS idx_step_domain_ontologies_step_id ON public.step_domain_ontologies(step_id);
CREATE INDEX IF NOT EXISTS idx_step_tools_step_id ON public.step_tools(step_id);
CREATE INDEX IF NOT EXISTS idx_step_artifact_tools_step_id ON public.step_artifact_tools(step_id);

-- Agent and edge FK columns
CREATE INDEX IF NOT EXISTS idx_agents_step_id ON public.agents(step_id);
CREATE INDEX IF NOT EXISTS idx_edges_workflow_id ON public.edges(workflow_id);
CREATE INDEX IF NOT EXISTS idx_edges_source_step_id ON public.edges(source_step_id);
CREATE INDEX IF NOT EXISTS idx_edges_target_step_id ON public.edges(target_step_id);

-- Membership lookups
CREATE INDEX IF NOT EXISTS idx_account_members_user_id ON public.account_members(user_id);
CREATE INDEX IF NOT EXISTS idx_account_members_account_id ON public.account_members(account_id);
CREATE INDEX IF NOT EXISTS idx_project_members_user_id ON public.project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_project_members_project_id ON public.project_members(project_id);

-- Ontology and artifact FK columns
CREATE INDEX IF NOT EXISTS idx_ontologies_domain_id ON public.ontologies(domain_id);
CREATE INDEX IF NOT EXISTS idx_ontologies_artifact_id ON public.ontologies(artifact_id);
CREATE INDEX IF NOT EXISTS idx_artifacts_domain_id ON public.artifacts(domain_id);
CREATE INDEX IF NOT EXISTS idx_domain_tools_domain_id ON public.domain_tools(domain_id);

-- Subscriptions
CREATE INDEX IF NOT EXISTS idx_account_domain_subs_account_id ON public.account_domain_subscriptions(account_id);
CREATE INDEX IF NOT EXISTS idx_account_domain_subs_domain_id ON public.account_domain_subscriptions(domain_id);

-- AI logs
CREATE INDEX IF NOT EXISTS idx_ai_request_logs_user_id ON public.ai_request_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_request_logs_session_id ON public.ai_request_logs(session_id);
