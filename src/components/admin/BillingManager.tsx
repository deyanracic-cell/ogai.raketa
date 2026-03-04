import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { DollarSign, Users, BarChart3, Settings, Save, Loader2, List, Coins, Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';

interface ModelPricing {
  id: string;
  model_id: string;
  display_name: string;
  input_price_per_million: number;
  output_price_per_million: number;
  currency: string;
  is_active: boolean;
}

interface AIRequestLog {
  id: string;
  user_id: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_credits: number;
  response_time_ms: number | null;
  status: string;
  created_at: string;
  error_message: string | null;
}

export function BillingManager() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [dateRange, setDateRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [topUpUserId, setTopUpUserId] = useState('');
  const [topUpAmount, setTopUpAmount] = useState('');

  // Fetch user balances
  const { data: userBalances, isLoading: balancesLoading } = useQuery({
    queryKey: ['user-balances'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_balances')
        .select('*')
        .order('token_balance', { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: isAdmin,
  });

  // Top up mutation
  const topUpMutation = useMutation({
    mutationFn: async ({ userId, amount }: { userId: string; amount: number }) => {
      const { data: current } = await supabase
        .from('user_balances')
        .select('token_balance')
        .eq('user_id', userId)
        .single();
      
      const newBalance = (current?.token_balance ?? 0) + amount;
      
      const { error } = await supabase
        .from('user_balances')
        .update({ token_balance: newBalance })
        .eq('user_id', userId);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-balances'] });
      toast.success('Баланс пополнен');
      setTopUpUserId('');
      setTopUpAmount('');
    },
    onError: (e) => toast.error('Ошибка: ' + (e as Error).message),
  });

  // Fetch user emails (admin only)
  const { data: userEmails } = useQuery({
    queryKey: ['user-emails'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_user_emails');
      if (error) throw error;
      const map: Record<string, string> = {};
      (data as { user_id: string; email: string }[])?.forEach(u => { map[u.user_id] = u.email; });
      return map;
    },
    enabled: isAdmin,
  });

  // Fetch model pricing
  const { data: pricing, isLoading: pricingLoading } = useQuery({
    queryKey: ['model-pricing'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('model_pricing')
        .select('*')
        .order('model_id');
      if (error) throw error;
      return data as ModelPricing[];
    },
  });

  // Fetch AI request logs
  const { data: logs, isLoading: logsLoading } = useQuery({
    queryKey: ['ai-request-logs', dateRange],
    queryFn: async () => {
      let query = supabase
        .from('ai_request_logs')
        .select('*')
        .order('created_at', { ascending: false });

      if (dateRange !== 'all') {
        const days = dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : 90;
        const since = new Date();
        since.setDate(since.getDate() - days);
        query = query.gte('created_at', since.toISOString());
      }

      const { data, error } = await query.limit(5000);
      if (error) throw error;
      return data as AIRequestLog[];
    },
  });

  // Build pricing map
  const pricingMap = useMemo(() => {
    const map: Record<string, ModelPricing> = {};
    pricing?.forEach(p => { map[p.model_id] = p; });
    return map;
  }, [pricing]);

  // Calculate cost using pricing table
  const calcCost = (log: AIRequestLog) => {
    const p = pricingMap[log.model];
    if (!p) return log.cost_credits; // fallback
    return (log.input_tokens * p.input_price_per_million + log.output_tokens * p.output_price_per_million) / 1_000_000;
  };

  // Aggregate by user
  const userStats = useMemo(() => {
    if (!logs) return [];
    const map: Record<string, {
      userId: string;
      totalRequests: number;
      totalInputTokens: number;
      totalOutputTokens: number;
      totalCost: number;
      byModel: Record<string, { requests: number; inputTokens: number; outputTokens: number; cost: number }>;
      errors: number;
    }> = {};

    for (const log of logs) {
      if (!map[log.user_id]) {
        map[log.user_id] = {
          userId: log.user_id,
          totalRequests: 0,
          totalInputTokens: 0,
          totalOutputTokens: 0,
          totalCost: 0,
          byModel: {},
          errors: 0,
        };
      }
      const u = map[log.user_id];
      u.totalRequests++;
      u.totalInputTokens += log.input_tokens;
      u.totalOutputTokens += log.output_tokens;
      const cost = calcCost(log);
      u.totalCost += cost;
      if (log.status !== 'success') u.errors++;

      if (!u.byModel[log.model]) {
        u.byModel[log.model] = { requests: 0, inputTokens: 0, outputTokens: 0, cost: 0 };
      }
      const m = u.byModel[log.model];
      m.requests++;
      m.inputTokens += log.input_tokens;
      m.outputTokens += log.output_tokens;
      m.cost += cost;
    }

    return Object.values(map).sort((a, b) => b.totalCost - a.totalCost);
  }, [logs, pricingMap]);

  // Totals
  const totals = useMemo(() => {
    return userStats.reduce((acc, u) => ({
      requests: acc.requests + u.totalRequests,
      inputTokens: acc.inputTokens + u.totalInputTokens,
      outputTokens: acc.outputTokens + u.totalOutputTokens,
      cost: acc.cost + u.totalCost,
      errors: acc.errors + u.errors,
    }), { requests: 0, inputTokens: 0, outputTokens: 0, cost: 0, errors: 0 });
  }, [userStats]);

  const formatTokens = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  };

  const formatCost = (n: number) => `$${n.toFixed(4)}`;

  return (
    <div className="space-y-6">
      {/* User Balance Management */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Coins className="h-5 w-5" />
            Балансы пользователей
          </CardTitle>
          <CardDescription>Управление токенами пользователей</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Top-up form */}
          <div className="flex items-end gap-3 p-3 bg-muted/50 rounded-lg">
            <div className="flex-1 space-y-1">
              <Label className="text-xs">Пользователь</Label>
              <Select value={topUpUserId} onValueChange={setTopUpUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="Выберите пользователя" />
                </SelectTrigger>
                <SelectContent>
                  {userBalances?.map(ub => (
                    <SelectItem key={ub.user_id} value={ub.user_id}>
                      {userEmails?.[ub.user_id] || ub.user_id.slice(0, 8)} — {ub.token_balance.toLocaleString()} токенов
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-40 space-y-1">
              <Label className="text-xs">Кол-во токенов</Label>
              <Input
                type="number"
                placeholder="100000"
                value={topUpAmount}
                onChange={e => setTopUpAmount(e.target.value)}
              />
            </div>
            <Button
              size="sm"
              disabled={!topUpUserId || !topUpAmount || topUpMutation.isPending}
              onClick={() => topUpMutation.mutate({ userId: topUpUserId, amount: parseInt(topUpAmount) })}
            >
              <Plus className="h-4 w-4 mr-1" />
              Пополнить
            </Button>
          </div>

          {/* Balances table */}
          {balancesLoading ? (
            <div className="text-center py-4 text-muted-foreground">Загрузка...</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Пользователь</TableHead>
                  <TableHead className="text-right">Баланс токенов</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {userBalances?.map(ub => (
                  <TableRow key={ub.id}>
                    <TableCell>{userEmails?.[ub.user_id] || ub.user_id.slice(0, 8)}</TableCell>
                    <TableCell className="text-right font-mono">
                      {ub.token_balance.toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Всего запросов</CardDescription>
            <CardTitle className="text-2xl">{totals.requests.toLocaleString()}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Input токены</CardDescription>
            <CardTitle className="text-2xl">{formatTokens(totals.inputTokens)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Output токены</CardDescription>
            <CardTitle className="text-2xl">{formatTokens(totals.outputTokens)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Общая стоимость</CardDescription>
            <CardTitle className="text-2xl text-primary">{formatCost(totals.cost)}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-4">
        <Select value={dateRange} onValueChange={(v) => setDateRange(v as typeof dateRange)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7d">Последние 7 дней</SelectItem>
            <SelectItem value="30d">Последние 30 дней</SelectItem>
            <SelectItem value="90d">Последние 90 дней</SelectItem>
            <SelectItem value="all">Все время</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users" className="flex items-center gap-1">
            <Users className="w-4 h-4" />
            По пользователям
          </TabsTrigger>
          <TabsTrigger value="logs" className="flex items-center gap-1">
            <List className="w-4 h-4" />
            Все логи
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="pricing" className="flex items-center gap-1">
              <Settings className="w-4 h-4" />
              Тарифы моделей
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="users" className="space-y-4">
          {logsLoading ? (
            <div className="text-center py-8 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
              Загрузка...
            </div>
          ) : userStats.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">Нет данных за выбранный период</div>
          ) : (
            <Accordion type="multiple" className="space-y-2">
              {userStats.map((user) => (
                <AccordionItem key={user.userId} value={user.userId} className="border rounded-lg">
                  <AccordionTrigger className="px-4 py-3 hover:no-underline">
                    <div className="flex items-center justify-between w-full mr-4">
                      <div className="flex items-center gap-3">
                        <Users className="w-4 h-4 text-muted-foreground" />
                        <span className="text-sm">{userEmails?.[user.userId] || user.userId.substring(0, 8) + '...'}</span>
                      </div>
                      <div className="flex items-center gap-6 text-sm">
                        <span className="text-muted-foreground">{user.totalRequests} запросов</span>
                        <span className="text-muted-foreground">{formatTokens(user.totalInputTokens + user.totalOutputTokens)} токенов</span>
                        <span className="font-semibold text-primary">{formatCost(user.totalCost)}</span>
                        {user.errors > 0 && (
                          <span className="text-destructive text-xs">{user.errors} ошибок</span>
                        )}
                      </div>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-4 pb-4">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Модель</TableHead>
                          <TableHead className="text-right">Запросы</TableHead>
                          <TableHead className="text-right">Input</TableHead>
                          <TableHead className="text-right">Output</TableHead>
                          <TableHead className="text-right">Стоимость</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {Object.entries(user.byModel)
                          .sort(([, a], [, b]) => b.cost - a.cost)
                          .map(([model, stats]) => (
                            <TableRow key={model}>
                              <TableCell className="font-mono text-xs">
                                {pricingMap[model]?.display_name || model}
                              </TableCell>
                              <TableCell className="text-right">{stats.requests}</TableCell>
                              <TableCell className="text-right">{formatTokens(stats.inputTokens)}</TableCell>
                              <TableCell className="text-right">{formatTokens(stats.outputTokens)}</TableCell>
                              <TableCell className="text-right font-medium">{formatCost(stats.cost)}</TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          {logsLoading ? (
            <div className="text-center py-8 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
              Загрузка...
            </div>
          ) : !logs?.length ? (
            <div className="text-center py-8 text-muted-foreground">Нет логов за выбранный период</div>
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Дата</TableHead>
                      <TableHead>Пользователь</TableHead>
                      <TableHead>Модель</TableHead>
                      <TableHead className="text-right">Input</TableHead>
                      <TableHead className="text-right">Output</TableHead>
                      <TableHead className="text-right">Стоимость</TableHead>
                      <TableHead className="text-right">Время (мс)</TableHead>
                      <TableHead>Статус</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs whitespace-nowrap">
                          {format(new Date(log.created_at), 'dd.MM.yy HH:mm')}
                        </TableCell>
                        <TableCell className="text-xs">
                          {userEmails?.[log.user_id] || log.user_id.substring(0, 8) + '...'}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {pricingMap[log.model]?.display_name || log.model}
                        </TableCell>
                        <TableCell className="text-right text-xs">{formatTokens(log.input_tokens)}</TableCell>
                        <TableCell className="text-right text-xs">{formatTokens(log.output_tokens)}</TableCell>
                        <TableCell className="text-right text-xs font-medium">{formatCost(calcCost(log))}</TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">{log.response_time_ms ?? '—'}</TableCell>
                        <TableCell>
                          <Badge variant={log.status === 'success' ? 'default' : 'destructive'} className="text-xs">
                            {log.status}
                          </Badge>
                          {log.error_message && (
                            <p className="text-xs text-destructive mt-1 max-w-[200px] truncate" title={log.error_message}>
                              {log.error_message}
                            </p>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {isAdmin && (
          <TabsContent value="pricing">
            <PricingEditor pricing={pricing || []} pricingLoading={pricingLoading} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function PricingEditor({ pricing, pricingLoading }: { pricing: ModelPricing[]; pricingLoading: boolean }) {
  const queryClient = useQueryClient();
  const [editedPrices, setEditedPrices] = useState<Record<string, { input: string; output: string }>>({});

  const handlePriceChange = (id: string, field: 'input' | 'output', value: string) => {
    setEditedPrices(prev => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }));
  };

  const saveMutation = useMutation({
    mutationFn: async ({ id, input, output }: { id: string; input: number; output: number }) => {
      const { error } = await supabase
        .from('model_pricing')
        .update({
          input_price_per_million: input,
          output_price_per_million: output,
        })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['model-pricing'] });
      queryClient.invalidateQueries({ queryKey: ['ai-request-logs'] });
      toast.success('Цена обновлена');
    },
    onError: (err) => toast.error('Ошибка: ' + (err as Error).message),
  });

  const handleSave = (p: ModelPricing) => {
    const edited = editedPrices[p.id];
    saveMutation.mutate({
      id: p.id,
      input: edited?.input !== undefined ? parseFloat(edited.input) : p.input_price_per_million,
      output: edited?.output !== undefined ? parseFloat(edited.output) : p.output_price_per_million,
    });
  };

  if (pricingLoading) return <div className="text-center py-8 text-muted-foreground">Загрузка...</div>;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <DollarSign className="w-5 h-5" />
          Тарифы моделей ($ за 1M токенов)
        </CardTitle>
        <CardDescription>Цены используются для расчёта стоимости в биллинге</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Модель</TableHead>
              <TableHead>Model ID</TableHead>
              <TableHead className="text-right">Input ($/1M)</TableHead>
              <TableHead className="text-right">Output ($/1M)</TableHead>
              <TableHead className="w-[80px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pricing.map((p) => {
              const edited = editedPrices[p.id];
              const inputVal = edited?.input ?? String(p.input_price_per_million);
              const outputVal = edited?.output ?? String(p.output_price_per_million);
              const hasChanges = edited && (
                (edited.input !== undefined && parseFloat(edited.input) !== p.input_price_per_million) ||
                (edited.output !== undefined && parseFloat(edited.output) !== p.output_price_per_million)
              );

              return (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.display_name}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{p.model_id}</TableCell>
                  <TableCell className="text-right">
                    <Input
                      type="number"
                      step="0.001"
                      className="w-24 ml-auto text-right"
                      value={inputVal}
                      onChange={(e) => handlePriceChange(p.id, 'input', e.target.value)}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      type="number"
                      step="0.001"
                      className="w-24 ml-auto text-right"
                      value={outputVal}
                      onChange={(e) => handlePriceChange(p.id, 'output', e.target.value)}
                    />
                  </TableCell>
                  <TableCell>
                    {hasChanges && (
                      <Button size="icon" variant="ghost" onClick={() => handleSave(p)} disabled={saveMutation.isPending}>
                        <Save className="w-4 h-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
