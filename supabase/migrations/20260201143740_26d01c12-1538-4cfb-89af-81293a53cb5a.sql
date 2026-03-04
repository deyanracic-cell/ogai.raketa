-- ============================================
-- 1. ENUMS
-- ============================================
CREATE TYPE public.app_role AS ENUM ('admin', 'member', 'viewer');
CREATE TYPE public.stage_color AS ENUM ('1', '2', '3', '4');
CREATE TYPE public.chat_role AS ENUM ('user', 'assistant', 'system');

-- ============================================
-- 2. PROFILES & ROLES
-- ============================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL UNIQUE,
  display_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL DEFAULT 'member',
  UNIQUE (user_id, role)
);

-- ============================================
-- 3. CORE HIERARCHY: Account > Domain > Project
-- ============================================
CREATE TABLE public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.account_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL DEFAULT 'member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, user_id)
);

CREATE TABLE public.domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  account_id UUID REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  domain_id UUID REFERENCES public.domains(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================
-- 4. WORKFLOW ENTITIES
-- ============================================
CREATE TABLE public.workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  workflow_id UUID REFERENCES public.workflows(id) ON DELETE CASCADE NOT NULL,
  color stage_color NOT NULL DEFAULT '1',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  domain_id UUID REFERENCES public.domains(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.ontology_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  artifact_id UUID REFERENCES public.artifacts(id) ON DELETE CASCADE NOT NULL UNIQUE,
  ttl_content TEXT,
  concept_cloud TEXT[] DEFAULT '{}',
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  workflow_id UUID REFERENCES public.workflows(id) ON DELETE CASCADE NOT NULL,
  stage_id UUID REFERENCES public.stages(id) ON DELETE SET NULL,
  position_x REAL NOT NULL DEFAULT 0,
  position_y REAL NOT NULL DEFAULT 0,
  input_artifact_id UUID REFERENCES public.artifacts(id) ON DELETE SET NULL,
  is_valid BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.step_output_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id UUID REFERENCES public.steps(id) ON DELETE CASCADE NOT NULL,
  artifact_id UUID REFERENCES public.artifacts(id) ON DELETE CASCADE NOT NULL,
  UNIQUE (step_id, artifact_id)
);

CREATE TABLE public.edges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID REFERENCES public.workflows(id) ON DELETE CASCADE NOT NULL,
  source_step_id UUID REFERENCES public.steps(id) ON DELETE CASCADE NOT NULL,
  target_step_id UUID REFERENCES public.steps(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================
-- 5. AGENTS & CHAT
-- ============================================
CREATE TABLE public.agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id UUID REFERENCES public.steps(id) ON DELETE CASCADE NOT NULL UNIQUE,
  system_prompt TEXT,
  tools TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id UUID REFERENCES public.steps(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  selected_output_artifact_id UUID REFERENCES public.artifacts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES public.chat_sessions(id) ON DELETE CASCADE NOT NULL,
  role chat_role NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================
-- 6. INDEXES
-- ============================================
CREATE INDEX idx_domains_account ON public.domains(account_id);
CREATE INDEX idx_projects_domain ON public.projects(domain_id);
CREATE INDEX idx_workflows_project ON public.workflows(project_id);
CREATE INDEX idx_stages_workflow ON public.stages(workflow_id);
CREATE INDEX idx_steps_workflow ON public.steps(workflow_id);
CREATE INDEX idx_steps_stage ON public.steps(stage_id);
CREATE INDEX idx_edges_workflow ON public.edges(workflow_id);
CREATE INDEX idx_artifacts_domain ON public.artifacts(domain_id);
CREATE INDEX idx_chat_sessions_step ON public.chat_sessions(step_id);
CREATE INDEX idx_chat_sessions_user ON public.chat_sessions(user_id);
CREATE INDEX idx_chat_messages_session ON public.chat_messages(session_id);
CREATE INDEX idx_account_members_user ON public.account_members(user_id);

-- ============================================
-- 7. HELPER FUNCTIONS
-- ============================================
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.is_account_member(_user_id UUID, _account_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.account_members
    WHERE user_id = _user_id AND account_id = _account_id
  )
$$;

CREATE OR REPLACE FUNCTION public.get_user_account_ids(_user_id UUID)
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT account_id FROM public.account_members WHERE user_id = _user_id
$$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- ============================================
-- 8. TRIGGERS FOR updated_at
-- ============================================
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_accounts_updated_at BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_domains_updated_at BEFORE UPDATE ON public.domains
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_workflows_updated_at BEFORE UPDATE ON public.workflows
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_artifacts_updated_at BEFORE UPDATE ON public.artifacts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_steps_updated_at BEFORE UPDATE ON public.steps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_agents_updated_at BEFORE UPDATE ON public.agents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_chat_sessions_updated_at BEFORE UPDATE ON public.chat_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================
-- 9. ENABLE RLS
-- ============================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.step_output_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ontology_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- ============================================
-- 10. RLS POLICIES
-- ============================================

-- Profiles
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- User Roles (admin only management)
CREATE POLICY "Users can view own roles" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id);

-- Accounts (members can view)
CREATE POLICY "Account members can view account" ON public.accounts
  FOR SELECT USING (public.is_account_member(auth.uid(), id));
CREATE POLICY "Account owner can update" ON public.accounts
  FOR UPDATE USING (auth.uid() = owner_id);
CREATE POLICY "Authenticated users can create account" ON public.accounts
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

-- Account Members
CREATE POLICY "Members can view account members" ON public.account_members
  FOR SELECT USING (public.is_account_member(auth.uid(), account_id));
CREATE POLICY "Account owner can manage members" ON public.account_members
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.accounts WHERE id = account_id AND owner_id = auth.uid())
  );

-- Domains (account members can access)
CREATE POLICY "Account members can view domains" ON public.domains
  FOR SELECT USING (public.is_account_member(auth.uid(), account_id));
CREATE POLICY "Account members can manage domains" ON public.domains
  FOR ALL USING (public.is_account_member(auth.uid(), account_id));

-- Projects
CREATE POLICY "Account members can view projects" ON public.projects
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.domains d WHERE d.id = domain_id AND public.is_account_member(auth.uid(), d.account_id))
  );
CREATE POLICY "Account members can manage projects" ON public.projects
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.domains d WHERE d.id = domain_id AND public.is_account_member(auth.uid(), d.account_id))
  );

-- Workflows
CREATE POLICY "Account members can view workflows" ON public.workflows
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.domains d ON d.id = p.domain_id
      WHERE p.id = project_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );
CREATE POLICY "Account members can manage workflows" ON public.workflows
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.domains d ON d.id = p.domain_id
      WHERE p.id = project_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );

-- Stages
CREATE POLICY "Account members can view stages" ON public.stages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workflows w
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE w.id = workflow_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );
CREATE POLICY "Account members can manage stages" ON public.stages
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.workflows w
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE w.id = workflow_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );

-- Steps
CREATE POLICY "Account members can view steps" ON public.steps
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workflows w
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE w.id = workflow_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );
CREATE POLICY "Account members can manage steps" ON public.steps
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.workflows w
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE w.id = workflow_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );

-- Step Output Artifacts
CREATE POLICY "Account members can view step artifacts" ON public.step_output_artifacts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.steps s
      JOIN public.workflows w ON w.id = s.workflow_id
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE s.id = step_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );
CREATE POLICY "Account members can manage step artifacts" ON public.step_output_artifacts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.steps s
      JOIN public.workflows w ON w.id = s.workflow_id
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE s.id = step_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );

-- Edges
CREATE POLICY "Account members can view edges" ON public.edges
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workflows w
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE w.id = workflow_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );
CREATE POLICY "Account members can manage edges" ON public.edges
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.workflows w
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE w.id = workflow_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );

-- Artifacts (domain level)
CREATE POLICY "Account members can view artifacts" ON public.artifacts
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.domains d WHERE d.id = domain_id AND public.is_account_member(auth.uid(), d.account_id))
  );
CREATE POLICY "Account members can manage artifacts" ON public.artifacts
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.domains d WHERE d.id = domain_id AND public.is_account_member(auth.uid(), d.account_id))
  );

-- Ontology Modules
CREATE POLICY "Account members can view ontology" ON public.ontology_modules
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.artifacts a
      JOIN public.domains d ON d.id = a.domain_id
      WHERE a.id = artifact_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );
CREATE POLICY "Account members can manage ontology" ON public.ontology_modules
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.artifacts a
      JOIN public.domains d ON d.id = a.domain_id
      WHERE a.id = artifact_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );

-- Agents
CREATE POLICY "Account members can view agents" ON public.agents
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.steps s
      JOIN public.workflows w ON w.id = s.workflow_id
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE s.id = step_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );
CREATE POLICY "Account members can manage agents" ON public.agents
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.steps s
      JOIN public.workflows w ON w.id = s.workflow_id
      JOIN public.projects p ON p.id = w.project_id
      JOIN public.domains d ON d.id = p.domain_id
      WHERE s.id = step_id AND public.is_account_member(auth.uid(), d.account_id)
    )
  );

-- Chat Sessions
CREATE POLICY "Users can view own chat sessions" ON public.chat_sessions
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can create own chat sessions" ON public.chat_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own chat sessions" ON public.chat_sessions
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own chat sessions" ON public.chat_sessions
  FOR DELETE USING (auth.uid() = user_id);

-- Chat Messages
CREATE POLICY "Users can view own chat messages" ON public.chat_messages
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.chat_sessions cs WHERE cs.id = session_id AND cs.user_id = auth.uid())
  );
CREATE POLICY "Users can create own chat messages" ON public.chat_messages
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.chat_sessions cs WHERE cs.id = session_id AND cs.user_id = auth.uid())
  );

-- ============================================
-- 11. AUTO-CREATE PROFILE ON SIGNUP
-- ============================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'display_name');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();