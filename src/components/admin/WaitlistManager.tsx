import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Trash2, ClipboardList, CheckCircle, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

const TYPE_LABELS: Record<string, string> = {
  legal_partner: 'Юрлицо (Партнёр)',
  legal_user: 'Юрлицо (Пользователь)',
  individual: 'Физлицо',
};

interface WaitlistEntry {
  id: string;
  email: string;
  registration_type: string;
  comment: string | null;
  created_at: string;
}

export function WaitlistManager() {
  const queryClient = useQueryClient();

  const { data: entries, isLoading } = useQuery({
    queryKey: ['waitlist'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('waitlist')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as WaitlistEntry[];
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('waitlist').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
      toast.success('Заявка удалена');
    },
    onError: (err) => toast.error('Ошибка: ' + (err as Error).message),
  });

  const approveMutation = useMutation({
    mutationFn: async (entry: WaitlistEntry) => {
      const { data, error } = await supabase.functions.invoke('approve-waitlist', {
        body: { waitlistId: entry.id, email: entry.email },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
      toast.success('Заявка одобрена, приглашение отправлено');
    },
    onError: (err) => toast.error('Ошибка: ' + (err as Error).message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5" />
          Wait list
        </CardTitle>
        <CardDescription>
          Заявки на регистрацию ({entries?.length ?? 0})
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
        ) : entries && entries.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Тип</TableHead>
                <TableHead>Комментарий</TableHead>
                <TableHead>Дата</TableHead>
                <TableHead className="w-[100px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="font-medium">{entry.email}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {TYPE_LABELS[entry.registration_type] ?? entry.registration_type}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground max-w-[300px] truncate">
                    {entry.comment || '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                    {format(new Date(entry.created_at), 'dd.MM.yyyy HH:mm')}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-primary hover:text-primary"
                        onClick={() => {
                          if (confirm(`Одобрить заявку и отправить приглашение на ${entry.email}?`)) {
                            approveMutation.mutate(entry);
                          }
                        }}
                        disabled={approveMutation.isPending}
                        title="Одобрить и отправить приглашение"
                      >
                        {approveMutation.isPending && approveMutation.variables?.id === entry.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          if (confirm('Удалить заявку?')) deleteMutation.mutate(entry.id);
                        }}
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
          <div className="text-center py-8 text-muted-foreground">
            Заявок пока нет
          </div>
        )}
      </CardContent>
    </Card>
  );
}
