import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ArrowLeft, Network, Plus, Upload, Loader2, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { CreateDomainOntologyDialog } from '@/components/domain/CreateDomainOntologyDialog';
import { ImportOntologyDialog } from '@/components/ontology/ImportOntologyDialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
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
interface OntologiesListPanelProps {
  domainId: string;
  domainName: string;
  onSelectOntology: (ontologyId: string) => void;
  onClose: () => void;
  onBackToDomain?: () => void;
}

export function OntologiesListPanel({
  domainId,
  domainName,
  onSelectOntology,
  onClose,
  onBackToDomain,
}: OntologiesListPanelProps) {
  const queryClient = useQueryClient();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importFiles, setImportFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [currentImportIndex, setCurrentImportIndex] = useState(0);
  const [deleteOntology, setDeleteOntology] = useState<{ id: string; name: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch domain ontologies
  const { data: ontologies, isLoading } = useQuery({
    queryKey: ['domain-ontologies', domainId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ontologies')
        .select('*')
        .eq('domain_id', domainId)
        .eq('ontology_type', 'domain')
        .order('name');
      if (error) throw error;
      return data || [];
    },
    enabled: !!domainId,
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (ontologyId: string) => {
      const { error } = await supabase
        .from('ontologies')
        .delete()
        .eq('id', ontologyId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-ontologies', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      toast.success('Глоссарий удалён');
      setDeleteOntology(null);
    },
    onError: (error) => {
      toast.error('Ошибка удаления: ' + (error as Error).message);
    },
  });

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      try {
        const validFiles: Array<{ name: string; content: string }> = [];
        
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const content = await file.text();
          
          // Basic validation
          if (!content.includes('@prefix') && !content.includes('owl:Ontology') && !content.includes('rdf:RDF')) {
            toast.error(`Файл "${file.name}" не содержит валидный TTL или OWL контент`);
            continue;
          }
          
          validFiles.push({ name: file.name, content });
        }
        
        if (validFiles.length > 0) {
          setImportFiles(validFiles);
          setCurrentImportIndex(0);
          setShowImportDialog(true);
        }
      } catch (error) {
        toast.error('Ошибка чтения файлов');
      }
    }
    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBackToDomain && (
            <Button variant="ghost" size="icon" onClick={onBackToDomain}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
          )}
          <div>
            <p className="text-xs text-muted-foreground">{domainName}</p>
            <div className="flex items-center gap-2">
              <Network className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-semibold">Лупа эксперта</h2>
              <Badge variant="secondary">{ontologies?.length || 0}</Badge>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="icon" onClick={handleImportClick}>
                  <Upload className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Импорт TTL/OWL</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="icon" onClick={() => setShowCreateDialog(true)}>
                  <Plus className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Создать глоссарий</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      </div>

      {/* Hidden file input - now with multiple */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".ttl,.turtle,.owl,.rdf"
        multiple
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Content */}
      <div className="flex-1 overflow-auto p-4">
        {isLoading ? (
          <div className="flex items-center justify-center h-40">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : ontologies && ontologies.length > 0 ? (
          <div className="grid gap-3">
            {ontologies.map((ontology) => {
              const hasTTL = !!ontology.ttl_content;
              
              return (
                <Card
                  key={ontology.id}
                  className="cursor-pointer hover:bg-muted/50 transition-colors group"
                  onClick={() => onSelectOntology(ontology.id)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <Network className="w-4 h-4 text-primary shrink-0" />
                          <h3 className="font-medium truncate">{ontology.name}</h3>
                          {!hasTTL && (
                            <Badge variant="outline" className="shrink-0 text-xs">Без графа</Badge>
                          )}
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-muted-foreground">
                          {new Date(ontology.updated_at).toLocaleDateString('ru-RU')}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteOntology({ id: ontology.id, name: ontology.name });
                          }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-40 text-center">
            <Network className="w-12 h-12 text-muted-foreground/30 mb-3" />
            <p className="text-muted-foreground">Нет глоссариев</p>
            <p className="text-xs text-muted-foreground mt-1">Используйте кнопки выше для создания или импорта</p>
          </div>
        )}
      </div>

      {/* Create Dialog */}
      <CreateDomainOntologyDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        domainId={domainId}
        domainName={domainName}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: ['domain-ontologies', domainId] });
        }}
      />

      {/* Import Dialog */}
      {importFiles.length > 0 && (
        <ImportOntologyDialog
          open={showImportDialog}
          onOpenChange={(open) => {
            if (!open) {
              // Move to next file or close
              if (currentImportIndex < importFiles.length - 1) {
                setCurrentImportIndex(currentImportIndex + 1);
                // Keep dialog open for next file
              } else {
                setShowImportDialog(false);
                setImportFiles([]);
                setCurrentImportIndex(0);
              }
            }
          }}
          domainId={domainId}
          domainName={domainName}
          fileContent={importFiles[currentImportIndex]?.content || ''}
          fileName={importFiles[currentImportIndex]?.name || ''}
          totalFiles={importFiles.length}
          currentFileIndex={currentImportIndex}
          onImported={() => {
            queryClient.invalidateQueries({ queryKey: ['domain-ontologies', domainId] });
            // Move to next file
            if (currentImportIndex < importFiles.length - 1) {
              setCurrentImportIndex(currentImportIndex + 1);
            } else {
              setShowImportDialog(false);
              setImportFiles([]);
              setCurrentImportIndex(0);
            }
          }}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteOntology} onOpenChange={(open) => !open && setDeleteOntology(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить глоссарий?</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите удалить глоссарий «{deleteOntology?.name}»? 
              Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteOntology && deleteMutation.mutate(deleteOntology.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : null}
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
