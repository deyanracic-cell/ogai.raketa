import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { Plus, Save, FileBox, ArrowLeft, FileText, X, MoreHorizontal, Type, FileEdit, Trash2, Upload, FileUp, Loader2 } from 'lucide-react';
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

interface ArtifactData {
  id: string;
  name: string;
  description: string | null;
  tools_description: string | null;
  domain_id: string;
  ontologies?: { id: string; generated_at: string }[] | null;
  artifact_test_data?: { id: string }[] | null;
}

type ModalType = 'create' | 'rename' | 'template' | 'keywords' | 'delete' | 'import' | null;

interface ImportedFile {
  name: string;
  content: string;
  status: 'pending' | 'importing' | 'success' | 'error';
  error?: string;
}

interface ArtifactsListPanelProps {
  domainId: string;
  domainName: string;
  onSelectArtifact: (artifactId: string) => void;
  onClose: () => void;
  onBackToDomain?: () => void;
}

export function ArtifactsListPanel({ 
  domainId, 
  domainName, 
  onSelectArtifact, 
  onClose,
  onBackToDomain 
}: ArtifactsListPanelProps) {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactData | null>(null);
  const [formData, setFormData] = useState({ name: '', description: '', tools_description: '' });
  const [importedFiles, setImportedFiles] = useState<ImportedFile[]>([]);
  const [isImporting, setIsImporting] = useState(false);

  const { data: artifacts, isLoading } = useQuery({
    queryKey: ['domain-artifacts', domainId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('artifacts')
        .select('id, name, description, tools_description, domain_id, updated_at, ontologies(id, generated_at), artifact_test_data(id)')
        .eq('domain_id', domainId)
        .order('name');
      if (error) throw error;
      return data as (ArtifactData & { updated_at: string })[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: { name: string }) => {
      const { error } = await supabase.from('artifacts').insert({
        name: data.name,
        domain_id: domainId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-artifacts', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
      toast.success('Шаблон документа создан');
      closeModal();
    },
    onError: (error) => toast.error('Ошибка: ' + (error as Error).message),
  });

  const renameMutation = useMutation({
    mutationFn: async (data: { id: string; name: string }) => {
      const { error } = await supabase
        .from('artifacts')
        .update({ name: data.name })
        .eq('id', data.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-artifacts', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
      toast.success('Шаблон документа переименован');
      closeModal();
    },
    onError: (error) => toast.error('Ошибка: ' + (error as Error).message),
  });

  const templateMutation = useMutation({
    mutationFn: async (data: { id: string; description: string }) => {
      const { error } = await supabase
        .from('artifacts')
        .update({ description: data.description || null })
        .eq('id', data.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-artifacts', domainId] });
      toast.success('Шаблон обновлён');
      closeModal();
    },
    onError: (error) => toast.error('Ошибка: ' + (error as Error).message),
  });

  const keywordsMutation = useMutation({
    mutationFn: async (data: { id: string; tools_description: string }) => {
      const { error } = await supabase
        .from('artifacts')
        .update({ tools_description: data.tools_description || null })
        .eq('id', data.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-artifacts', domainId] });
      toast.success('Ключевые слова обновлены');
      closeModal();
    },
    onError: (error) => toast.error('Ошибка: ' + (error as Error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('artifacts')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-artifacts', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
      toast.success('Документ удалён');
      closeModal();
    },
    onError: (error) => toast.error('Ошибка при удалении: ' + (error as Error).message),
  });

  const openModal = (type: ModalType, artifact?: ArtifactData) => {
    setModalType(type);
    if (artifact) {
      setSelectedArtifact(artifact);
      setFormData({
        name: artifact.name,
        description: artifact.description || '',
        tools_description: artifact.tools_description || '',
      });
    } else {
      setSelectedArtifact(null);
      setFormData({ name: '', description: '', tools_description: '' });
    }
  };

  const closeModal = () => {
    setModalType(null);
    setSelectedArtifact(null);
    setFormData({ name: '', description: '', tools_description: '' });
    setImportedFiles([]);
  };

  // File import handlers
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const allowedExtensions = ['.doc', '.docx', '.pdf', '.rtf', '.txt', '.md'];
    const newFiles: ImportedFile[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = '.' + file.name.split('.').pop()?.toLowerCase();
      
      if (!allowedExtensions.includes(ext)) {
        toast.error(`Неподдерживаемый формат: ${file.name}`);
        continue;
      }

      // For text files, read content directly
      if (['.txt', '.md'].includes(ext)) {
        const content = await readFileAsText(file);
        newFiles.push({
          name: file.name.replace(/\.[^/.]+$/, ''),
          content,
          status: 'pending'
        });
      } else {
        // For binary files (doc, docx, pdf, rtf), we'll create artifact with placeholder
        newFiles.push({
          name: file.name.replace(/\.[^/.]+$/, ''),
          content: `<!-- Шаблон импортирован из файла: ${file.name} -->\n\n_Содержимое файла нужно добавить вручную или подключить парсер документов._`,
          status: 'pending'
        });
      }
    }

    if (newFiles.length > 0) {
      setImportedFiles(newFiles);
      setModalType('import');
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const readFileAsText = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsText(file);
    });
  };

  const handleImportFiles = async () => {
    setIsImporting(true);
    
    for (let i = 0; i < importedFiles.length; i++) {
      const file = importedFiles[i];
      
      setImportedFiles(prev => prev.map((f, idx) => 
        idx === i ? { ...f, status: 'importing' } : f
      ));

      try {
        const { data: inserted, error } = await supabase.from('artifacts').insert({
          name: file.name,
          description: file.content,
          domain_id: domainId,
        }).select('id').single();

        if (error) throw error;

        // Auto-generate ontology if artifact has template content
        if (file.content?.trim() && inserted?.id) {
          supabase.functions.invoke('generate-ontology', {
            body: { ontologyType: 'artifact', artifactId: inserted.id },
          }).then(res => {
            if (res.data?.success) {
              queryClient.invalidateQueries({ queryKey: ['artifact-ontology', inserted.id] });
            }
          }).catch(err => console.error('Auto ontology generation failed:', err));
        }

        setImportedFiles(prev => prev.map((f, idx) => 
          idx === i ? { ...f, status: 'success' } : f
        ));
      } catch (err) {
        setImportedFiles(prev => prev.map((f, idx) => 
          idx === i ? { ...f, status: 'error', error: (err as Error).message } : f
        ));
      }
    }

    setIsImporting(false);
    queryClient.invalidateQueries({ queryKey: ['domain-artifacts', domainId] });
    queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
    
    const successCount = importedFiles.filter(f => f.status !== 'error').length;
    const withContent = importedFiles.filter(f => f.status !== 'error' && f.content?.trim()).length;
    if (successCount > 0) {
      toast.success(`Импортировано документов: ${successCount}`);
      if (withContent > 0) {
        toast.info(`Онтологии генерируются в фоне для ${withContent} документов...`);
      }
    }
    
    setTimeout(() => {
      closeModal();
    }, 1500);
  };

  const removeImportedFile = (index: number) => {
    setImportedFiles(prev => prev.filter((_, i) => i !== index));
    if (importedFiles.length <= 1) {
      closeModal();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (modalType === 'create') {
      if (!formData.name.trim()) {
        toast.error('Заполните название');
        return;
      }
      createMutation.mutate({ name: formData.name });
    } else if (modalType === 'rename' && selectedArtifact) {
      if (!formData.name.trim()) {
        toast.error('Заполните название');
        return;
      }
      renameMutation.mutate({ id: selectedArtifact.id, name: formData.name });
    } else if (modalType === 'template' && selectedArtifact) {
      templateMutation.mutate({ id: selectedArtifact.id, description: formData.description });
    } else if (modalType === 'keywords' && selectedArtifact) {
      keywordsMutation.mutate({ id: selectedArtifact.id, tools_description: formData.tools_description });
    }
  };

  const getModalTitle = () => {
    switch (modalType) {
      case 'create': return 'Новый документ';
      case 'rename': return 'Переименовать';
      case 'template': return 'Изменить шаблон';
      case 'keywords': return 'Изменить ключевые слова';
      case 'delete': return 'Удалить документ';
      case 'import': return 'Импорт документов';
      default: return '';
    }
  };

  const handleDelete = () => {
    if (selectedArtifact) {
      deleteMutation.mutate(selectedArtifact.id);
    }
  };

  const isPending = createMutation.isPending || renameMutation.isPending || templateMutation.isPending || keywordsMutation.isPending || deleteMutation.isPending;

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div className="flex items-center gap-3">
          {onBackToDomain && (
            <Button variant="ghost" size="icon" onClick={onBackToDomain}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <FileBox className="h-5 w-5 text-primary" />
          <div>
            <h2 className="text-lg font-semibold">Документы</h2>
            <p className="text-sm text-muted-foreground">{domainName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".doc,.docx,.pdf,.rtf,.txt,.md"
            multiple
            className="hidden"
            onChange={handleFileSelect}
          />
          <Button 
            size="sm" 
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4 mr-2" />
            Импорт
          </Button>
          <Button size="sm" onClick={() => openModal('create')}>
            <Plus className="h-4 w-4 mr-2" />
            Добавить
          </Button>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-6">
        {isLoading ? (
          <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
        ) : artifacts && artifacts.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className={isAdmin ? 'w-[40%]' : 'w-[50%]'}>Название</TableHead>
                <TableHead className={isAdmin ? 'w-[30%]' : 'w-[40%]'}>Описание</TableHead>
                {isAdmin && <TableHead className="w-[10%] text-center">Глоссарий</TableHead>}
                {isAdmin && <TableHead className="w-[10%] text-center">Тесты</TableHead>}
                <TableHead className="w-[10%] text-center">Действия</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {artifacts.map((artifact) => {
                const ontologyCount = artifact.ontologies?.length || 0;
                const hasOntologies = ontologyCount > 0;
                const testCount = artifact.artifact_test_data?.length || 0;
                const hasTests = testCount > 0;
                
                // Check if any ontology needs update
                const anyNeedsUpdate = hasOntologies && artifact.ontologies!.some(ont => {
                  const ontologyGeneratedAt = ont.generated_at ? new Date(ont.generated_at) : null;
                  const artifactUpdatedAt = new Date(artifact.updated_at);
                  return !ontologyGeneratedAt || ontologyGeneratedAt < artifactUpdatedAt;
                });
                
                return (
                  <TableRow 
                    key={artifact.id} 
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => onSelectArtifact(artifact.id)}
                  >
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-muted-foreground" />
                        {artifact.name}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-[200px] truncate">
                      {artifact.description || '—'}
                    </TableCell>
                    {/* Glossary status badge - super admin only */}
                    {isAdmin && (
                      <TableCell className="text-center">
                        <span 
                          className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 text-xs font-medium rounded-full ${
                            !hasOntologies
                              ? 'bg-muted text-muted-foreground'
                              : anyNeedsUpdate 
                                ? 'bg-destructive text-destructive-foreground' 
                                : 'bg-emerald-500 text-white'
                          }`} 
                          title={
                            !hasOntologies
                              ? 'Нет глоссария'
                              : anyNeedsUpdate 
                                ? 'Требует обновления' 
                                : 'Актуален'
                          } 
                        >
                          {ontologyCount}
                        </span>
                      </TableCell>
                    )}
                    {/* Tests status badge - super admin only */}
                    {isAdmin && (
                      <TableCell className="text-center">
                        <span 
                          className={`inline-flex items-center justify-center min-w-5 h-5 px-1.5 text-xs font-medium rounded-full ${
                            !hasOntologies
                              ? 'bg-muted text-muted-foreground'
                              : !hasTests
                                ? 'bg-destructive text-destructive-foreground' 
                                : 'bg-emerald-500 text-white'
                          }`} 
                          title={
                            !hasOntologies
                              ? 'Сначала создайте глоссарий'
                              : !hasTests
                                ? 'Нет тестов' 
                                : `Тестов: ${testCount}`
                          } 
                        >
                          {testCount}
                        </span>
                      </TableCell>
                    )}
                    <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openModal('rename', artifact)}>
                            <Type className="h-4 w-4 mr-2" />
                            Переименовать
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openModal('template', artifact)}>
                            <FileEdit className="h-4 w-4 mr-2" />
                            Изменить шаблон
                          </DropdownMenuItem>
                          <DropdownMenuItem 
                            onClick={() => openModal('delete', artifact)}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Удалить
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <div className="text-center py-12">
            <FileBox className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
            <p className="text-muted-foreground mb-4">Нет документов</p>
            <Button onClick={() => openModal('create')}>
              <Plus className="h-4 w-4 mr-2" />
              Создать первый документ
            </Button>
          </div>
        )}
      </div>

      {/* Modal for create/rename/template/keywords */}
      <Dialog open={modalType !== null && modalType !== 'delete' && modalType !== 'import'} onOpenChange={() => closeModal()}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{getModalTitle()}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {(modalType === 'create' || modalType === 'rename') && (
              <div className="space-y-2">
                <Label htmlFor="artifact-name">Название</Label>
                <Input
                  id="artifact-name"
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Требования к продукту"
                  autoFocus
                />
              </div>
            )}
            
            {modalType === 'template' && (
              <div className="space-y-2">
                <Label htmlFor="artifact-template">Шаблон документа (Markdown)</Label>
                <Textarea
                  id="artifact-template"
                  value={formData.description}
                  onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="## Структура документа..."
                  rows={10}
                  className="font-mono text-sm"
                  autoFocus
                />
              </div>
            )}
            
            {modalType === 'keywords' && (
              <div className="space-y-2">
                <Label htmlFor="artifact-keywords">Ключевые слова для поиска</Label>
                <Textarea
                  id="artifact-keywords"
                  value={formData.tools_description}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tools_description: e.target.value }))}
                  placeholder="Описание для инструментов..."
                  rows={6}
                  autoFocus
                />
              </div>
            )}
            
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeModal}>
                Отмена
              </Button>
              <Button type="submit" disabled={isPending}>
                <Save className="h-4 w-4 mr-2" />
                Сохранить
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Import dialog */}
      <Dialog open={modalType === 'import'} onOpenChange={() => !isImporting && closeModal()}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{getModalTitle()}</DialogTitle>
            <DialogDescription>
              Импорт шаблонов документов из файлов. Поддерживаемые форматы: DOC, DOCX, PDF, RTF, TXT, MD
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            {importedFiles.length > 0 ? (
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {importedFiles.map((file, index) => (
                  <div 
                    key={index}
                    className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/30"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileUp className="h-5 w-5 text-primary shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium truncate">{file.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {file.status === 'pending' && 'Готов к импорту'}
                          {file.status === 'importing' && 'Импортируется...'}
                          {file.status === 'success' && '✓ Импортирован'}
                          {file.status === 'error' && `✗ Ошибка: ${file.error}`}
                        </p>
                      </div>
                    </div>
                    {file.status === 'pending' && !isImporting && (
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="shrink-0 h-8 w-8"
                        onClick={() => removeImportedFile(index)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                    {file.status === 'importing' && (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 border-2 border-dashed border-border rounded-lg">
                <FileUp className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground">Файлы не выбраны</p>
              </div>
            )}
            
            {isImporting && (
              <div className="space-y-2">
                <Progress 
                  value={
                    (importedFiles.filter(f => f.status === 'success' || f.status === 'error').length / 
                    importedFiles.length) * 100
                  } 
                />
                <p className="text-sm text-center text-muted-foreground">
                  Импортировано: {importedFiles.filter(f => f.status === 'success').length} / {importedFiles.length}
                </p>
              </div>
            )}
          </div>
          
          <DialogFooter>
            <Button 
              type="button" 
              variant="outline" 
              onClick={closeModal}
              disabled={isImporting}
            >
              Отмена
            </Button>
            <Button 
              onClick={handleImportFiles}
              disabled={isImporting || importedFiles.length === 0 || importedFiles.every(f => f.status !== 'pending')}
            >
              {isImporting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Импорт...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 mr-2" />
                  Импортировать ({importedFiles.filter(f => f.status === 'pending').length})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <AlertDialog open={modalType === 'delete'} onOpenChange={() => closeModal()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить документ?</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите удалить документ «{selectedArtifact?.name}»? 
              Это действие нельзя отменить. Все связанные глоссарии и тестовые данные также будут удалены.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleDelete}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? 'Удаление...' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
