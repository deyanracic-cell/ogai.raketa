import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Save, AlertTriangle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { LLM_MODELS } from '@/pages/Admin';

interface ModelPricing {
  id: string;
  model_id: string;
  display_name: string;
  input_price_per_million: number;
  output_price_per_million: number;
}

interface PromptEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  promptName: string;
}

export function PromptEditorDialog({ open, onOpenChange, promptName }: PromptEditorDialogProps) {
  const queryClient = useQueryClient();
  const [content, setContent] = useState('');
  const [model, setModel] = useState('google/gemini-3-flash-preview');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newInputPrice, setNewInputPrice] = useState('');
  const [newOutputPrice, setNewOutputPrice] = useState('');

  const { data: pricing } = useQuery({
    queryKey: ['model-pricing'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('model_pricing')
        .select('id, model_id, display_name, input_price_per_million, output_price_per_million');
      if (error) throw error;
      return data as ModelPricing[];
    },
  });

  const pricingMap = new Map(pricing?.map(p => [p.model_id, p]) || []);
  const selectedPricing = pricingMap.get(model);

  useEffect(() => {
    if (open && promptName) {
      loadPrompt();
    }
  }, [open, promptName]);

  // Reset price inputs when model changes
  useEffect(() => {
    setNewInputPrice('');
    setNewOutputPrice('');
  }, [model]);

  const loadPrompt = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('prompts')
        .select('content, model')
        .eq('name', promptName)
        .single();

      if (error) throw error;
      setContent(data.content);
      setModel(data.model || 'google/gemini-3-flash-preview');
    } catch (error) {
      console.error('Error loading prompt:', error);
      toast.error('Не удалось загрузить промпт');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    // If model has no pricing, require admin to enter it
    if (!selectedPricing) {
      const inputPrice = parseFloat(newInputPrice);
      const outputPrice = parseFloat(newOutputPrice);
      if (isNaN(inputPrice) || isNaN(outputPrice) || inputPrice < 0 || outputPrice < 0) {
        toast.error('Введите корректные цены для новой модели');
        return;
      }
      // Create pricing entry
      const modelLabel = LLM_MODELS.find(m => m.value === model)?.label || model;
      const { error: pricingError } = await supabase
        .from('model_pricing')
        .insert({
          model_id: model,
          display_name: modelLabel,
          input_price_per_million: inputPrice,
          output_price_per_million: outputPrice,
        });
      if (pricingError) {
        toast.error('Не удалось сохранить цену модели');
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['model-pricing'] });
    }

    setIsSaving(true);
    try {
      const { error } = await supabase
        .from('prompts')
        .update({ content, model, updated_at: new Date().toISOString() })
        .eq('name', promptName);

      if (error) throw error;
      toast.success('Промпт сохранён');
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving prompt:', error);
      toast.error('Не удалось сохранить промпт');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Настройка промпта: {promptName}</DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <Label>Модель LLM</Label>
              <Select value={model} onValueChange={setModel}>
                <SelectTrigger>
                  <SelectValue placeholder="Выберите модель" />
                </SelectTrigger>
                <SelectContent>
                  {LLM_MODELS.map((m) => {
                    const p = pricingMap.get(m.value);
                    return (
                      <SelectItem key={m.value} value={m.value}>
                        <div className="flex items-center justify-between w-full gap-4">
                          <span>{m.label}</span>
                          {p ? (
                            <span className="text-xs text-muted-foreground ml-2">
                              ${p.input_price_per_million} / ${p.output_price_per_million}
                            </span>
                          ) : (
                            <span className="text-xs text-destructive ml-2">нет цены</span>
                          )}
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>

              {/* Show current pricing or input for new pricing */}
              {selectedPricing ? (
                <p className="text-xs text-muted-foreground">
                  Input: ${selectedPricing.input_price_per_million}/1M · Output: ${selectedPricing.output_price_per_million}/1M
                </p>
              ) : (
                <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/5 space-y-2">
                  <div className="flex items-center gap-2 text-sm text-destructive">
                    <AlertTriangle className="w-4 h-4" />
                    Для этой модели нет цены. Введите стоимость за 1M токенов:
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-1 space-y-1">
                      <Label className="text-xs">Input ($/1M)</Label>
                      <Input
                        type="number"
                        step="0.001"
                        placeholder="0.15"
                        value={newInputPrice}
                        onChange={(e) => setNewInputPrice(e.target.value)}
                      />
                    </div>
                    <div className="flex-1 space-y-1">
                      <Label className="text-xs">Output ($/1M)</Label>
                      <Input
                        type="number"
                        step="0.001"
                        placeholder="0.60"
                        value={newOutputPrice}
                        onChange={(e) => setNewOutputPrice(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="flex-1 min-h-0 font-mono text-sm resize-none"
              placeholder="Содержимое промпта..."
            />
            
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Отмена
              </Button>
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                ) : (
                  <Save className="w-4 h-4 mr-2" />
                )}
                Сохранить
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
