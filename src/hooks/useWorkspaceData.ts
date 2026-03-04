import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import type { Account, Domain, Project, Workflow, Stage, Step, Edge, Artifact, Ontology, DomainTool } from '@/types/workflow';

interface DbAccount {
  id: string;
  name: string;
  owner_id: string | null;
  is_partner: boolean;
  partner_status: 'pending_profile' | 'active' | null;
}

interface DbDomain {
  id: string;
  name: string;
  account_id: string;
  status: string;
}

interface DbProject {
  id: string;
  name: string;
  domain_id: string;
  is_published: boolean;
  account_name?: string;
  account_id?: string;
}

interface DbWorkflow {
  id: string;
  name: string;
  project_id: string;
}

interface DbStage {
  id: string;
  name: string;
  color: '1' | '2' | '3' | '4';
  sort_order: number;
  workflow_id: string;
}

interface DbStep {
  id: string;
  name: string;
  stage_id: string | null;
  workflow_id: string;
  position_x: number;
  position_y: number;
  is_valid: boolean;
}

interface DbEdge {
  id: string;
  source_step_id: string;
  target_step_id: string;
  workflow_id: string;
}

interface DbArtifact {
  id: string;
  name: string;
  description: string | null;
  domain_id: string;
}

interface DbOntology {
  id: string;
  name: string;
  domain_id: string;
  artifact_id: string | null;
  ttl_content?: string | null;
  concept_cloud: string[] | null;
  ontology_type: 'artifact' | 'domain' | 'tool';
  tool_type_id: string | null;
  generated_at: string;
  created_at: string;
  updated_at: string;
}

interface DbDomainTool {
  id: string;
  name: string;
  description: string | null;
  domain_id: string;
  tool_type: string;
  is_enabled: boolean;
}

interface WorkspaceRpcResult {
  is_admin: boolean;
  account_roles: { account_id: string; role: 'admin' | 'member' | 'viewer' }[];
  accounts: DbAccount[];
  domains: DbDomain[];
  subscribed_domains: DbDomain[];
  projects: DbProject[];
  member_projects: DbProject[];
  workflows: DbWorkflow[];
  artifacts: DbArtifact[];
  ontologies: DbOntology[];
  domain_tools: DbDomainTool[];
}

export function useWorkspaceData() {
  const { user } = useAuth();

  const { data: rpcData, isLoading, isError } = useQuery({
    queryKey: ['workspace-data-rpc', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_workspace_data', {
        _user_id: user!.id,
      });
      if (error) throw error;
      return data as unknown as WorkspaceRpcResult;
    },
    enabled: !!user?.id,
    staleTime: 30_000, // 30s — avoid redundant refetches on tab focus/navigation
    gcTime: 5 * 60_000, // keep in cache 5 min
    retry: 1, // only one retry to avoid long loading on persistent errors
    retryDelay: 2000,
  });

  const accountHierarchy: Account[] = useMemo(() => {
    if (!rpcData) return [];

    const { accounts, account_roles, domains, subscribed_domains, projects, member_projects, workflows, artifacts, ontologies, domain_tools } = rpcData;

    const ownDomainIds = new Set((domains || []).map(d => d.id));

    // Helper to build a Domain object
    const buildDomain = (domain: DbDomain): Domain => {
      const domainProjects = (projects || []).filter(p => p.domain_id === domain.id);
      const domainArtifacts: Artifact[] = (artifacts || [])
        .filter(a => a.domain_id === domain.id)
        .map(a => ({
          id: a.id,
          name: a.name,
          description: a.description || '',
          domainId: a.domain_id,
          ontologies: [],
        }));
      const domainOntologies: Ontology[] = (ontologies || [])
        .filter(o => o.domain_id === domain.id && o.ontology_type === 'domain')
        .map(o => ({
          id: o.id,
          artifactId: o.artifact_id,
          name: o.name,
          ttlContent: o.ttl_content || '',
          conceptCloud: o.concept_cloud || [],
          ontologyType: o.ontology_type,
          toolTypeId: o.tool_type_id,
          generatedAt: new Date(o.generated_at),
          createdAt: new Date(o.created_at),
          updatedAt: new Date(o.updated_at),
        }));
      const tools: DomainTool[] = (domain_tools || [])
        .filter(t => t.domain_id === domain.id)
        .map(t => ({
          id: t.id,
          domainId: t.domain_id,
          name: t.name,
          description: t.description || '',
          toolType: t.tool_type,
          isEnabled: t.is_enabled,
        }));

      return {
        id: domain.id,
        name: domain.name,
        accountId: domain.account_id,
        status: domain.status as 'draft' | 'published',
        artifactRepository: domainArtifacts,
        ontologies: domainOntologies,
        tools,
        projects: domainProjects.map(project => {
          const projectWorkflows = (workflows || [])
            .filter(w => w.project_id === project.id)
            .map(w => ({
              id: w.id,
              name: w.name,
              projectId: w.project_id,
              stages: [],
              steps: [],
              edges: [],
            }));

          return {
            id: project.id,
            name: project.name,
            domainId: project.domain_id,
            isPublished: project.is_published,
            workflows: projectWorkflows,
          };
        }),
      };
    };

    // Build account hierarchy
    const hierarchy: Account[] = (accounts || []).map(account => {
      const accountDomains = (domains || []).filter(d => d.account_id === account.id);
      const memberRecord = (account_roles || []).find(m => m.account_id === account.id);

      return {
        id: account.id,
        name: account.name,
        isPartner: account.is_partner,
        partnerStatus: account.partner_status,
        userRole: memberRecord?.role || null,
        domains: accountDomains.map(buildDomain),
      };
    });

    // Add subscribed domains
    if (subscribed_domains && subscribed_domains.length > 0) {
      hierarchy.push({
        id: '__subscriptions__',
        name: 'Подписки',
        isPartner: false,
        partnerStatus: null,
        userRole: null,
        domains: subscribed_domains.map(buildDomain),
      });
    }

    // Add member projects grouped by account
    if (member_projects && member_projects.length > 0) {
      const memberAccountMap = new Map<string, { accountName: string; projects: DbProject[] }>();
      for (const p of member_projects) {
        const key = p.account_id || p.domain_id;
        const accountName = p.account_name || 'Приглашения';
        const entry = memberAccountMap.get(key) || { accountName, projects: [] };
        entry.projects.push(p);
        memberAccountMap.set(key, entry);
      }

      for (const [accountKey, { accountName, projects: accountProjects }] of memberAccountMap) {
        const memberDomainMap = new Map<string, DbProject[]>();
        for (const p of accountProjects) {
          const list = memberDomainMap.get(p.domain_id) || [];
          list.push(p);
          memberDomainMap.set(p.domain_id, list);
        }

        const memberDomains: Domain[] = Array.from(memberDomainMap.entries()).map(([domainId, domainProjects]) => ({
          id: domainId,
          name: '',
          accountId: `__member_${accountKey}__`,
          status: 'published' as const,
          artifactRepository: [],
          ontologies: [],
          tools: [],
          projects: domainProjects.map(project => {
            const projectWorkflows = (workflows || [])
              .filter(w => w.project_id === project.id)
              .map(w => ({
                id: w.id,
                name: w.name,
                projectId: w.project_id,
                stages: [],
                steps: [],
                edges: [],
              }));
            return {
              id: project.id,
              name: project.name,
              domainId: project.domain_id,
              isPublished: project.is_published,
              workflows: projectWorkflows,
            };
          }),
        }));

        hierarchy.push({
          id: `__member_${accountKey}__`,
          name: accountName,
          isPartner: false,
          partnerStatus: null,
          userRole: null,
          domains: memberDomains,
        });
      }
    }

    return hierarchy;
  }, [rpcData]);

  // Determine if user can create domains
  // Super admins, active partners, and account admins can create domains
  // Only super admins, active partners, and admins of partner accounts can create domains
  // Only super-admins and account admins of active partner accounts can create domains
  const canCreateDomain = rpcData?.is_admin
    || (rpcData?.account_roles || []).some(r =>
        r.role === 'admin' &&
        (rpcData?.accounts || []).some(a => a.id === r.account_id && a.is_partner && a.partner_status === 'active')
      );

  return {
    accounts: accountHierarchy,
    canCreateDomain: !!canCreateDomain,
    isLoading,
    isError,
  };
}

export function useWorkflowDetails(workflowId: string | null) {
  // Single RPC call replaces 4 separate queries (workflow, stages, steps, edges)
  const { data: editorData, isLoading: isLoadingEditor } = useQuery({
    queryKey: ['workflow-editor-rpc', workflowId],
    queryFn: async () => {
      if (!workflowId) return null;
      const { data, error } = await supabase.rpc('get_workflow_editor_data', {
        _workflow_id: workflowId,
      });
      if (error) throw error;
      return data as {
        workflow: { id: string; name: string; project_id: string } | null;
        stages: { id: string; name: string; color: string; sort_order: number }[];
        steps: { id: string; name: string; stage_id: string | null; position_x: number; position_y: number; sort_order: number; is_valid: boolean }[];
        edges: { id: string; source_step_id: string; target_step_id: string }[];
      };
    },
    enabled: !!workflowId,
    staleTime: 30_000,
  });

  // Fetch step artifacts via RPC (single call, bypasses expensive RLS)
  const { data: stepArtifactsData, isLoading: isLoadingArtifacts } = useQuery({
    queryKey: ['workflow-step-artifacts-rpc', workflowId],
    queryFn: async () => {
      if (!workflowId) return { inputs: [], outputs: [] };
      const { data, error } = await supabase.rpc('get_workflow_step_artifacts', {
        _workflow_id: workflowId,
      });
      if (error) throw error;
      return data as { inputs: any[]; outputs: any[] };
    },
    enabled: !!workflowId,
    staleTime: 30_000,
  });

  // Build lookup maps for step artifacts
  const inputArtifactsByStep = new Map<string, Artifact[]>();
  ((stepArtifactsData?.inputs) || []).forEach((row: any) => {
    const art: Artifact = {
      id: row.artifact_id,
      name: row.name,
      description: row.description || '',
      domainId: row.domain_id,
      ontologies: [],
    };
    const list = inputArtifactsByStep.get(row.step_id) || [];
    list.push(art);
    inputArtifactsByStep.set(row.step_id, list);
  });

  const outputArtifactsByStep = new Map<string, Artifact[]>();
  ((stepArtifactsData?.outputs) || []).forEach((row: any) => {
    const art: Artifact = {
      id: row.artifact_id,
      name: row.name,
      description: row.description || '',
      domainId: row.domain_id,
      ontologies: [],
    };
    const list = outputArtifactsByStep.get(row.step_id) || [];
    list.push(art);
    outputArtifactsByStep.set(row.step_id, list);
  });

  const wf = editorData?.workflow;
  const workflowData: Workflow | null = wf ? {
    id: wf.id,
    name: wf.name,
    projectId: wf.project_id,
    stages: (editorData.stages || []).map(s => ({
      id: s.id,
      name: s.name,
      color: parseInt(s.color) as 1 | 2 | 3 | 4,
      order: s.sort_order,
    })),
    steps: (editorData.steps || []).map(s => ({
      id: s.id,
      name: s.name,
      stageId: s.stage_id || '',
      position: { x: s.position_x, y: s.position_y },
      inputArtifacts: inputArtifactsByStep.get(s.id) || [],
      outputArtifacts: outputArtifactsByStep.get(s.id) || [],
      agentId: '',
      isValid: s.is_valid,
    })),
    edges: (editorData.edges || []).map(e => ({
      id: e.id,
      sourceStepId: e.source_step_id,
      targetStepId: e.target_step_id,
    })),
  } : null;

  return {
    workflow: workflowData,
    isLoadingArtifacts: isLoadingEditor || isLoadingArtifacts,
    refetch: () => {},
  };
}
