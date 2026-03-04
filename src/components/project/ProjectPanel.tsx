import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { motion } from 'framer-motion';
import { 
  Save, X, Settings, Loader2, Plus, ChevronLeft, ChevronRight, 
  Workflow as WorkflowIcon, Play, FileBox, UserPlus, Globe, Lock, Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { CreateWorkflowAssistant } from '@/components/workflow/CreateWorkflowAssistant';
import { ProjectMembersManager } from './ProjectMembersManager';
import { ProjectChatHistory } from './ProjectChatHistory';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface ProjectPanelProps {
  projectId: string | null;
  domainId: string | null;
  onSelectWorkflow: (workflowId: string) => void;
  onClose: () => void;
  onBackToDomain?: () => void;
}

interface WorkflowData {
  id: string;
  name: string;
  stepsCount: number;
  stagesCount: number;
}

interface ProjectData {
  id: string;
  name: string;
  domainId: string;
  domainName: string;
  domainAccountId: string;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
  workflows: WorkflowData[];
}

export function ProjectPanel({ projectId, domainId, onSelectWorkflow, onClose, onBackToDomain }: ProjectPanelProps) {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [showWorkflowAssistant, setShowWorkflowAssistant] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [workflowToDelete, setWorkflowToDelete] = useState<string | null>(null);
  const [showDeleteProject, setShowDeleteProject] = useState(false);

  // Fetch project details
  const { data: project, isLoading } = useQuery({
    queryKey: ['project-detail', projectId],
    queryFn: async () => {
      if (!projectId) return null;
      
      // Fetch project with domain
      const { data: projectData, error: projectError } = await supabase
        .from('projects')
        .select(`
          id,
          name,
          domain_id,
          is_published,
          created_at,
          updated_at,
          domains(name, account_id)
        `)
        .eq('id', projectId)
        .single();
      
      if (projectError) throw projectError;

      // Fetch workflows with counts
      const { data: workflowsData, error: workflowsError } = await supabase
        .from('workflows')
        .select(`
          id,
          name,
          steps(id),
          stages(id)
        `)
        .eq('project_id', projectId)
        .order('name');

      if (workflowsError) throw workflowsError;

      const result: ProjectData = {
        id: projectData.id,
        name: projectData.name,
        domainId: projectData.domain_id,
        domainName: (projectData.domains as any)?.name || 'Неизвестная область',
        domainAccountId: (projectData.domains as any)?.account_id || '',
        isPublished: (projectData as any).is_published || false,
        createdAt: new Date(projectData.created_at),
        updatedAt: new Date(projectData.updated_at),
        workflows: (workflowsData || []).map(w => ({
          id: w.id,
          name: w.name,
          stepsCount: Array.isArray(w.steps) ? w.steps.length : 0,
          stagesCount: Array.isArray(w.stages) ? w.stages.length : 0,
        })),
      };

      return result;
    },
    enabled: !!projectId,
  });

  // Reset form when project changes
  useEffect(() => {
    if (project) {
      setEditedName(project.name);
      setIsEditing(false);
    }
  }, [project]);

  // Save project mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!projectId) throw new Error('No project selected');
      
      const { error } = await supabase
        .from('projects')
        .update({ name: editedName.trim() })
        .eq('id', projectId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-detail', projectId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
      queryClient.invalidateQueries({ queryKey: ['domain-detail', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-data-rpc'] });
      toast.success('Проект сохранён');
      setIsEditing(false);
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Publish/unpublish mutation
  const publishMutation = useMutation({
    mutationFn: async (newValue: boolean) => {
      if (!projectId) throw new Error('No project selected');
      const { error } = await supabase
        .from('projects')
        .update({ is_published: newValue } as any)
        .eq('id', projectId);
      if (error) throw error;
    },
    onSuccess: (_, newValue) => {
      queryClient.invalidateQueries({ queryKey: ['project-detail', projectId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
      toast.success(newValue ? 'Проект опубликован' : 'Проект снят с публикации');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Check if account is a partner (for publish button)
  const { data: accountData } = useQuery({
    queryKey: ['project-account-partner', project?.domainAccountId],
    queryFn: async () => {
      if (!project?.domainAccountId) return null;
      const { data } = await supabase
        .from('accounts')
        .select('is_partner, partner_status')
        .eq('id', project.domainAccountId)
        .single();
      return data;
    },
    enabled: !!project?.domainAccountId,
  });

  // Check if current user is an account admin
  const { data: accountMemberRole } = useQuery({
    queryKey: ['project-account-member-role', project?.domainAccountId],
    queryFn: async () => {
      if (!project?.domainAccountId) return null;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase
        .from('account_members')
        .select('role')
        .eq('account_id', project.domainAccountId)
        .eq('user_id', user.id)
        .maybeSingle();
      return data?.role ?? null;
    },
    enabled: !!project?.domainAccountId,
  });

  // Check if current user is an editor in this project
  const { data: projectMemberRole } = useQuery({
    queryKey: ['project-member-role', projectId],
    queryFn: async () => {
      if (!projectId) return null;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase
        .from('project_members')
        .select('role')
        .eq('project_id', projectId)
        .eq('user_id', user.id)
        .maybeSingle();
      return data?.role ?? null;
    },
    enabled: !!projectId,
  });

  const isAccountAdmin = accountMemberRole === 'admin';
  const isAccountMember = !!accountMemberRole;
  const canManage = isAdmin || isAccountAdmin;
  const canManageMembers = isAdmin || isAccountMember;
  const canPublish = isAdmin || (accountData?.is_partner && accountData?.partner_status === 'active');

  // Delete workflow mutation
  const deleteWorkflowMutation = useMutation({
    mutationFn: async (workflowId: string) => {
      await deleteWorkflowData(workflowId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-detail', projectId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-data-rpc'] });
      toast.success('Рабочий процесс удалён');
      setWorkflowToDelete(null);
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Helper: delete a single workflow and its related data (used by both mutations)
  const deleteWorkflowData = async (workflowId: string) => {
    const { error: edgesErr } = await supabase.from('edges').delete().eq('workflow_id', workflowId);
    if (edgesErr) throw edgesErr;
    const { data: steps } = await supabase.from('steps').select('id').eq('workflow_id', workflowId);
    if (steps && steps.length > 0) {
      const stepIds = steps.map(s => s.id);
      await supabase.from('step_input_artifacts').delete().in('step_id', stepIds);
      await supabase.from('step_output_artifacts').delete().in('step_id', stepIds);
      await supabase.from('step_domain_ontologies').delete().in('step_id', stepIds);
      await supabase.from('step_tools').delete().in('step_id', stepIds);
      await supabase.from('step_artifact_tools').delete().in('step_id', stepIds);
      await supabase.from('agents').delete().in('step_id', stepIds);
    }
    await supabase.from('steps').delete().eq('workflow_id', workflowId);
    await supabase.from('stages').delete().eq('workflow_id', workflowId);
    const { error } = await supabase.from('workflows').delete().eq('id', workflowId);
    if (error) throw error;
  };

  // Delete project mutation
  const deleteProjectMutation = useMutation({
    mutationFn: async () => {
      if (!projectId) throw new Error('No project');
      // Delete all workflows first
      const { data: wfs } = await supabase.from('workflows').select('id').eq('project_id', projectId);
      if (wfs) {
        for (const wf of wfs) {
          await deleteWorkflowData(wf.id);
        }
      }
      // Delete project members & pending invites
      await supabase.from('project_members').delete().eq('project_id', projectId);
      await supabase.from('pending_invites').delete().eq('project_id', projectId);
      // Delete chat sessions and messages for this project's steps
      const { data: projectSteps } = await supabase
        .from('steps')
        .select('id')
        .in('workflow_id', (wfs || []).map(w => w.id));
      if (projectSteps && projectSteps.length > 0) {
        const stepIds = projectSteps.map(s => s.id);
        const { data: sessions } = await supabase.from('chat_sessions').select('id').in('step_id', stepIds);
        if (sessions && sessions.length > 0) {
          const sessionIds = sessions.map(s => s.id);
          await supabase.from('chat_messages').delete().in('session_id', sessionIds);
          await supabase.from('ai_request_logs').delete().in('session_id', sessionIds);
          await supabase.from('chat_sessions').delete().in('id', sessionIds);
        }
      }
      const { error } = await supabase.from('projects').delete().eq('id', projectId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-data-rpc'] });
      toast.success('Проект удалён');
      setShowDeleteProject(false);
      onClose();
    },
    onError: (error) => {
      toast.error('Ошибка удаления: ' + (error as Error).message);
    },
  });

  const handleWorkflowCreated = () => {
    queryClient.invalidateQueries({ queryKey: ['project-detail', projectId] });
    queryClient.invalidateQueries({ queryKey: ['workspace-workflows'] });
  };

  const handleSave = () => {
    if (!editedName.trim()) {
      toast.error('Название не может быть пустым');
      return;
    }
    saveMutation.mutate();
  };

  const handleCancel = () => {
    if (project) {
      setEditedName(project.name);
    }
    setIsEditing(false);
  };

  if (!projectId) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-12 h-12 rounded-xl bg-secondary/50 flex items-center justify-center mb-3 mx-auto">
            <FileBox className="w-6 h-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-medium text-foreground mb-1">Выберите проект</h3>
          <p className="text-sm text-muted-foreground">
            Кликните на проект в дереве слева для просмотра
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="h-full bg-card flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center text-muted-foreground">
          Проект не найден
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="h-full bg-card flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div className="flex items-center gap-3 min-w-0">
          {/* Back button */}
          {domainId && onBackToDomain && (
            <Button variant="ghost" size="icon" onClick={onBackToDomain} title="Назад к области знаний">
              <ChevronLeft className="w-4 h-4" />
            </Button>
          )}
          
          <div className="w-10 h-10 rounded-lg bg-secondary flex items-center justify-center shrink-0">
            <FileBox className="w-5 h-5 text-muted-foreground" />
          </div>
          
          <div className="min-w-0">
            {/* Breadcrumbs */}
            <div className="flex items-center gap-1 text-xs text-muted-foreground mb-0.5">
              <span>{project.domainName}</span>
              <ChevronRight className="w-3 h-3" />
              <span className="text-foreground">Проект</span>
            </div>
            
            {isEditing ? (
              <Input
                value={editedName}
                onChange={(e) => setEditedName(e.target.value)}
                className="h-8 text-lg font-semibold"
                placeholder="Название проекта"
                autoFocus
              />
            ) : (
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-foreground truncate">{project.name}</h2>
                <Badge variant={project.isPublished ? 'default' : 'secondary'} className="shrink-0 text-[10px]">
                  {project.isPublished ? (
                    <><Globe className="w-3 h-3 mr-1" />Опубликован</>
                  ) : (
                    <><Lock className="w-3 h-3 mr-1" />Черновик</>
                  )}
                </Badge>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isEditing && canPublish && (
            <Button
              variant={project.isPublished ? 'outline' : 'default'}
              size="sm"
              onClick={() => publishMutation.mutate(!project.isPublished)}
              disabled={publishMutation.isPending}
            >
              {publishMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-1 animate-spin" />
              ) : project.isPublished ? (
                <Lock className="w-4 h-4 mr-1" />
              ) : (
                <Globe className="w-4 h-4 mr-1" />
              )}
              {project.isPublished ? 'Снять' : 'Опубликовать'}
            </Button>
          )}
          {isEditing ? (
            <>
              <Button variant="ghost" size="sm" onClick={handleCancel}>
                <X className="w-4 h-4 mr-1" />
                Отмена
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 mr-1" />
                )}
                Сохранить
              </Button>
            </>
          ) : (
            canManage && (
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setIsEditing(true)} title="Настройка">
                  <Settings className="w-4 h-4" />
                </Button>
                <AlertDialog open={showDeleteProject} onOpenChange={setShowDeleteProject}>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" title="Удалить проект">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Удалить проект «{project.name}»?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Будут удалены все рабочие процессы, шаги и связанные данные. Это действие необратимо.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Отмена</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={(e) => { e.preventDefault(); deleteProjectMutation.mutate(); }}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        disabled={deleteProjectMutation.isPending}
                      >
                        {deleteProjectMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                        Удалить
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-6 space-y-6">
        {/* Workflows Section */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <WorkflowIcon className="w-4 h-4" />
                  Рабочие процессы
                </CardTitle>
                <CardDescription>
                  Процессы определяют этапы работы с документами
                </CardDescription>
              </div>
              {canManage && (
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setShowWorkflowAssistant(true)}>
                  <Plus className="w-4 h-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {project.workflows.length === 0 ? (
              <div className="text-center py-6">
                <p className="text-sm text-muted-foreground mb-3">
                  Нет рабочих процессов в этом проекте
                </p>
                {canManage && (
                  <Button variant="outline" size="sm" onClick={() => setShowWorkflowAssistant(true)}>
                    <Plus className="w-4 h-4 mr-1" />
                    Создать первый процесс
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {project.workflows.map((workflow) => (
                  <div
                    key={workflow.id}
                    className="flex items-center justify-between p-4 rounded-lg border border-border hover:bg-accent/10 hover:border-primary/30 transition-colors"
                  >
                    <button
                      onClick={() => onSelectWorkflow(workflow.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <WorkflowIcon className="w-5 h-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-foreground truncate">{workflow.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {workflow.stagesCount} этапов • {workflow.stepsCount} шагов
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {canManage && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={(e) => { e.stopPropagation(); setWorkflowToDelete(workflow.id); }}
                          title="Удалить процесс"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chat History — visible to super admins, account admins, and project editors */}
        {(isAdmin || isAccountAdmin || projectMemberRole === 'editor') && (
          <ProjectChatHistory projectId={projectId} workflowIds={project.workflows.map(w => w.id)} />
        )}

        {/* Project Members */}
        <ProjectMembersManager projectId={projectId} canEdit={canManageMembers} autoOpenAdd={showAddMember} onAutoOpenAddHandled={() => setShowAddMember(false)} />
      </div>

      {/* Workflow Creation Assistant */}
      <CreateWorkflowAssistant
        open={showWorkflowAssistant}
        onOpenChange={setShowWorkflowAssistant}
        projectId={projectId}
        projectName={project.name}
        domainId={project.domainId}
        domainName={project.domainName}
        onWorkflowCreated={handleWorkflowCreated}
      />

      {/* Workflow Delete Confirmation */}
      <AlertDialog open={!!workflowToDelete} onOpenChange={(open) => { if (!open) setWorkflowToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить рабочий процесс?</AlertDialogTitle>
            <AlertDialogDescription>
              Будут удалены все этапы, шаги, связи и настройки агентов. Это действие необратимо.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); workflowToDelete && deleteWorkflowMutation.mutate(workflowToDelete); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteWorkflowMutation.isPending}
            >
              {deleteWorkflowMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}
