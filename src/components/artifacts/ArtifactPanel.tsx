import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { motion } from 'framer-motion';
import { FileText, Save, X, Pencil, Network, Loader2, FileUp, Download, RefreshCw, Settings, ChevronLeft, ChevronRight, ScrollText, Copy, FlaskConical, Code, Upload, AlertTriangle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import MDEditor from '@uiw/react-md-editor';
import { OntologyGraph } from './OntologyGraph';
import { PromptEditorDialog } from '@/components/domain/PromptEditorDialog';
import { TestDataEditDialog } from './TestDataEditDialog';
import { TestDataGroupedView } from './TestDataGroupedView';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface ArtifactPanelProps {
  artifactId: string | null;
  domainId?: string | null;
  domainName?: string;
  onClose: () => void;
  onBackToDomain?: () => void;
}

interface OntologyData {
  id: string;
  name: string;
  domain_id: string;
  ontology_type: 'artifact' | 'domain' | 'tool';
  concept_cloud: string[];
  ttl_content: string | null;
  generated_at: string;
  created_at: string;
  updated_at: string;
}

interface TestDataRow {
  id: string;
  ontology_id: string;
  input_data: string;
  query: string;
  result: string;
}

export function ArtifactPanel({ artifactId, domainId, domainName, onClose, onBackToDomain }: ArtifactPanelProps) {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [activeTab, setActiveTab] = useState('template');
  const [editedName, setEditedName] = useState('');
  const [editedDescription, setEditedDescription] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const [testDataPromptOpen, setTestDataPromptOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Single artifact ontology
  const [isGeneratingOntology, setIsGeneratingOntology] = useState(false);
  const [isGeneratingTestData, setIsGeneratingTestData] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [showTtlCode, setShowTtlCode] = useState(false);
  const [generationLogs, setGenerationLogs] = useState<string[]>([]);
  const [isUploadingTtl, setIsUploadingTtl] = useState(false);
  const ttlInputRef = useRef<HTMLInputElement>(null);
  
  // Test data edit dialog
  const [editingTestData, setEditingTestData] = useState<TestDataRow | null>(null);
  const [testDataEditOpen, setTestDataEditOpen] = useState(false);
  
  // Regeneration confirmation dialog
  const [regenerateConfirmOpen, setRegenerateConfirmOpen] = useState(false);
  const [existingTestsCount, setExistingTestsCount] = useState(0);
  const [showDeleteArtifactDialog, setShowDeleteArtifactDialog] = useState(false);

  // Fetch artifact details
  const { data: artifact, isLoading } = useQuery({
    queryKey: ['artifact-detail', artifactId],
    queryFn: async () => {
      if (!artifactId) return null;
      
      const { data: artifactData, error } = await supabase
        .from('artifacts')
        .select('*')
        .eq('id', artifactId)
        .single();
      
      if (error) throw error;
      return artifactData;
    },
    enabled: !!artifactId,
  });

  // Effective domain ID
  const effectiveDomainId = domainId || artifact?.domain_id;

  // Fetch single artifact ontology (type='artifact')
  const { data: artifactOntology, isLoading: isLoadingOntology } = useQuery({
    queryKey: ['artifact-ontology', artifactId],
    queryFn: async () => {
      if (!artifactId) return null;
      
      const { data, error } = await supabase
        .from('ontologies')
        .select('*')
        .eq('artifact_id', artifactId)
        .eq('ontology_type', 'artifact')
        .maybeSingle();
      
      if (error) throw error;
      return data as OntologyData | null;
    },
    enabled: !!artifactId,
  });

  // Fetch test data for artifact ontology
  const { data: testData, isLoading: isLoadingTestData } = useQuery({
    queryKey: ['artifact-test-data', artifactId, artifactOntology?.id],
    queryFn: async () => {
      if (!artifactId || !artifactOntology?.id) return [];
      
      const { data, error } = await supabase
        .from('artifact_test_data')
        .select('*')
        .eq('ontology_id', artifactOntology.id)
        .order('created_at', { ascending: true });
      
      if (error) throw error;
      return data as TestDataRow[];
    },
    enabled: !!artifactId && !!artifactOntology?.id,
  });

  // Fetch domain info
  const { data: domainInfo } = useQuery({
    queryKey: ['artifact-domain', effectiveDomainId],
    queryFn: async () => {
      if (!effectiveDomainId) return null;
      const { data, error } = await supabase
        .from('domains')
        .select('id, name, description')
        .eq('id', effectiveDomainId)
        .single();
      if (error) return null;
      return data;
    },
    enabled: !!effectiveDomainId,
  });

  // Reset form when artifact changes
  useEffect(() => {
    if (artifact) {
      setEditedName(artifact.name);
      setEditedDescription(artifact.description || '');
      setIsEditing(false);
    }
  }, [artifact]);

  // Save artifact mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!artifactId) throw new Error('No artifact selected');
      const descriptionChanged = artifact?.description !== editedDescription;
      const { error } = await supabase
        .from('artifacts')
        .update({
          name: editedName.trim(),
          description: editedDescription,
        })
        .eq('id', artifactId);
      if (error) throw error;
      return { descriptionChanged };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['artifact-detail', artifactId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
      toast.success('Шаблон документа сохранён');
      setIsEditing(false);

      // Auto-regenerate ontology if template changed
      if (result.descriptionChanged && editedDescription.trim()) {
        toast.info('Перегенерация онтологии документа...');
        triggerOntologyRegeneration();
      }
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Delete artifact mutation
  const deleteArtifactMutation = useMutation({
    mutationFn: async () => {
      if (!artifactId) throw new Error('No artifact');
      const { error } = await supabase.from('artifacts').delete().eq('id', artifactId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-artifacts'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
      toast.success('Документ удалён');
      onClose();
    },
    onError: (error) => {
      toast.error('Ошибка удаления: ' + (error as Error).message);
    },
  });

  // Silent ontology regeneration triggered after template save
  const triggerOntologyRegeneration = async () => {
    if (!artifactId || !effectiveDomainId) return;
    setIsGeneratingOntology(true);
    try {
      const response = await supabase.functions.invoke('generate-ontology', {
        body: { ontologyType: 'artifact', artifactId },
      });
      if (response.error) throw new Error(response.error.message);
      if (response.data?.success) {
        queryClient.invalidateQueries({ queryKey: ['artifact-ontology', artifactId] });
        toast.success('Онтология документа перегенерирована');
      } else if (response.data?.error) {
        throw new Error(response.data.error);
      }
    } catch (error) {
      toast.error('Ошибка перегенерации онтологии: ' + (error as Error).message);
    } finally {
      setIsGeneratingOntology(false);
    }
  };

  const handleGenerateOntology = async () => {
    if (!artifact || !artifactId || !effectiveDomainId) return;
    
    // Check if artifact has template
    if (!artifact.description?.trim()) {
      toast.error('Добавьте шаблон документа для генерации глоссария');
      return;
    }
    
    setIsGeneratingOntology(true);
    const logs: string[] = [];
    
    const addLog = (message: string) => {
      const timestamp = new Date().toLocaleTimeString('ru-RU');
      logs.push(`[${timestamp}] ${message}`);
      setGenerationLogs([...logs]);
    };
    
    try {
      addLog('Запуск генерации глоссария документа...');
      
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        addLog('❌ Ошибка: требуется авторизация');
        toast.error('Требуется авторизация');
        return;
      }
      addLog('✓ Авторизация подтверждена');

      addLog('Отправка запроса...');
      const response = await supabase.functions.invoke('generate-ontology', {
        body: {
          ontologyType: 'artifact',
          artifactId: artifactId,
        },
      });

      if (response.error) {
        addLog(`❌ Ошибка: ${response.error.message}`);
        throw new Error(response.error.message);
      }

      if (response.data?.success) {
        addLog(`✓ Онтология сгенерирована`);
        queryClient.invalidateQueries({ queryKey: ['artifact-ontology', artifactId] });
        toast.success('Глоссарий документа сгенерирован');
      } else if (response.data?.error) {
        addLog(`❌ Ошибка: ${response.data.error}`);
        throw new Error(response.data.error);
      }
    } catch (error) {
      console.error('Ontology generation error:', error);
      addLog(`❌ Критическая ошибка: ${(error as Error).message}`);
      toast.error('Ошибка генерации: ' + (error as Error).message);
    } finally {
      addLog('Генерация завершена');
      setIsGeneratingOntology(false);
    }
  };

  // Generate test data with confirmation to delete old
  const handleGenerateTestData = async (deleteOld: boolean = false) => {
    if (!artifact || !artifactId || !artifactOntology) return;
    
    // Check if there are existing test data for this artifact AND ontology
    const { data: existingTests } = await supabase
      .from('artifact_test_data')
      .select('id')
      .eq('artifact_id', artifactId)
      .eq('ontology_id', artifactOntology.id);
    
    const hasExistingTests = existingTests && existingTests.length > 0;
    
    // If there are existing tests and we haven't confirmed deletion yet, show custom dialog
    if (hasExistingTests && !deleteOld) {
      setExistingTestsCount(existingTests.length);
      setRegenerateConfirmOpen(true);
      return;
    }
    
    setIsGeneratingTestData(true);
    
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Требуется авторизация');
        return;
      }

      // Delete old test data if confirmed (only for current artifact + ontology)
      if (deleteOld) {
        const { error: deleteError } = await supabase
          .from('artifact_test_data')
          .delete()
          .eq('artifact_id', artifactId)
          .eq('ontology_id', artifactOntology.id);
        
        if (deleteError) {
          console.error('Failed to delete old test data:', deleteError);
          toast.error('Ошибка удаления старых тестов');
          return;
        }
        toast.info('Старые тесты удалены');
      }

      toast.info('Генерация тестовых данных...');

      const response = await supabase.functions.invoke('generate-test-data', {
        body: {
          artifactId: artifactId,
          ontologyId: artifactOntology.id,
          count: 5,
          qaCount: 5,
        },
      });

      if (response.error) {
        throw new Error(response.error.message);
      }

      if (response.data?.success) {
        queryClient.invalidateQueries({ queryKey: ['artifact-test-data', artifactId] });
        toast.success(`Сгенерировано ${response.data.totalRecords} тестовых примеров`);
      } else if (response.data?.error) {
        throw new Error(response.data.error);
      }
    } catch (error) {
      console.error('Test data generation error:', error);
      toast.error('Ошибка генерации: ' + (error as Error).message);
    } finally {
      setIsGeneratingTestData(false);
    }
  };

  // Handle test data save
  const handleTestDataSave = async (id: string, data: { input_data: string; query: string; result: string }) => {
    const { error } = await supabase
      .from('artifact_test_data')
      .update(data)
      .eq('id', id);
    
    if (error) {
      toast.error('Ошибка сохранения');
      throw error;
    }
    
    queryClient.invalidateQueries({ queryKey: ['artifact-test-data', artifactId] });
    toast.success('Сохранено');
  };

  // Download TTL file
  const handleDownloadTTL = () => {
    if (!artifactOntology?.ttl_content) return;
    
    const blob = new Blob([artifactOntology.ttl_content], { type: 'text/turtle' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artifactOntology.name.replace(/[^a-zA-Zа-яА-Я0-9]/g, '_')}.ttl`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('TTL-файл скачан');
  };

  // Upload TTL file
  const handleUploadTTL = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !artifactOntology) return;

    if (!file.name.endsWith('.ttl') && !file.name.endsWith('.turtle') && file.type !== 'text/turtle') {
      toast.error('Пожалуйста, выберите TTL-файл (.ttl или .turtle)');
      return;
    }

    setIsUploadingTtl(true);
    
    try {
      const content = await file.text();
      
      if (!content.includes('@prefix') && !content.includes('PREFIX') && !content.includes(':')) {
        toast.error('Файл не похож на валидный TTL');
        return;
      }

      const { error } = await supabase
        .from('ontologies')
        .update({ 
          ttl_content: content,
          generated_at: new Date().toISOString(),
        })
        .eq('id', artifactOntology.id);

      if (error) throw error;

      queryClient.invalidateQueries({ queryKey: ['artifact-ontology', artifactId] });
      toast.success('TTL-онтология загружена');
    } catch (error) {
      console.error('TTL upload error:', error);
      toast.error('Ошибка загрузки: ' + (error as Error).message);
    } finally {
      setIsUploadingTtl(false);
      if (ttlInputRef.current) {
        ttlInputRef.current.value = '';
      }
    }
  };

  const handleSave = () => {
    if (!editedName.trim()) {
      toast.error('Название не может быть пустым');
      return;
    }
    saveMutation.mutate();
  };

  const handleCancel = () => {
    if (artifact) {
      setEditedName(artifact.name);
      setEditedDescription(artifact.description || '');
    }
    setIsEditing(false);
  };

  // Handle file upload for template
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const text = await file.text();
      const separator = editedDescription ? '\n\n---\n\n' : '';
      const fileHeader = `## Импорт из: ${file.name}\n\n`;
      setEditedDescription(prev => prev + separator + fileHeader + text);
      toast.success(`Содержимое "${file.name}" добавлено`);
    } catch (error) {
      toast.error('Не удалось прочитать файл');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Check if ontology needs update
  const ontologyNeedsUpdate = () => {
    if (!artifactOntology?.ttl_content) return true;
    if (!artifact?.updated_at || !artifactOntology.generated_at) return false;
    return new Date(artifactOntology.generated_at) < new Date(artifact.updated_at);
  };

  if (!artifactId) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-12 h-12 rounded-xl bg-secondary/50 flex items-center justify-center mb-3 mx-auto">
            <FileText className="w-6 h-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-medium text-foreground mb-1">Выберите документ</h3>
          <p className="text-sm text-muted-foreground">
            Кликните на документ в дереве слева для просмотра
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

  if (!artifact) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center text-muted-foreground">
          Документ не найден
        </div>
      </div>
    );
  }

  const hasTemplate = !!artifact.description?.trim();
  const needsUpdate = ontologyNeedsUpdate();

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="h-full bg-card flex flex-col w-full"
      data-color-mode="auto"
    >
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".txt,.md,.markdown,.html,.xml,.json,.csv,.log"
        onChange={handleFileUpload}
      />
      <input
        ref={ttlInputRef}
        type="file"
        className="hidden"
        accept=".ttl,.turtle,text/turtle"
        onChange={handleUploadTTL}
      />

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-3 min-w-0">
          {domainId && onBackToDomain && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onBackToDomain}
              className="h-8 w-8 shrink-0"
              title="Назад к области знаний"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
          )}
          <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-accent-foreground" />
          </div>
          <div className="min-w-0">
            {domainInfo && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground mb-0.5">
                <span className="truncate max-w-[150px]">{domainInfo.name}</span>
                <ChevronRight className="w-3 h-3 shrink-0" />
                <span className="text-foreground">Документ</span>
              </div>
            )}
            {isEditing ? (
              <Input
                value={editedName}
                onChange={(e) => setEditedName(e.target.value)}
                className="h-7 text-sm font-medium"
                placeholder="Название документа"
              />
            ) : (
              <div className="flex items-center gap-1.5">
                <h2 className="font-medium text-foreground truncate">{artifact.name}</h2>
                {!isEditing && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsEditing(true)}
                    className="h-6 w-6 shrink-0"
                    title="Редактировать"
                  >
                    <Pencil className="w-3 h-3" />
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {isEditing ? (
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="h-8 w-8"
              title="Вставить из файла"
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileUp className="w-4 h-4" />
              )}
            </Button>
            <Button variant="ghost" size="icon" onClick={handleCancel} className="h-8 w-8" title="Отмена">
              <X className="w-4 h-4" />
            </Button>
            <Button size="icon" onClick={handleSave} disabled={saveMutation.isPending} className="h-8 w-8" title="Сохранить">
              {saveMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
            </Button>
          </div>
        ) : (
          isAdmin && (
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 text-destructive hover:text-destructive shrink-0"
              onClick={() => setShowDeleteArtifactDialog(true)}
              title="Удалить документ"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )
        )}
      </div>

      {/* Content */}
      <Tabs 
        value={activeTab} 
        onValueChange={(value) => {
          setActiveTab(value);
          if (value !== 'template' && isEditing) {
            handleCancel();
          }
        }}
        className="flex-1 flex flex-col overflow-hidden w-full"
      >
        {isAdmin && !isEditing && (
          <TabsList className="mx-auto grid w-auto grid-cols-3 max-w-md mt-3">
            <TabsTrigger value="template" className="text-sm">
              Шаблон
            </TabsTrigger>
            <TabsTrigger value="glossary" className="text-sm">
              Глоссарий
              {hasTemplate && (
                <Badge 
                  variant="secondary" 
                  className={`ml-1.5 h-5 min-w-5 text-[10px] ${
                    needsUpdate 
                      ? 'bg-destructive/20 text-destructive border-destructive/30' 
                      : 'bg-emerald-500/20 text-emerald-600 border-emerald-500/30'
                  }`}
                >
                  {artifactOntology ? '1' : '0'}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="tests" className="text-sm">
              Тесты
              {artifactOntology && (
                <Badge 
                  variant="secondary" 
                  className={`ml-1.5 h-5 min-w-5 text-[10px] ${
                    !testData?.length
                      ? 'bg-muted text-muted-foreground'
                      : 'bg-emerald-500/20 text-emerald-600 border-emerald-500/30'
                  }`}
                >
                  {testData?.length || 0}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
        )}

        {/* Template Tab */}
        <TabsContent value="template" className="flex-1 overflow-auto p-4 m-0 w-full">
          <div className="w-full max-w-none">
            {isEditing ? (
              <div className="flex flex-col w-full" data-color-mode="light">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground">
                    Поддерживаются: TXT, MD, HTML, XML, JSON, CSV
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-border w-full">
                  <MDEditor
                    value={editedDescription}
                    onChange={(val) => setEditedDescription(val || '')}
                    height={400}
                    preview="live"
                    hideToolbar={false}
                    visibleDragbar={false}
                    className="!bg-background w-full"
                  />
                </div>
              </div>
            ) : artifact.description ? (
              <div className="max-w-none bg-secondary/30 rounded-lg p-4 overflow-auto w-full">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ children }) => <h1 className="text-lg font-bold text-foreground mb-2 mt-3 first:mt-0 border-b border-border pb-1">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-base font-semibold text-foreground mb-2 mt-3">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-sm font-medium text-foreground mb-1 mt-2">{children}</h3>,
                    p: ({ children }) => <p className="text-sm text-foreground mb-2 leading-relaxed">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc list-inside space-y-1 mb-2 text-sm text-foreground">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal list-inside space-y-1 mb-2 text-sm text-foreground">{children}</ol>,
                    li: ({ children }) => <li className="text-sm text-foreground">{children}</li>,
                    code: ({ children }) => <code className="bg-secondary px-1 py-0.5 rounded text-xs font-mono text-foreground">{children}</code>,
                    pre: ({ children }) => <pre className="bg-secondary p-2 rounded-lg overflow-x-auto mb-2 text-xs">{children}</pre>,
                    blockquote: ({ children }) => <blockquote className="border-l-2 border-primary pl-3 italic text-muted-foreground mb-2 text-sm">{children}</blockquote>,
                  }}
                >
                  {artifact.description}
                </ReactMarkdown>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center bg-secondary/20 rounded-lg w-full">
                <FileText className="w-8 h-8 text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">Шаблон не задан</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setIsEditing(true)}
                >
                  <Pencil className="w-4 h-4 mr-1" />
                  Добавить шаблон
                </Button>
              </div>
            )}
          </div>
        </TabsContent>

        {/* Glossary Tab - Single Artifact Ontology */}
        <TabsContent value="glossary" className="flex-1 overflow-auto p-4 m-0 w-full">
          <div className="space-y-6 w-full">
            {/* No template warning */}
            {!hasTemplate ? (
              <div className="flex flex-col items-center justify-center py-12 text-center bg-secondary/20 rounded-lg">
                <FileText className="w-8 h-8 text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">Сначала добавьте шаблон документа</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Глоссарий генерируется на основе шаблона документа
                </p>
                {isAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => {
                      setActiveTab('template');
                      setIsEditing(true);
                    }}
                  >
                    <Pencil className="w-4 h-4 mr-1" />
                    Добавить шаблон
                  </Button>
                )}
              </div>
            ) : (
              <>
                {/* Graph Section */}
                <div>
                  <div className="flex items-center gap-1 mb-3">
                    <Label className="text-sm font-medium text-foreground mr-2">Граф онтологии</Label>
                    {isAdmin && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={handleGenerateOntology}
                          disabled={isGeneratingOntology}
                          className="h-7 w-7"
                          title={needsUpdate ? "Требуется обновление" : "Перегенерировать"}
                        >
                          {isGeneratingOntology ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className={`w-3 h-3 ${needsUpdate ? 'text-destructive' : ''}`} />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setPromptEditorOpen(true)}
                          title="Настроить промпт"
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setShowLogs(!showLogs)}
                          className={`h-7 w-7 ${showLogs ? 'bg-secondary' : ''}`}
                          title="Показать логи"
                        >
                          <ScrollText className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Загрузить TTL-файл"
                          disabled={isUploadingTtl || !artifactOntology}
                          onClick={() => ttlInputRef.current?.click()}
                        >
                          {isUploadingTtl ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                        </Button>
                        {artifactOntology?.ttl_content && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setShowTtlCode(!showTtlCode)}
                              className={`h-7 w-7 ${showTtlCode ? 'bg-secondary' : ''}`}
                              title="Показать TTL-код"
                            >
                              <Code className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title="Копировать TTL"
                              onClick={() => {
                                navigator.clipboard.writeText(artifactOntology.ttl_content || '');
                                toast.success('TTL-код скопирован');
                              }}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title="Скачать TTL"
                              onClick={handleDownloadTTL}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        )}
                      </>
                    )}
                  </div>

                  {/* Logs */}
                  {isAdmin && showLogs && (
                    <div className="bg-secondary/50 rounded-lg p-3 space-y-2 mb-3">
                      <Label className="text-sm text-muted-foreground">Логи генерации</Label>
                      <div className="text-xs font-mono space-y-1 max-h-32 overflow-y-auto">
                        {generationLogs.length ? (
                          generationLogs.map((log, idx) => (
                            <div key={idx} className="text-muted-foreground">{log}</div>
                          ))
                        ) : (
                          <div className="text-muted-foreground italic">
                            Логи появятся после запуска генерации
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TTL Code */}
                  {isAdmin && showTtlCode && artifactOntology?.ttl_content && (
                    <div className="mb-3">
                      <pre className="p-3 rounded-lg bg-secondary text-xs font-mono overflow-x-auto whitespace-pre-wrap max-h-48 overflow-y-auto">
                        {artifactOntology.ttl_content}
                      </pre>
                    </div>
                  )}

                  {/* Graph visualization */}
                  {artifactOntology?.ttl_content ? (
                    <OntologyGraph
                      ttlContent={artifactOntology.ttl_content}
                      conceptCloud={[]}
                    />
                  ) : (
                    <div className="h-48 bg-secondary/20 rounded-lg flex flex-col items-center justify-center">
                      <Network className="w-8 h-8 text-muted-foreground mb-2" />
                      <p className="text-sm text-muted-foreground">Онтология не сгенерирована</p>
                      {isAdmin && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-3"
                          onClick={handleGenerateOntology}
                          disabled={isGeneratingOntology}
                        >
                          {isGeneratingOntology ? (
                            <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                          ) : (
                            <RefreshCw className="w-4 h-4 mr-1" />
                          )}
                          Сгенерировать
                        </Button>
                      )}
                    </div>
                  )}

                  {artifactOntology?.generated_at && (
                    <div className="text-xs text-muted-foreground mt-2">
                      Сгенерировано: {new Date(artifactOntology.generated_at).toLocaleString('ru-RU')}
                    </div>
                  )}
                </div>

              </>
            )}
          </div>
        </TabsContent>

        {/* Tests Tab */}
        <TabsContent value="tests" className="flex-1 overflow-auto p-4 m-0 w-full">
          <div className="space-y-4 w-full">
            {/* No glossary warning */}
            {!artifactOntology ? (
              <div className="flex flex-col items-center justify-center py-12 text-center bg-secondary/20 rounded-lg">
                <Network className="w-8 h-8 text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">Сначала сгенерируйте глоссарий</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Тесты генерируются на основе глоссария
                </p>
                {isAdmin && hasTemplate && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => setActiveTab('glossary')}
                  >
                    <Network className="w-4 h-4 mr-1" />
                    Перейти к глоссарию
                  </Button>
                )}
              </div>
            ) : !artifactOntology.ttl_content ? (
              <div className="flex flex-col items-center justify-center py-12 text-center bg-secondary/20 rounded-lg">
                <Network className="w-8 h-8 text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">Сначала сгенерируйте глоссарий</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Тесты генерируются на основе глоссария
                </p>
                {isAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => setActiveTab('glossary')}
                  >
                    <Network className="w-4 h-4 mr-1" />
                    Перейти к глоссарию
                  </Button>
                )}
              </div>
            ) : (
              <>
                {/* Header with actions */}
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium text-foreground">
                    Тестовые данные ({testData?.length || 0})
                  </Label>
                  <div className="flex items-center gap-2">
                    {isAdmin && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setTestDataPromptOpen(true)}
                          title="Настроить промпт генерации"
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleGenerateTestData()}
                          disabled={isGeneratingTestData}
                          className="h-7 text-xs"
                        >
                          {isGeneratingTestData ? (
                            <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                          ) : (
                            <RefreshCw className={`w-3 h-3 mr-1 ${!testData?.length ? 'text-destructive' : ''}`} />
                          )}
                          Сгенерировать
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {/* Test data content */}
                {testData && testData.length > 0 ? (
                  <TestDataGroupedView
                    testData={testData}
                    isAdmin={isAdmin}
                    ontologyTtl={artifactOntology?.ttl_content || ''}
                    onEdit={(row) => {
                      setEditingTestData(row);
                      setTestDataEditOpen(true);
                    }}
                    onDelete={async (id) => {
                      const { error } = await supabase
                        .from('artifact_test_data')
                        .delete()
                        .eq('id', id);
                      if (error) {
                        toast.error('Ошибка удаления');
                      } else {
                        queryClient.invalidateQueries({ queryKey: ['artifact-test-data', artifactId] });
                        toast.success('Удалено');
                      }
                    }}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center py-8 text-center bg-secondary/20 rounded-lg">
                    <FlaskConical className="w-6 h-6 text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">Нет тестовых данных</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Сгенерируйте тестовые примеры для проверки глоссария
                    </p>
                    {isAdmin && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3"
                        onClick={() => handleGenerateTestData()}
                        disabled={isGeneratingTestData}
                      >
                        {isGeneratingTestData ? (
                          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                        ) : (
                          <FlaskConical className="w-4 h-4 mr-1" />
                        )}
                        Сгенерировать тесты
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Prompt Editor Dialog */}
      <PromptEditorDialog
        open={promptEditorOpen}
        onOpenChange={setPromptEditorOpen}
        promptName="ontology-artifact-generator"
      />

      {/* Test Data Prompt Editor */}
      <PromptEditorDialog
        open={testDataPromptOpen}
        onOpenChange={setTestDataPromptOpen}
        promptName="test-data-generator"
      />

      {/* Test Data Edit Dialog */}
      {editingTestData && (
        <TestDataEditDialog
          open={testDataEditOpen}
          onOpenChange={setTestDataEditOpen}
          testData={editingTestData}
          onSave={(id, data) => handleTestDataSave(id, data)}
        />
      )}

      {/* Regeneration Confirmation Dialog */}
      <AlertDialog open={regenerateConfirmOpen} onOpenChange={setRegenerateConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              Перегенерация тестов
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <p>
                Найдено <strong>{existingTestsCount}</strong> существующих тестов для текущей онтологии.
              </p>
              <p>
                Удалить их перед генерацией новых?
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setRegenerateConfirmOpen(false);
                handleGenerateTestData(true);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Удалить и сгенерировать
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Artifact Confirmation */}
      <AlertDialog open={showDeleteArtifactDialog} onOpenChange={setShowDeleteArtifactDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить документ?</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите удалить «{artifact?.name}»? Все связанные данные (глоссарий, тесты) будут также удалены. Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteArtifactMutation.mutate()}
              disabled={deleteArtifactMutation.isPending}
            >
              {deleteArtifactMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}
