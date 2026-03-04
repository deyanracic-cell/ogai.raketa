import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Activity, ChevronLeft, ChevronRight, Eye, AlertTriangle, CheckCircle2, MessageSquare, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import ReactMarkdown from 'react-markdown';

interface LogEntry {
  id: string;
  user_id: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number | null;
  cost_credits: number;
  status: string;
  error_message: string | null;
  response_time_ms: number | null;
  session_id: string | null;
  step_id: string | null;
  created_at: string;
}

const PAGE_SIZE = 50;

export function LLMLogsViewer() {
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [searchUserId, setSearchUserId] = useState('');
  const [selectedLog, setSelectedLog] = useState<LogEntry | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-llm-logs', page, statusFilter, modelFilter, searchUserId],
    queryFn: async () => {
      let query = supabase
        .from('ai_request_logs')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }
      if (modelFilter !== 'all') {
        query = query.eq('model', modelFilter);
      }
      if (searchUserId.trim()) {
        query = query.eq('user_id', searchUserId.trim());
      }

      const { data, error, count } = await query;
      if (error) throw error;
      return { logs: data as LogEntry[], total: count ?? 0 };
    },
  });

  // Fetch unique models for filter
  const { data: models } = useQuery({
    queryKey: ['admin-llm-log-models'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ai_request_logs')
        .select('model')
        .limit(1000);
      if (error) throw error;
      return [...new Set(data.map(d => d.model))].sort();
    },
  });

  // Fetch emails for displayed user_ids
  const userIds = [...new Set(data?.logs?.map(l => l.user_id) ?? [])];
  const { data: userEmails } = useQuery({
    queryKey: ['admin-llm-log-emails', userIds],
    queryFn: async () => {
      if (userIds.length === 0) return {};
      const { data, error } = await supabase.rpc('get_emails_by_user_ids', { _user_ids: userIds });
      if (error) throw error;
      return Object.fromEntries((data || []).map((r: any) => [r.user_id, r.email]));
    },
    enabled: userIds.length > 0,
  });

  const logs = data?.logs ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);

  const formatMs = (ms: number | null) => ms != null ? `${ms}ms` : '—';
  const formatTokens = (n: number) => n.toLocaleString('ru-RU');

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="h-5 w-5" />
          Логи запросов к LLM
        </CardTitle>
        <CardDescription>
          Всего записей: {total.toLocaleString('ru-RU')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-end">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Статус</label>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(0); }}>
              <SelectTrigger className="w-[140px] h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все</SelectItem>
                <SelectItem value="success">Успех</SelectItem>
                <SelectItem value="error">Ошибка</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Модель</label>
            <Select value={modelFilter} onValueChange={(v) => { setModelFilter(v); setPage(0); }}>
              <SelectTrigger className="w-[240px] h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все модели</SelectItem>
                {models?.map(m => (
                  <SelectItem key={m} value={m}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">User ID</label>
            <div className="flex items-center gap-1">
              <Input
                value={searchUserId}
                onChange={(e) => setSearchUserId(e.target.value)}
                placeholder="UUID пользователя"
                className="w-[280px] h-8 text-sm font-mono"
              />
              <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => { setSearchUserId(''); setPage(0); }}>
                ×
              </Button>
            </div>
          </div>
        </div>

        {/* Table */}
        {isLoading ? (
          <div className="text-center py-8 text-muted-foreground text-sm">Загрузка…</div>
        ) : logs.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">Нет записей</div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Дата</TableHead>
                  <TableHead className="text-xs">Пользователь</TableHead>
                  <TableHead className="text-xs">Модель</TableHead>
                  <TableHead className="text-xs text-right">In</TableHead>
                  <TableHead className="text-xs text-right">Out</TableHead>
                  <TableHead className="text-xs text-right">Время</TableHead>
                  <TableHead className="text-xs text-right">Кредиты</TableHead>
                  <TableHead className="text-xs">Статус</TableHead>
                  <TableHead className="text-xs w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id} className={log.status === 'error' ? 'bg-destructive/5' : ''}>
                    <TableCell className="text-xs whitespace-nowrap">
                      {format(new Date(log.created_at), 'dd.MM.yy HH:mm:ss')}
                    </TableCell>
                    <TableCell className="text-xs font-mono max-w-[160px] truncate" title={log.user_id}>
                      {userEmails?.[log.user_id] || log.user_id.slice(0, 8) + '…'}
                    </TableCell>
                    <TableCell className="text-xs font-mono max-w-[140px] truncate" title={log.model}>
                      {log.model.split('/').pop()}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums">{formatTokens(log.input_tokens)}</TableCell>
                    <TableCell className="text-xs text-right tabular-nums">{formatTokens(log.output_tokens)}</TableCell>
                    <TableCell className="text-xs text-right tabular-nums">{formatMs(log.response_time_ms)}</TableCell>
                    <TableCell className="text-xs text-right tabular-nums">{Number(log.cost_credits).toFixed(4)}</TableCell>
                    <TableCell>
                      {log.status === 'success' ? (
                        <Badge variant="outline" className="text-xs gap-1 text-green-600 border-green-200">
                          <CheckCircle2 className="h-3 w-3" /> OK
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="text-xs gap-1">
                          <AlertTriangle className="h-3 w-3" /> Err
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => setSelectedLog(log)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-muted-foreground">
              Стр. {page + 1} из {totalPages}
            </p>
            <div className="flex gap-1">
              <Button size="sm" variant="outline" className="h-7 px-2" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="outline" className="h-7 px-2" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>

      {/* Detail Dialog */}
      <Dialog open={!!selectedLog} onOpenChange={() => setSelectedLog(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="text-sm">Детали запроса</DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <Tabs defaultValue={selectedLog.session_id ? 'messages' : 'meta'}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="meta">Метаданные</TabsTrigger>
                <TabsTrigger value="messages" disabled={!selectedLog.session_id}>
                  <MessageSquare className="h-3.5 w-3.5 mr-1" />
                  Переписка
                </TabsTrigger>
              </TabsList>

              <TabsContent value="meta">
                <ScrollArea className="max-h-[60vh]">
                  <div className="space-y-3 text-sm py-2">
                    <Row label="ID" value={selectedLog.id} mono />
                    <Row label="Дата" value={format(new Date(selectedLog.created_at), 'dd.MM.yyyy HH:mm:ss')} />
                    <Row label="Пользователь" value={userEmails?.[selectedLog.user_id] || selectedLog.user_id} mono />
                    <Row label="User ID" value={selectedLog.user_id} mono />
                    <Row label="Модель" value={selectedLog.model} mono />
                    <Row label="Статус" value={selectedLog.status} />
                    <Row label="Input токены" value={formatTokens(selectedLog.input_tokens)} />
                    <Row label="Output токены" value={formatTokens(selectedLog.output_tokens)} />
                    <Row label="Всего токенов" value={selectedLog.total_tokens != null ? formatTokens(selectedLog.total_tokens) : '—'} />
                    <Row label="Время ответа" value={formatMs(selectedLog.response_time_ms)} />
                    <Row label="Кредиты" value={Number(selectedLog.cost_credits).toFixed(6)} />
                    <Row label="Session ID" value={selectedLog.session_id || '—'} mono />
                    <Row label="Step ID" value={selectedLog.step_id || '—'} mono />
                    {selectedLog.error_message && (
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Ошибка</p>
                        <p className="text-xs font-mono bg-destructive/10 text-destructive p-2 rounded whitespace-pre-wrap break-all">
                          {selectedLog.error_message}
                        </p>
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </TabsContent>

              <TabsContent value="messages">
                {selectedLog.session_id ? (
                  <SessionMessages sessionId={selectedLog.session_id} />
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-8">Нет привязанной сессии</p>
                )}
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function SessionMessages({ sessionId }: { sessionId: string }) {
  const { data: messages, isLoading } = useQuery({
    queryKey: ['admin-session-messages', sessionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('id, role, content, created_at')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!messages || messages.length === 0) {
    return <p className="text-sm text-muted-foreground text-center py-8">Нет сообщений</p>;
  }

  return (
    <ScrollArea className="max-h-[60vh]">
      <div className="space-y-3 py-2">
        {messages.map((msg, i) => {
          // Parse file attachments from hidden metadata
          const filesMatch = msg.content.match(/<!--files:(.+?)-->/);
          const files = filesMatch ? filesMatch[1].split(',') : [];
          const cleanContent = msg.content.replace(/<!--files:.+?-->/, '').trim();

          return (
            <div key={msg.id}>
              {i > 0 && <Separator className="mb-3" />}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={msg.role === 'user' ? 'default' : msg.role === 'system' ? 'secondary' : 'outline'}
                    className="text-[10px] uppercase tracking-wider"
                  >
                    {msg.role}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {format(new Date(msg.created_at), 'HH:mm:ss')}
                  </span>
                </div>
                {files.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {files.map((f, j) => (
                      <Badge key={j} variant="outline" className="text-[10px]">📎 {f}</Badge>
                    ))}
                  </div>
                )}
                <div className="text-xs prose prose-sm dark:prose-invert max-w-none [&_pre]:max-h-40 [&_pre]:overflow-auto [&_pre]:text-[10px]">
                  <ReactMarkdown>{cleanContent}</ReactMarkdown>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </ScrollArea>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <span className="text-xs text-muted-foreground w-28 shrink-0">{label}</span>
      <span className={`text-xs break-all ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  );
}
