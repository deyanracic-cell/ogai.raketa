import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Loader2, X, Plus, Network } from 'lucide-react';

interface CreateDomainOntologyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  domainId: string;
  domainName: string;
  onCreated?: () => void;
}

export function CreateDomainOntologyDialog({
  open,
  onOpenChange,
  domainId,
  domainName,
  onCreated,
}: CreateDomainOntologyDialogProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keywords, setKeywords] = useState<string[]>([]);

  const [isGenerating, setIsGenerating] = useState(false);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Название обязательно');
      if (keywords.length === 0) throw new Error('Добавьте хотя бы одно ключевое слово');

      const { data, error } = await supabase
        .from('ontologies')
        .insert({
          domain_id: domainId,
          name: name.trim(),
          concept_cloud: keywords,
          ontology_type: 'domain',
          artifact_id: null,
          tool_type_id: null,
        })
        .select('id')
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      toast.success('Глоссарий создан');
      handleClose();
      onCreated?.();

      // Trigger background ontology graph generation
      if (data?.id) {
        triggerOntologyGeneration(data.id);
      }
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const triggerOntologyGeneration = async (ontologyId: string) => {
    setIsGenerating(true);
    const toastId = toast.loading('Генерируем граф онтологии...');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-ontology`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({
            ontologyType: 'domain',
            domainId,
            ontologyId,
            conceptCloud: keywords,
          }),
        }
      );
      const result = await resp.json();
      if (result.success) {
        toast.success('Граф онтологии сгенерирован', { id: toastId });
        queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      } else {
        toast.error(result.error || 'Ошибка генерации графа', { id: toastId });
      }
    } catch (err) {
      console.error('Ontology generation error:', err);
      toast.error('Ошибка генерации графа', { id: toastId });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClose = () => {
    setName('');
    setKeywordInput('');
    setKeywords([]);
    onOpenChange(false);
  };

  const addKeyword = () => {
    const parts = keywordInput.split(/[,;|]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    const unique = parts.filter(p => !keywords.includes(p));
    if (unique.length > 0) {
      setKeywords([...keywords, ...unique]);
    }
    setKeywordInput('');
  };

  const removeKeyword = (keyword: string) => {
    setKeywords(keywords.filter(k => k !== keyword));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addKeyword();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Network className="w-5 h-5 text-primary" />
            Новый глоссарий
          </DialogTitle>
          <DialogDescription>
            Создайте «линзу» для экспертного взгляда на данные в «{domainName}»
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Name */}
          <div className="space-y-2">
            <Label htmlFor="ontology-name">Название</Label>
            <Input
              id="ontology-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="например: Финансовый анализ"
              autoFocus
            />
          </div>

          {/* Keywords */}
          <div className="space-y-2">
            <Label>Ключевые слова (облако тегов)</Label>
            <div className="flex gap-2">
              <Input
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Введите слово и нажмите Enter"
                className="flex-1"
              />
              <Button 
                type="button" 
                variant="outline" 
                size="icon"
                onClick={addKeyword}
                disabled={!keywordInput.trim()}
              >
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            
            {keywords.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {keywords.map((keyword) => (
                  <Badge 
                    key={keyword} 
                    variant="secondary"
                    className="flex items-center gap-1 pr-1"
                  >
                    {keyword}
                    <button
                      type="button"
                      onClick={() => removeKeyword(keyword)}
                      className="ml-1 hover:bg-muted rounded p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
            
            <p className="text-xs text-muted-foreground">
              Ключевые слова определяют семантический контекст онтологии
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Отмена
          </Button>
          <Button 
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending || !name.trim() || keywords.length === 0}
          >
            {createMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Создать
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
