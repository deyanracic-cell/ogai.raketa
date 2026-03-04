import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, Pencil, Trash2, Save, FileBox } from 'lucide-react';

interface ArtifactData {
  id: string;
  name: string;
  description: string | null;
  domain_id: string;
  domains?: { name: string; accounts?: { name: string } };
}

interface Domain {
  id: string;
  name: string;
  accounts?: { name: string };
}

export function ArtifactsManager() {
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ArtifactData | null>(null);
  const [formData, setFormData] = useState({ name: '', description: '', domain_id: '' });

  const { data: artifacts, isLoading } = useQuery({
    queryKey: ['admin-artifacts'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('artifacts')
        .select('*, domains(name, accounts(name))')
        .order('name');
      if (error) throw error;
      return data as ArtifactData[];
    },
  });

  const { data: domains } = useQuery({
    queryKey: ['admin-domains-select'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('domains')
        .select('id, name, accounts(name)')
        .order('name');
      if (error) throw error;
      return data as Domain[];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: { id?: string; name: string; description: string; domain_id: string }) => {
      if (data.id) {
        const { error } = await supabase
          .from('artifacts')
          .update({ name: data.name, description: data.description || null, domain_id: data.domain_id })
          .eq('id', data.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('artifacts').insert({
          name: data.name,
          description: data.description || null,
          domain_id: data.domain_id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-artifacts'] });
      toast.success(editing ? 'Шаблон обновлён' : 'Шаблон создан');
      handleClose();
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('artifacts').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-artifacts'] });
      toast.success('Шаблон удалён');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const handleOpen = (artifact?: ArtifactData) => {
    if (artifact) {
      setEditing(artifact);
      setFormData({
        name: artifact.name,
        description: artifact.description || '',
        domain_id: artifact.domain_id,
      });
    } else {
      setEditing(null);
      setFormData({ name: '', description: '', domain_id: domains?.[0]?.id || '' });
    }
    setIsDialogOpen(true);
  };

  const handleClose = () => {
    setIsDialogOpen(false);
    setEditing(null);
    setFormData({ name: '', description: '', domain_id: '' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.domain_id) {
      toast.error('Заполните название и выберите область знаний');
      return;
    }
    saveMutation.mutate({ id: editing?.id, ...formData });
  };

  const handleDelete = (id: string) => {
    if (confirm('Удалить этот шаблон документа?')) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileBox className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-medium">Шаблоны документов</h3>
        </div>
        <Button size="sm" onClick={() => handleOpen()}>
          <Plus className="h-4 w-4 mr-2" />
          Добавить
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
      ) : artifacts && artifacts.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Название</TableHead>
              <TableHead>Описание</TableHead>
              <TableHead>Область знаний</TableHead>
              <TableHead className="w-[100px]">Действия</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {artifacts.map((artifact) => (
              <TableRow key={artifact.id}>
                <TableCell className="font-medium">{artifact.name}</TableCell>
                <TableCell className="text-muted-foreground max-w-[200px] truncate">
                  {artifact.description || '—'}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {artifact.domains?.name || '—'}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => handleOpen(artifact)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive"
                      onClick={() => handleDelete(artifact.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <div className="text-center py-8 text-muted-foreground">Нет шаблонов</div>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Редактировать шаблон' : 'Новый шаблон документа'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="artifact-name">Название</Label>
              <Input
                id="artifact-name"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Требования к продукту"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="artifact-description">Описание (Markdown)</Label>
              <Textarea
                id="artifact-description"
                value={formData.description}
                onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="## Структура документа..."
                rows={6}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label>Область знаний</Label>
              <Select
                value={formData.domain_id}
                onValueChange={(value) => setFormData((prev) => ({ ...prev, domain_id: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Выберите область знаний" />
                </SelectTrigger>
                <SelectContent>
                  {domains?.map((domain) => (
                    <SelectItem key={domain.id} value={domain.id}>
                      {domain.name} ({domain.accounts?.name})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleClose}>
                Отмена
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                <Save className="h-4 w-4 mr-2" />
                Сохранить
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
