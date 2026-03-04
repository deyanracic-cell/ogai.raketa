import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Network, Tag, FileText, Pencil, RefreshCw, Loader2, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import { OntologyGraph } from '@/components/artifacts/OntologyGraph';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { EditConceptCloudDialog } from './EditConceptCloudDialog';
import { toast } from 'sonner';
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

interface OntologyPanelProps {
  ontologyId: string;
  domainId?: string | null;
  onClose: () => void;
  onBackToDomain?: () => void;
}

export function OntologyPanel({ ontologyId, domainId, onClose, onBackToDomain }: OntologyPanelProps) {
  const queryClient = useQueryClient();
  const { isAdmin } = useAuth();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  // Fetch ontology details
  const { data: ontology, isLoading, refetch } = useQuery({
    queryKey: ['ontology-detail', ontologyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ontologies')
        .select('*')
        .eq('id', ontologyId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!ontologyId,
  });

  // Fetch linked artifacts via junction table
  const { data: linkedArtifacts } = useQuery({
    queryKey: ['ontology-artifacts', ontologyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('artifact_ontologies')
        .select(`
          artifact_id,
          artifacts (
            id,
            name,
            description
          )
        `)
        .eq('ontology_id', ontologyId);
      if (error) throw error;
      return data?.map(ao => ao.artifacts).filter(Boolean) || [];
    },
    enabled: !!ontologyId,
  });

  // Fetch domain name
  const { data: domain } = useQuery({
    queryKey: ['domain-name', domainId],
    queryFn: async () => {
      if (!domainId) return null;
      const { data, error } = await supabase
        .from('domains')
        .select('name')
        .eq('id', domainId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!domainId,
  });

  // Regenerate ontology mutation
  const regenerateMutation = useMutation({
    mutationFn: async () => {
      if (!ontology || ontology.ontology_type !== 'domain') {
        throw new Error('Перегенерация доступна только для доменных глоссариев');
      }
      
      const conceptCloud = ontology.concept_cloud || [];
      if (conceptCloud.length === 0) {
        throw new Error('Для перегенерации нужны ключевые слова');
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Не авторизован');

      const response = await supabase.functions.invoke('generate-ontology', {
        body: {
          ontologyType: 'domain',
          domainId: ontology.domain_id,
          ontologyId: ontology.id,
          conceptCloud,
        },
      });

      if (response.error) throw response.error;
      return response.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['ontology-detail', ontologyId] });
      queryClient.invalidateQueries({ queryKey: ['domain-ontologies'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      
      const graphInfo = data?.graphAnalysis;
      if (graphInfo && !graphInfo.isConnected) {
        toast.warning('Глоссарий перегенерирован, но граф содержит изолированные узлы', {
          description: `Узлов: ${graphInfo.totalNodes}, Рёбер: ${graphInfo.totalEdges}`,
        });
      } else {
        toast.success('Глоссарий успешно перегенерирован', {
          description: graphInfo ? `Узлов: ${graphInfo.totalNodes}, Рёбер: ${graphInfo.totalEdges}` : undefined,
        });
      }
    },
    onError: (error) => {
      toast.error('Ошибка перегенерации: ' + (error as Error).message);
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('ontologies')
        .delete()
        .eq('id', ontologyId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domain-ontologies'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      // workspace-ontologies already invalidated above
      toast.success('Лупа эксперта удалена');
      onClose();
    },
    onError: (error) => {
      toast.error('Ошибка удаления: ' + (error as Error).message);
    },
  });

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!ontology) {
    return (
      <div className="h-full flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Онтология не найдена</p>
      </div>
    );
  }

  const conceptCloud = ontology.concept_cloud || [];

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
            {domain && (
              <p className="text-xs text-muted-foreground">{domain.name}</p>
            )}
            <div className="flex items-center gap-2">
              <Network className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-semibold">{ontology.name}</h2>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button 
                    variant="outline" 
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setShowDeleteDialog(true)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Удалить лупу эксперта</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4 space-y-6">
        {/* Concept Cloud */}
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Tag className="w-4 h-4" />
              Ключевые слова
              <Badge variant="secondary" className="ml-2">{conceptCloud.length}</Badge>
              {ontology.ontology_type === 'domain' && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto h-7 w-7"
                  onClick={() => setEditDialogOpen(true)}
                  title="Редактировать ключевые слова"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </Button>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="py-2">
            {conceptCloud.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {conceptCloud.map((keyword, index) => (
                  <Badge key={index} variant="outline">
                    {keyword}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Ключевые слова не заданы</p>
            )}
          </CardContent>
        </Card>

        {/* Edit Dialog for domain ontologies */}
        {ontology.ontology_type === 'domain' && (
          <EditConceptCloudDialog
            open={editDialogOpen}
            onOpenChange={setEditDialogOpen}
            ontologyId={ontologyId}
            ontologyName={ontology.name}
            domainId={ontology.domain_id}
            currentKeywords={conceptCloud}
            onUpdated={() => refetch()}
          />
        )}

        {/* Graph */}
        <Card className="flex-1">
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Network className="w-4 h-4" />
              Граф онтологии
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="h-[400px]">
              {ontology.ttl_content ? (
                <OntologyGraph ttlContent={ontology.ttl_content} conceptCloud={conceptCloud} />
              ) : (
                <div className="h-full flex items-center justify-center text-muted-foreground">
                  TTL-контент не сгенерирован
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Linked Artifacts */}
        {linkedArtifacts && linkedArtifacts.length > 0 && (
          <Card>
            <CardHeader className="py-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <FileText className="w-4 h-4" />
                Связанные шаблоны
                <Badge variant="secondary" className="ml-auto">{linkedArtifacts.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Название</TableHead>
                    <TableHead>Описание</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linkedArtifacts.map((artifact: any) => (
                    <TableRow key={artifact.id}>
                      <TableCell className="font-medium">{artifact.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {artifact.description ? (
                          <div className="prose prose-sm dark:prose-invert max-w-none">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {artifact.description}
                            </ReactMarkdown>
                          </div>
                        ) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* Metadata */}
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-medium">Метаданные</CardTitle>
          </CardHeader>
          <CardContent className="py-2 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Сгенерировано</span>
              <span>{new Date(ontology.generated_at).toLocaleString('ru-RU')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Обновлено</span>
              <span>{new Date(ontology.updated_at).toLocaleString('ru-RU')}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить лупу эксперта?</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите удалить «{ontology.name}»? Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteMutation.mutate()}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
