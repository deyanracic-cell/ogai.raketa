import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { motion } from 'framer-motion';
import { Save, X, Settings, Loader2, FileText, FolderOpen, Trash2, AlertTriangle, Network, Wrench, Folder, Globe, Lock, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ImportOntologyDialog } from '@/components/ontology/ImportOntologyDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface DomainPanelProps {
  domainId: string | null;
  onSelectArtifact: (artifactId: string, fromDomainId?: string) => void;
  onSelectWorkflow: (workflowId: string) => void;
  onSelectProject: (projectId: string, fromDomainId?: string) => void;
  onSelectArtifactsList?: (domainId: string) => void;
  onSelectOntology?: (ontologyId: string, fromDomainId?: string) => void;
  onSelectOntologiesList?: (domainId: string) => void;
  onSelectToolsList?: (domainId: string) => void;
  onClose: () => void;
}

interface DomainData {
  id: string;
  name: string;
  description: string | null;
  status: 'draft' | 'published';
  accountId: string;
  createdAt: Date;
  updatedAt: Date;
  artifacts: Array<{
    id: string;
    name: string;
    description: string | null;
  }>;
  ontologies: Array<{
    id: string;
    name: string;
    conceptCloudCount: number;
  }>;
  tools: Array<{
    id: string;
    name: string;
    isEnabled: boolean;
  }>;
}

export function DomainPanel({ domainId, onSelectArtifact, onSelectWorkflow, onSelectProject, onSelectArtifactsList, onSelectOntology, onSelectOntologiesList, onSelectToolsList, onClose }: DomainPanelProps) {
  const { isAdmin, user } = useAuth();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [editedDescription, setEditedDescription] = useState('');
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);

  // File upload state
  const docFileInputRef = useRef<HTMLInputElement>(null);
  const ontologyFileInputRef = useRef<HTMLInputElement>(null);
  const [isImportingDocs, setIsImportingDocs] = useState(false);
  const [docImportProgress, setDocImportProgress] = useState(0);
  const [docImportTotal, setDocImportTotal] = useState(0);
  const [ontologyImportFiles, setOntologyImportFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [showOntologyImportDialog, setShowOntologyImportDialog] = useState(false);
  const [currentOntologyImportIndex, setCurrentOntologyImportIndex] = useState(0);

  // Fetch domain details
  const { data: domain, isLoading } = useQuery({
    queryKey: ['domain-detail', domainId],
    queryFn: async () => {
      if (!domainId) return null;
      
      // Fetch domain
      const { data: domainData, error: domainError } = await supabase
        .from('domains')
        .select('*')
        .eq('id', domainId)
        .single();
      
      if (domainError) throw domainError;

      // Fetch artifacts
      const { data: artifactsData, error: artifactsError } = await supabase
        .from('artifacts')
        .select('id, name, description')
        .eq('domain_id', domainId)
        .order('name');

      if (artifactsError) throw artifactsError;

      // Fetch domain ontologies (glossaries)
      const { data: ontologiesData, error: ontologiesError } = await supabase
        .from('ontologies')
        .select('id, name, concept_cloud')
        .eq('domain_id', domainId)
        .eq('ontology_type', 'domain')
        .order('name');

      if (ontologiesError) throw ontologiesError;

      // Fetch domain tools
      const { data: toolsData, error: toolsError } = await supabase
        .from('domain_tools')
        .select('id, name, is_enabled')
        .eq('domain_id', domainId)
        .order('name');

      if (toolsError) throw toolsError;

      const result: DomainData = {
        id: domainData.id,
        name: domainData.name,
        description: (domainData as any).description || null,
        status: domainData.status as 'draft' | 'published',
        accountId: domainData.account_id,
        createdAt: new Date(domainData.created_at),
        updatedAt: new Date(domainData.updated_at),
        artifacts: (artifactsData || []).map(a => ({
          id: a.id,
          name: a.name,
          description: a.description,
        })),
        ontologies: (ontologiesData || []).map(o => ({
          id: o.id,
          name: o.name,
          conceptCloudCount: Array.isArray(o.concept_cloud) ? o.concept_cloud.length : 0,
        })),
        tools: (toolsData || []).map(t => ({
          id: t.id,
          name: t.name,
          isEnabled: t.is_enabled,
        })),
      };

      return result;
    },
    enabled: !!domainId,
  });

  // Reset form when domain changes
  useEffect(() => {
    if (domain) {
      setEditedName(domain.name);
      setEditedDescription(domain.description || '');
      setIsEditing(false);
    }
  }, [domain]);

  // Save domain mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!domainId) throw new Error('No domain selected');
      
      const { error } = await supabase
        .from('domains')
        .update({ 
          name: editedName.trim(),
          description: editedDescription.trim() || null,
        } as any)
        .eq('id', domainId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-detail', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-domains'] });
      toast.success('Домен сохранён');
      setIsEditing(false);
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Delete domain mutation
  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!domainId) throw new Error('No domain selected');
      
      // Delete all related data in correct order (due to foreign keys)
      // 1. Delete workflow-related data (agents, chat sessions, edges, steps, stages)
      const { data: projects } = await supabase
        .from('projects')
        .select('id')
        .eq('domain_id', domainId);
      
      if (projects && projects.length > 0) {
        const projectIds = projects.map(p => p.id);
        
        // Get workflows
        const { data: workflows } = await supabase
          .from('workflows')
          .select('id')
          .in('project_id', projectIds);
        
        if (workflows && workflows.length > 0) {
          const workflowIds = workflows.map(w => w.id);
          
          // Get steps
          const { data: steps } = await supabase
            .from('steps')
            .select('id')
            .in('workflow_id', workflowIds);
          
          if (steps && steps.length > 0) {
            const stepIds = steps.map(s => s.id);
            
            // Delete step-related data
            await supabase.from('agents').delete().in('step_id', stepIds);
            await supabase.from('step_input_artifacts').delete().in('step_id', stepIds);
            await supabase.from('step_output_artifacts').delete().in('step_id', stepIds);
            await supabase.from('step_domain_ontologies').delete().in('step_id', stepIds);
            await supabase.from('chat_sessions').delete().in('step_id', stepIds);
          }
          
          // Delete steps
          await supabase.from('steps').delete().in('workflow_id', workflowIds);
          // Delete edges
          await supabase.from('edges').delete().in('workflow_id', workflowIds);
          // Delete stages
          await supabase.from('stages').delete().in('workflow_id', workflowIds);
        }
        
        // Delete workflows
        await supabase.from('workflows').delete().in('project_id', projectIds);
        // Delete project tools
        await supabase.from('project_tools').delete().in('project_id', projectIds);
      }
      
      // Delete projects
      await supabase.from('projects').delete().eq('domain_id', domainId);
      
      // 2. Delete artifacts and related data
      const { data: artifacts } = await supabase
        .from('artifacts')
        .select('id')
        .eq('domain_id', domainId);
      
      if (artifacts && artifacts.length > 0) {
        const artifactIds = artifacts.map(a => a.id);
        await supabase.from('artifact_ontologies').delete().in('artifact_id', artifactIds);
        await supabase.from('artifact_test_data').delete().in('artifact_id', artifactIds);
      }
      
      await supabase.from('artifacts').delete().eq('domain_id', domainId);
      
      // 3. Delete ontologies
      await supabase.from('ontologies').delete().eq('domain_id', domainId);
      
      // 4. Delete domain tools
      await supabase.from('domain_tools').delete().eq('domain_id', domainId);
      
      // 5. Finally delete the domain
      const { error } = await supabase
        .from('domains')
        .delete()
        .eq('id', domainId);

      if (error) throw error;
    },
    onSuccess: () => {
      // Invalidate all workspace queries to refresh sidebar
      queryClient.invalidateQueries({ queryKey: ['workspace-domain-tools'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-domains'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-workflows'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      toast.success('Область знаний удалена');
      setShowDeleteDialog(false);
      setDeleteConfirmName('');
      setDeleteStep(1);
      onClose();
    },
    onError: (error) => {
      toast.error('Ошибка удаления: ' + (error as Error).message);
    },
  });

  // Publish/unpublish mutation
  const publishMutation = useMutation({
    mutationFn: async (newStatus: 'draft' | 'published') => {
      if (!domainId) throw new Error('No domain selected');
      const { error } = await supabase
        .from('domains')
        .update({ status: newStatus })
        .eq('id', domainId);
      if (error) throw error;
    },
    onSuccess: (_, newStatus) => {
      queryClient.invalidateQueries({ queryKey: ['domain-detail', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-domains'] });
      toast.success(newStatus === 'published' ? 'Область знаний опубликована' : 'Область знаний снята с публикации');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Check if account is a partner (for publish button)
  const { data: accountData } = useQuery({
    queryKey: ['domain-account-partner', domain?.accountId],
    queryFn: async () => {
      if (!domain?.accountId) return null;
      const { data } = await supabase
        .from('accounts')
        .select('is_partner, partner_status')
        .eq('id', domain.accountId)
        .single();
      return data;
    },
    enabled: !!domain?.accountId,
  });

  // Check if current user is an account admin
  const { data: accountMemberRole } = useQuery({
    queryKey: ['domain-account-member-role', domain?.accountId, user?.id],
    queryFn: async () => {
      if (!domain?.accountId || !user?.id) return null;
      const { data } = await supabase
        .from('account_members')
        .select('role')
        .eq('account_id', domain.accountId)
        .eq('user_id', user.id)
        .maybeSingle();
      return data?.role ?? null;
    },
    enabled: !!domain?.accountId && !!user?.id,
  });

  const isAccountAdmin = accountMemberRole === 'admin';
  const canManage = isAdmin || isAccountAdmin;
  const canPublish = isAdmin || (accountData?.is_partner && accountData?.partner_status === 'active');

  const handleSave = () => {
    if (!editedName.trim()) {
      toast.error('Название не может быть пустым');
      return;
    }
    saveMutation.mutate();
  };

  // Document file upload handler
  const handleDocFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const allowedExtensions = ['.doc', '.docx', '.pdf', '.txt', '.md'];
    const validFiles: Array<{ name: string; content: string }> = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = '.' + file.name.split('.').pop()?.toLowerCase();

      if (!allowedExtensions.includes(ext)) {
        toast.error(`Неподдерживаемый формат: ${file.name}`);
        continue;
      }

      if (['.txt', '.md'].includes(ext)) {
        const content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsText(file);
        });
        validFiles.push({ name: file.name.replace(/\.[^/.]+$/, ''), content });
      } else {
        validFiles.push({
          name: file.name.replace(/\.[^/.]+$/, ''),
          content: `<!-- Шаблон импортирован из файла: ${file.name} -->\n\n_Содержимое файла нужно добавить вручную или подключить парсер документов._`,
        });
      }
    }

    if (validFiles.length > 0) {
      setIsImportingDocs(true);
      setDocImportTotal(validFiles.length);
      setDocImportProgress(0);

      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        setDocImportProgress(i + 1);
        try {
          const { data: inserted, error } = await supabase.from('artifacts').insert({
            name: file.name,
            description: file.content,
            domain_id: domainId!,
          }).select('id').single();
          if (error) throw error;

          if (file.content?.trim() && inserted?.id) {
            supabase.functions.invoke('generate-ontology', {
              body: { ontologyType: 'artifact', artifactId: inserted.id },
            }).catch(err => console.error('Auto ontology generation failed:', err));
          }
        } catch (err) {
          toast.error(`Ошибка импорта «${file.name}»: ${(err as Error).message}`);
        }
      }

      setIsImportingDocs(false);
      queryClient.invalidateQueries({ queryKey: ['domain-detail', domainId] });
      queryClient.invalidateQueries({ queryKey: ['domain-artifacts', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
      toast.success(`Импортировано шаблонов: ${validFiles.length}`);
    }

    if (docFileInputRef.current) docFileInputRef.current.value = '';
  };

  // Ontology file upload handler
  const handleOntologyFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const validFiles: Array<{ name: string; content: string }> = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const content = await file.text();
      if (!content.includes('@prefix') && !content.includes('owl:Ontology') && !content.includes('rdf:RDF')) {
        toast.error(`Файл "${file.name}" не содержит валидный TTL/OWL/RDF контент`);
        continue;
      }
      validFiles.push({ name: file.name, content });
    }

    if (validFiles.length > 0) {
      setOntologyImportFiles(validFiles);
      setCurrentOntologyImportIndex(0);
      setShowOntologyImportDialog(true);
    }

    if (ontologyFileInputRef.current) ontologyFileInputRef.current.value = '';
  };

  const handleCancel = () => {
    if (domain) {
      setEditedName(domain.name);
      setEditedDescription(domain.description || '');
    }
    setIsEditing(false);
  };

  if (!domainId) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-12 h-12 rounded-xl bg-secondary/50 flex items-center justify-center mb-3 mx-auto">
            <Folder className="w-6 h-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-medium text-foreground mb-1">Выберите домен</h3>
          <p className="text-sm text-muted-foreground">
            Кликните на домен в дереве слева для просмотра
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

  if (!domain) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center text-muted-foreground">
          Домен не найден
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
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center shrink-0">
            <FolderOpen className="w-5 h-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            {isEditing ? (
              <Input
                value={editedName}
                onChange={(e) => setEditedName(e.target.value)}
                className="h-8 text-lg font-semibold"
                placeholder="Название домена"
                autoFocus
              />
            ) : (
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-foreground truncate">{domain.name}</h2>
                <Badge variant={domain.status === 'published' ? 'default' : 'secondary'} className="shrink-0 text-[10px]">
                  {domain.status === 'published' ? (
                    <><Globe className="w-3 h-3 mr-1" />Опубликовано</>
                  ) : (
                    <><Lock className="w-3 h-3 mr-1" />Черновик</>
                  )}
                </Badge>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Обновлён: {domain.updatedAt.toLocaleDateString('ru-RU')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isEditing && canPublish && (
            <Button
              variant={domain.status === 'published' ? 'outline' : 'default'}
              size="sm"
              onClick={() => publishMutation.mutate(domain.status === 'published' ? 'draft' : 'published')}
              disabled={publishMutation.isPending}
            >
              {publishMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-1 animate-spin" />
              ) : domain.status === 'published' ? (
                <Lock className="w-4 h-4 mr-1" />
              ) : (
                <Globe className="w-4 h-4 mr-1" />
              )}
              {domain.status === 'published' ? 'Снять' : 'Опубликовать'}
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
              <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                <Settings className="w-4 h-4 mr-1" />
                Настройка
              </Button>
            )
          )}
        </div>
      </div>

      {/* Description section */}
      {(isEditing || domain.description) && (
        <div className="px-6 py-3 border-b border-border bg-muted/30">
          {isEditing ? (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Описание</Label>
              <Textarea
                value={editedDescription}
                onChange={(e) => setEditedDescription(e.target.value)}
                placeholder="Опишите назначение и область применения..."
                className="min-h-[60px] resize-none text-sm"
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{domain.description}</p>
          )}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-auto p-6 space-y-6">
        {/* Domain Stats */}
        <div className="grid grid-cols-3 gap-4">
          <Card className="cursor-pointer hover:border-primary/30 transition-colors" onClick={() => onSelectArtifact && onSelectArtifactsList?.(domainId!)}>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">{domain.artifacts.length}</p>
                  <p className="text-xs text-muted-foreground">Шаблонов</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="cursor-pointer hover:border-primary/30 transition-colors" onClick={() => onSelectOntologiesList?.(domainId!)}>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
                  <Network className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">{domain.ontologies.length}</p>
                  <p className="text-xs text-muted-foreground">Лупп экспертов</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="cursor-pointer hover:border-primary/30 transition-colors" onClick={() => onSelectToolsList?.(domainId!)}>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                  <Wrench className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">{domain.tools.length}</p>
                  <p className="text-xs text-muted-foreground">Инструментов</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Documents Section */}
        <Card>
          <CardHeader className="pb-3">
            <button 
              onClick={() => onSelectArtifactsList?.(domainId!)}
              className="flex items-center gap-2 text-base font-semibold hover:text-primary transition-colors text-left"
            >
              <FileText className="w-4 h-4" />
              Шаблоны
              <span className="text-xs font-normal text-muted-foreground ml-1">→</span>
            </button>
          </CardHeader>
          <CardContent>
            {domain.artifacts.length === 0 ? (
              <div className="flex flex-col items-center py-6 gap-3">
                <FileText className="w-8 h-8 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">Нет шаблонов</p>
                {canManage && (
                  <>
                    {isImportingDocs ? (
                      <div className="w-full max-w-xs space-y-2">
                        <Progress value={(docImportProgress / docImportTotal) * 100} className="h-2" />
                        <p className="text-xs text-muted-foreground text-center">
                          Импорт {docImportProgress} из {docImportTotal}...
                        </p>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => docFileInputRef.current?.click()}
                      >
                        <Upload className="w-4 h-4 mr-2" />
                        Загрузить файлы (.doc, .docx, .pdf, .md, .txt)
                      </Button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {domain.artifacts.map((artifact) => (
                  <button
                    key={artifact.id}
                    onClick={() => onSelectArtifact(artifact.id, domainId || undefined)}
                    className="w-full flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent/10 hover:border-accent/30 transition-colors text-left"
                  >
                    <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-foreground truncate">{artifact.name}</p>
                      {artifact.description && (
                        <p className="text-xs text-muted-foreground truncate">{artifact.description}</p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Glossaries Section */}
        <Card>
          <CardHeader className="pb-3">
            <button 
              onClick={() => onSelectOntologiesList?.(domainId!)}
              className="flex items-center gap-2 text-base font-semibold hover:text-primary transition-colors text-left"
            >
              <Network className="w-4 h-4" />
              Лупы экспертов
              <span className="text-xs font-normal text-muted-foreground ml-1">→</span>
            </button>
          </CardHeader>
          <CardContent>
            {domain.ontologies.length === 0 ? (
              <div className="flex flex-col items-center py-6 gap-3">
                <Network className="w-8 h-8 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">Нет лупп экспертов</p>
                {canManage && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => ontologyFileInputRef.current?.click()}
                  >
                    <Upload className="w-4 h-4 mr-2" />
                    Загрузить файлы (.ttl, .owl, .xml)
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {domain.ontologies.map((ontology) => (
                  <button
                    key={ontology.id}
                    onClick={() => onSelectOntology?.(ontology.id, domainId || undefined)}
                    className="w-full flex items-center justify-between p-3 rounded-lg border border-border hover:bg-accent/10 hover:border-purple-300 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <Network className="w-4 h-4 text-muted-foreground" />
                      <span className="font-medium text-foreground">{ontology.name}</span>
                    </div>
                    <Badge variant="secondary">
                      {ontology.conceptCloudCount} понятий
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Tools Section */}
        <Card>
          <CardHeader className="pb-3">
            <button 
              onClick={() => onSelectToolsList?.(domainId!)}
              className="flex items-center gap-2 text-base font-semibold hover:text-primary transition-colors text-left"
            >
              <Wrench className="w-4 h-4" />
              Инструменты
              <span className="text-xs font-normal text-muted-foreground ml-1">→</span>
            </button>
          </CardHeader>
          <CardContent>
            {domain.tools.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                Нет инструментов
              </p>
            ) : (
              <div className="space-y-2">
                {domain.tools.map((tool) => (
                  <div
                    key={tool.id}
                    className="flex items-center justify-between p-3 rounded-lg border border-border"
                  >
                    <div className="flex items-center gap-3">
                      <Wrench className="w-4 h-4 text-muted-foreground" />
                      <span className="font-medium text-foreground">{tool.name}</span>
                    </div>
                    <span 
                      className={`w-2.5 h-2.5 rounded-full ${tool.isEnabled ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`}
                      title={tool.isEnabled ? 'Включён' : 'Выключен'}
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Delete Domain Button - bottom of content */}
        {canManage && (
          <div className="pt-6 border-t border-border mt-6">
            <div className="flex justify-end">
              <Button 
                variant="ghost" 
                size="sm" 
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => {
                  setShowDeleteDialog(true);
                  setDeleteStep(1);
                  setDeleteConfirmName('');
                }}
              >
                <Trash2 className="w-4 h-4 mr-1" />
                Удалить область знаний
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Domain Dialog with double confirmation */}
      <Dialog open={showDeleteDialog} onOpenChange={(open) => {
        setShowDeleteDialog(open);
        if (!open) {
          setDeleteStep(1);
          setDeleteConfirmName('');
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" />
              Удаление области знаний
            </DialogTitle>
            <DialogDescription>
              {deleteStep === 1 ? (
                'Это действие нельзя отменить. Будут удалены все связанные данные.'
              ) : (
                'Для подтверждения введите название области знаний.'
              )}
            </DialogDescription>
          </DialogHeader>

          {deleteStep === 1 ? (
            <div className="py-4 space-y-4">
              <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
                <p className="text-sm font-medium text-destructive mb-2">
                  Будут безвозвратно удалены:
                </p>
                <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                  <li><strong>{domain.artifacts.length}</strong> шаблонов</li>
                  <li><strong>{domain.ontologies.length}</strong> лупп экспертов</li>
                  <li><strong>{domain.tools.length}</strong> инструментов</li>
                  <li>Все связанные проекты и процессы</li>
                  <li>Все тестовые данные</li>
                </ul>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>
                  Отмена
                </Button>
                <Button 
                  variant="destructive"
                  onClick={() => setDeleteStep(2)}
                >
                  Продолжить
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="py-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="confirm-name">
                  Введите <strong className="text-foreground">"{domain.name}"</strong> для подтверждения:
                </Label>
                <Input
                  id="confirm-name"
                  value={deleteConfirmName}
                  onChange={(e) => setDeleteConfirmName(e.target.value)}
                  placeholder="Введите название..."
                  className="mt-2"
                  autoComplete="off"
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleteStep(1)}>
                  Назад
                </Button>
                <Button 
                  variant="destructive"
                  onClick={() => deleteMutation.mutate()}
                  disabled={deleteConfirmName !== domain.name || deleteMutation.isPending}
                >
                  {deleteMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4 mr-1" />
                  )}
                  Удалить навсегда
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Hidden file inputs */}
      <input
        ref={docFileInputRef}
        type="file"
        accept=".doc,.docx,.pdf,.txt,.md"
        multiple
        className="hidden"
        onChange={handleDocFileSelect}
      />
      <input
        ref={ontologyFileInputRef}
        type="file"
        accept=".ttl,.turtle,.owl,.rdf,.xml"
        multiple
        className="hidden"
        onChange={handleOntologyFileSelect}
      />

      {/* Ontology Import Dialog */}
      {ontologyImportFiles.length > 0 && (
        <ImportOntologyDialog
          open={showOntologyImportDialog}
          onOpenChange={(open) => {
            if (!open) {
              if (currentOntologyImportIndex < ontologyImportFiles.length - 1) {
                setCurrentOntologyImportIndex(currentOntologyImportIndex + 1);
              } else {
                setShowOntologyImportDialog(false);
                setOntologyImportFiles([]);
                setCurrentOntologyImportIndex(0);
              }
            }
          }}
          domainId={domainId!}
          domainName={domain.name}
          fileContent={ontologyImportFiles[currentOntologyImportIndex]?.content || ''}
          fileName={ontologyImportFiles[currentOntologyImportIndex]?.name || ''}
          totalFiles={ontologyImportFiles.length}
          currentFileIndex={currentOntologyImportIndex}
          onImported={() => {
            queryClient.invalidateQueries({ queryKey: ['domain-detail', domainId] });
            queryClient.invalidateQueries({ queryKey: ['domain-ontologies', domainId] });
            queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
            if (currentOntologyImportIndex < ontologyImportFiles.length - 1) {
              setCurrentOntologyImportIndex(currentOntologyImportIndex + 1);
            } else {
              setShowOntologyImportDialog(false);
              setOntologyImportFiles([]);
              setCurrentOntologyImportIndex(0);
            }
          }}
        />
      )}
    </motion.div>
  );
}
