import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { Textarea } from '@/components/ui/textarea';
import { Plus, Settings, Trash2, Save, FolderOpen } from 'lucide-react';

interface Domain {
  id: string;
  name: string;
  account_id: string;
  accounts?: { name: string };
}

interface Account {
  id: string;
  name: string;
}

export function DomainsManager() {
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Domain | null>(null);
  const [formData, setFormData] = useState({ name: '', description: '', account_id: '' });

  const { data: domains, isLoading } = useQuery({
    queryKey: ['admin-domains'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('domains')
        .select('*, accounts(name)')
        .order('name');
      if (error) throw error;
      return data as Domain[];
    },
  });

  const { data: accounts } = useQuery({
    queryKey: ['admin-accounts-select'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('accounts')
        .select('id, name')
        .order('name');
      if (error) throw error;
      return data as Account[];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: { id?: string; name: string; description?: string | null; account_id: string }) => {
      if (data.id) {
        const { error } = await supabase
          .from('domains')
          .update({ name: data.name, description: data.description ?? null, account_id: data.account_id })
          .eq('id', data.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('domains').insert({
          name: data.name,
          description: data.description ?? null,
          account_id: data.account_id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-domains'] });
      toast.success(editing ? 'Область знаний обновлена' : 'Область знаний создана');
      handleClose();
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('domains').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-domains'] });
      toast.success('Область знаний удалена');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const handleOpen = (domain?: Domain) => {
    if (domain) {
      setEditing(domain);
      setFormData({ name: domain.name, description: (domain as any).description || '', account_id: domain.account_id });
    } else {
      setEditing(null);
      setFormData({ name: '', description: '', account_id: accounts?.[0]?.id || '' });
    }
    setIsDialogOpen(true);
  };

  const handleClose = () => {
    setIsDialogOpen(false);
    setEditing(null);
    setFormData({ name: '', description: '', account_id: '' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.account_id) {
      toast.error('Заполните обязательные поля');
      return;
    }
    saveMutation.mutate({ id: editing?.id, name: formData.name, description: formData.description || null, account_id: formData.account_id });
  };

  const handleDelete = (id: string) => {
    if (confirm('Удалить эту область знаний?')) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-medium">Области знаний</h3>
        </div>
        <Button size="sm" onClick={() => handleOpen()}>
          <Plus className="h-4 w-4 mr-2" />
          Добавить
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
      ) : domains && domains.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Название</TableHead>
              <TableHead>Организация</TableHead>
              <TableHead className="w-[100px]">Действия</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {domains.map((domain) => (
              <TableRow key={domain.id}>
                <TableCell className="font-medium">{domain.name}</TableCell>
                <TableCell className="text-muted-foreground">
                  {domain.accounts?.name || '—'}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => handleOpen(domain)} title="Настройка">
                      <Settings className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive"
                      onClick={() => handleDelete(domain.id)}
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
        <div className="text-center py-8 text-muted-foreground">Нет областей знаний</div>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Настройка области знаний' : 'Новая область знаний'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="domain-name">Название</Label>
              <Input
                id="domain-name"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Engineering"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="domain-description">Описание</Label>
              <Textarea
                id="domain-description"
                value={formData.description}
                onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Описание области знаний"
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label>Организация</Label>
              <Select
                value={formData.account_id}
                onValueChange={(value) => setFormData((prev) => ({ ...prev, account_id: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Выберите организацию" />
                </SelectTrigger>
                <SelectContent>
                  {accounts?.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.name}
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
