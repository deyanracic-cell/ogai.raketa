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
import { Loader2, X, Plus, RefreshCw } from 'lucide-react';

interface EditConceptCloudDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ontologyId: string;
  ontologyName: string;
  domainId: string;
  currentKeywords: string[];
  onUpdated?: () => void;
}

export function EditConceptCloudDialog({
  open,
  onOpenChange,
  ontologyId,
  ontologyName,
  domainId,
  currentKeywords,
  onUpdated,
}: EditConceptCloudDialogProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(ontologyName);
  const [keywordInput, setKeywordInput] = useState('');
  const [keywords, setKeywords] = useState<string[]>(currentKeywords);
  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Введите название лупы');
      if (keywords.length === 0) throw new Error('Добавьте хотя бы одно ключевое слово');

      const hasKeywordsChanged = JSON.stringify([...keywords].sort()) !== JSON.stringify([...currentKeywords].sort());

      // Update name and concept cloud
      const { error: updateError } = await supabase
        .from('ontologies')
        .update({
          name: name.trim(),
          concept_cloud: keywords,
          updated_at: new Date().toISOString(),
        })
        .eq('id', ontologyId);

      if (updateError) throw updateError;

      // Auto-regenerate only when keywords changed
      if (hasKeywordsChanged) {
        const { error: regenError } = await supabase.functions.invoke('generate-ontology', {
          body: {
            ontologyType: 'domain',
            domainId,
            ontologyId,
            conceptCloud: keywords,
          },
        });

        if (regenError) throw regenError;
      }

      return hasKeywordsChanged;
    },
    onSuccess: (keywordsChanged) => {
      queryClient.invalidateQueries({ queryKey: ['ontology-detail', ontologyId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      toast.success(keywordsChanged 
        ? 'Лупа обновлена, граф перегенерирован' 
        : 'Лупа обновлена'
      );
      handleClose();
      onUpdated?.();
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const handleClose = () => {
    setName(ontologyName);
    setKeywordInput('');
    setKeywords(currentKeywords);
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

  const hasNameChanged = name.trim() !== ontologyName;
  const hasKeywordsChanged = JSON.stringify([...keywords].sort()) !== JSON.stringify([...currentKeywords].sort());
  const hasChanges = hasNameChanged || hasKeywordsChanged;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Редактирование лупы эксперта
          </DialogTitle>
          <DialogDescription>
            Измените название и ключевые слова лупы эксперта
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Name input */}
          <div className="space-y-2">
            <Label htmlFor="ontology-name">Название</Label>
            <Input
              id="ontology-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Название глоссария"
            />
          </div>

          {/* Keywords input */}
          <div className="space-y-2">
            <Label>Ключевые слова</Label>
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
            
            {keywords.length > 0 ? (
              <div className="flex flex-wrap gap-2 mt-2 max-h-40 overflow-auto">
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
            ) : (
              <p className="text-sm text-destructive">Добавьте хотя бы одно ключевое слово</p>
            )}
          </div>

          {/* Info about auto-regeneration */}
          {JSON.stringify([...keywords].sort()) !== JSON.stringify([...currentKeywords].sort()) && (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              Граф будет автоматически перегенерирован после сохранения
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Отмена
          </Button>
          <Button 
            onClick={() => updateMutation.mutate()}
            disabled={updateMutation.isPending || !name.trim() || keywords.length === 0 || !hasChanges}
          >
            {updateMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
