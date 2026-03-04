import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Folder, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  domains: { id: string; name: string }[];
  defaultDomainId?: string;
  onProjectCreated?: () => void;
}

export function CreateProjectDialog({ open, onOpenChange, domains, defaultDomainId, onProjectCreated }: CreateProjectDialogProps) {
  const [name, setName] = useState('');
  const [domainId, setDomainId] = useState(defaultDomainId || '');
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (open) {
      setName('');
      setDomainId(defaultDomainId || '');
    }
  }, [open, defaultDomainId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !domainId) return;

    setIsLoading(true);

    const { error } = await supabase.from('projects').insert({
      name: name.trim(),
      domain_id: domainId,
    });

    setIsLoading(false);

    if (error) {
      toast({ title: 'Ошибка', description: error.message, variant: 'destructive' });
      return;
    }

    toast({ title: 'Проект создан' });
    setName('');
    setDomainId(defaultDomainId || '');
    onOpenChange(false);
    onProjectCreated?.();
  };

  const hasDomainPreset = !!defaultDomainId;
  const domainName = hasDomainPreset ? domains.find(d => d.id === defaultDomainId)?.name : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Folder className="w-5 h-5 text-primary" />
            Новый проект
          </DialogTitle>
        </DialogHeader>
        {hasDomainPreset && domainName && (
          <p className="text-sm text-muted-foreground">
            Область знаний: <span className="font-medium text-foreground">{domainName}</span>
          </p>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Название</Label>
            <Input
              placeholder="Название проекта"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isLoading}
              autoFocus
            />
          </div>
          {!hasDomainPreset && (
            <div className="space-y-2">
              <Label>Область знаний</Label>
              <Select value={domainId} onValueChange={setDomainId} disabled={isLoading}>
                <SelectTrigger>
                  <SelectValue placeholder="Выберите область" />
                </SelectTrigger>
                <SelectContent>
                  {domains.map(d => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button type="submit" className="w-full" disabled={isLoading || !name.trim() || !domainId}>
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Создать'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
