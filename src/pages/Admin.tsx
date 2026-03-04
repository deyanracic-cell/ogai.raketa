import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { 
  ArrowLeft, 
  Plus, 
  Settings, 
  Trash2, 
  Save, 
  FileText, 
  Building2, 
  Shield,
  User,
  DollarSign,
  ClipboardList,
  Activity
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useAuth } from '@/hooks/useAuth';
import { EntityBrowser } from '@/components/admin/EntityBrowser';
import { BillingManager } from '@/components/admin/BillingManager';
import { WaitlistManager } from '@/components/admin/WaitlistManager';
import { UserSettingsTab } from '@/components/admin/UserSettingsTab';
import { LLMLogsViewer } from '@/components/admin/LLMLogsViewer';

const LLM_MODELS = [
  { value: 'google/gemini-3-flash-preview', label: 'Gemini 3 Flash (быстрая, по умолчанию)' },
  { value: 'google/gemini-3-pro-preview', label: 'Gemini 3 Pro (мощная)' },
  { value: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (мультимодальная)' },
  { value: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (баланс)' },
  { value: 'google/gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite (экономичная)' },
  { value: 'openai/gpt-5', label: 'GPT-5 (точная, дорогая)' },
  { value: 'openai/gpt-5-mini', label: 'GPT-5 Mini (баланс)' },
  { value: 'openai/gpt-5-nano', label: 'GPT-5 Nano (быстрая)' },
  { value: 'openai/gpt-5.2', label: 'GPT-5.2 (новейшая)' },
];

export { LLM_MODELS };

interface Prompt {
  id: string;
  name: string;
  description: string | null;
  content: string;
  model: string;
  created_at: string;
  updated_at: string;
}

export default function Admin() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAdmin } = useAuth();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<Prompt | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    content: '',
    model: 'google/gemini-3-flash-preview'
  });

  // Fetch prompts
  const { data: prompts, isLoading } = useQuery({
    queryKey: ['prompts'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('prompts')
        .select('*')
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data as Prompt[];
    }
  });

  // Fetch model pricing
  const { data: modelPricing } = useQuery({
    queryKey: ['model-pricing'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('model_pricing')
        .select('model_id, display_name, input_price_per_million, output_price_per_million');
      if (error) throw error;
      return data;
    }
  });

  const pricingMap = new Map(modelPricing?.map(p => [p.model_id, p]) || []);

  // Create/Update mutation
  const saveMutation = useMutation({
    mutationFn: async (data: { id?: string; name: string; description: string; content: string; model: string }) => {
      if (data.id) {
        const { error } = await supabase
          .from('prompts')
          .update({ 
            name: data.name, 
            description: data.description || null, 
            content: data.content,
            model: data.model,
          })
          .eq('id', data.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('prompts')
          .insert({ 
            name: data.name, 
            description: data.description || null, 
            content: data.content,
            model: data.model,
          });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prompts'] });
      toast.success(editingPrompt ? 'Промпт обновлён' : 'Промпт создан');
      handleCloseDialog();
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    }
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('prompts')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prompts'] });
      toast.success('Промпт удалён');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    }
  });

  const handleOpenCreate = () => {
    setEditingPrompt(null);
    setFormData({ name: '', description: '', content: '', model: 'google/gemini-3-flash-preview' });
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (prompt: Prompt) => {
    setEditingPrompt(prompt);
    setFormData({
      name: prompt.name,
      description: prompt.description || '',
      content: prompt.content,
      model: prompt.model || 'google/gemini-3-flash-preview'
    });
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingPrompt(null);
    setFormData({ name: '', description: '', content: '', model: 'google/gemini-3-flash-preview' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.content.trim()) {
      toast.error('Заполните название и содержимое');
      return;
    }
    saveMutation.mutate({
      id: editingPrompt?.id,
      ...formData
    });
  };

  const handleDelete = (id: string) => {
    if (confirm('Удалить этот промпт?')) {
      deleteMutation.mutate(id);
    }
  };

  // Access check removed - now available to all authenticated users
  // The EntityBrowser component handles showing only user's accounts

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-xl font-semibold flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" />
                Управление структурой
              </h1>
              <p className="text-sm text-muted-foreground">
                {isAdmin ? 'Режим супер-администратора' : 'Управление вашими организациями'}
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <Tabs defaultValue="profile" className="space-y-6">
          <TabsList className={`grid w-full max-w-2xl ${isAdmin ? 'grid-cols-6' : 'grid-cols-2'}`}>
            <TabsTrigger value="profile" className="flex items-center gap-2">
              <User className="h-4 w-4" />
              Профиль
            </TabsTrigger>
            <TabsTrigger value="structure" className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Структура
            </TabsTrigger>
            {isAdmin && (
              <TabsTrigger value="prompts" className="flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Промпты
              </TabsTrigger>
            )}
            {isAdmin && (
              <TabsTrigger value="billing" className="flex items-center gap-2">
                <DollarSign className="h-4 w-4" />
                Биллинг
              </TabsTrigger>
            )}
            {isAdmin && (
              <TabsTrigger value="waitlist" className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4" />
                Wait list
              </TabsTrigger>
            )}
            {isAdmin && (
              <TabsTrigger value="llm-logs" className="flex items-center gap-2">
                <Activity className="h-4 w-4" />
                Логи LLM
              </TabsTrigger>
            )}
          </TabsList>

          {/* Profile Tab */}
          <TabsContent value="profile">
            <UserSettingsTab />
          </TabsContent>

          {/* Structure Tab - Hierarchical Browser */}
          <TabsContent value="structure">
            <EntityBrowser />
          </TabsContent>

          {/* Prompts Tab - Only for super admins */}
          {isAdmin && (
            <TabsContent value="prompts">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <FileText className="h-5 w-5" />
                      Шаблоны промптов
                    </CardTitle>
                    <CardDescription>
                      Шаблоны используются агентами по умолчанию
                    </CardDescription>
                  </div>
                  <Button onClick={handleOpenCreate}>
                    <Plus className="h-4 w-4 mr-2" />
                    Новый промпт
                  </Button>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
                  ) : prompts && prompts.length > 0 ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Название</TableHead>
                          <TableHead>Описание</TableHead>
                          <TableHead>Модель</TableHead>
                          <TableHead className="w-[250px]">Содержимое</TableHead>
                          <TableHead className="w-[100px]">Действия</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {prompts.map((prompt) => (
                          <TableRow key={prompt.id}>
                            <TableCell className="font-medium">{prompt.name}</TableCell>
                            <TableCell className="text-muted-foreground">
                              {prompt.description || '—'}
                            </TableCell>
                            <TableCell>
                              <span className="text-xs font-mono text-muted-foreground">
                                {LLM_MODELS.find(m => m.value === prompt.model)?.label || prompt.model}
                              </span>
                            </TableCell>
                            <TableCell>
                              <div className="max-w-[300px] truncate text-sm text-muted-foreground">
                                {prompt.content}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                <Button 
                                  variant="ghost" 
                                  size="icon"
                                  onClick={() => handleOpenEdit(prompt)}
                                  title="Настройка"
                                >
                                  <Settings className="h-4 w-4" />
                                </Button>
                                <Button 
                                  variant="ghost" 
                                  size="icon"
                                  onClick={() => handleDelete(prompt.id)}
                                  className="text-destructive hover:text-destructive"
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
                      Нет шаблонов промптов. Создайте первый!
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {/* Billing Tab */}
          {isAdmin && (
            <TabsContent value="billing">
              <BillingManager />
            </TabsContent>
          )}

          {/* Waitlist Tab */}
          {isAdmin && (
            <TabsContent value="waitlist">
              <WaitlistManager />
            </TabsContent>
          )}

          {/* LLM Logs Tab */}
          {isAdmin && (
            <TabsContent value="llm-logs">
              <LLMLogsViewer />
            </TabsContent>
          )}
        </Tabs>
      </main>

      {/* Create/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPrompt ? 'Редактировать промпт' : 'Новый промпт'}
            </DialogTitle>
            <DialogDescription>
              Шаблон будет доступен для привязки к агентам
            </DialogDescription>
          </DialogHeader>
          
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Название</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Например: Извлечение терминов"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="description">Описание (необязательно)</Label>
              <Input
                id="description"
                value={formData.description}
                onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Краткое описание назначения промпта"
              />
            </div>
            
             <div className="space-y-2">
              <Label htmlFor="model">Модель LLM</Label>
              <Select
                value={formData.model}
                onValueChange={(value) => setFormData(prev => ({ ...prev, model: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Выберите модель" />
                </SelectTrigger>
                <SelectContent>
                  {LLM_MODELS.map((m) => {
                    const p = pricingMap.get(m.value);
                    return (
                      <SelectItem key={m.value} value={m.value}>
                        <div className="flex items-center gap-4">
                          <span>{m.label}</span>
                          {p ? (
                            <span className="text-xs text-muted-foreground">
                              ${p.input_price_per_million} / ${p.output_price_per_million}
                            </span>
                          ) : (
                            <span className="text-xs text-destructive">нет цены</span>
                          )}
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {(() => {
                const p = pricingMap.get(formData.model);
                return p ? (
                  <p className="text-xs text-muted-foreground">
                    Input: ${p.input_price_per_million}/1M · Output: ${p.output_price_per_million}/1M
                  </p>
                ) : null;
              })()}
            </div>

            <div className="space-y-2">
              <Label htmlFor="content">Содержимое промпта</Label>
              <Textarea
                id="content"
                value={formData.content}
                onChange={(e) => setFormData(prev => ({ ...prev, content: e.target.value }))}
                placeholder="Ты — эксперт по..."
                rows={12}
                className="font-mono text-sm"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleCloseDialog}>
                Отмена
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                <Save className="h-4 w-4 mr-2" />
                {saveMutation.isPending ? 'Сохранение...' : 'Сохранить'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
