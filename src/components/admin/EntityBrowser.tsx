import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Building2,
  FolderOpen,
  Briefcase,
  Workflow as WorkflowIcon,
  FileBox,
  Plus,
  Settings,
  Trash2,
  Save,
  ChevronRight,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';

type EntityLevel = 'accounts' | 'domains' | 'projects' | 'workflows' | 'artifacts';

interface SelectedContext {
  account?: { id: string; name: string };
  domain?: { id: string; name: string };
  project?: { id: string; name: string };
  workflow?: { id: string; name: string };
}

interface Account {
  id: string;
  name: string;
  owner_id: string | null;
  is_partner: boolean;
  partner_status: string | null;
}

interface Domain {
  id: string;
  name: string;
  account_id: string;
}

interface Project {
  id: string;
  name: string;
  domain_id: string;
}

interface Workflow {
  id: string;
  name: string;
  project_id: string;
}

interface Artifact {
  id: string;
  name: string;
  description: string | null;
  domain_id: string;
}

export function EntityBrowser() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  
  const [currentLevel, setCurrentLevel] = useState<EntityLevel>('accounts');
  const [context, setContext] = useState<SelectedContext>({});
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [formData, setFormData] = useState<Record<string, string>>({});

  // Fetch accounts - super admin sees all, regular users see only their accounts
  const { data: accounts, isLoading: loadingAccounts } = useQuery({
    queryKey: ['entity-accounts', isAdmin],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('accounts')
        .select('*')
        .order('name');
      if (error) throw error;
      return data as Account[];
    },
    enabled: currentLevel === 'accounts',
  });

  // Fetch domains for selected account
  const { data: domains, isLoading: loadingDomains } = useQuery({
    queryKey: ['entity-domains', context.account?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('domains')
        .select('*')
        .eq('account_id', context.account!.id)
        .order('name');
      if (error) throw error;
      return data as Domain[];
    },
    enabled: currentLevel === 'domains' && !!context.account,
  });

  // Fetch projects for selected domain
  const { data: projects, isLoading: loadingProjects } = useQuery({
    queryKey: ['entity-projects', context.domain?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .eq('domain_id', context.domain!.id)
        .order('name');
      if (error) throw error;
      return data as Project[];
    },
    enabled: currentLevel === 'projects' && !!context.domain,
  });

  // Fetch workflows for selected project
  const { data: workflows, isLoading: loadingWorkflows } = useQuery({
    queryKey: ['entity-workflows', context.project?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workflows')
        .select('*')
        .eq('project_id', context.project!.id)
        .order('name');
      if (error) throw error;
      return data as Workflow[];
    },
    enabled: currentLevel === 'workflows' && !!context.project,
  });

  // Fetch artifacts for selected domain
  const { data: artifacts, isLoading: loadingArtifacts } = useQuery({
    queryKey: ['entity-artifacts', context.domain?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('artifacts')
        .select('*')
        .eq('domain_id', context.domain!.id)
        .order('name');
      if (error) throw error;
      return data as Artifact[];
    },
    enabled: currentLevel === 'artifacts' && !!context.domain,
  });

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: async ({ level, data, id }: { level: EntityLevel; data: Record<string, string>; id?: string }) => {
      const table = level;
      
      if (id) {
        const { error } = await supabase.from(table).update(data as any).eq('id', id);
        if (error) throw error;
      } else {
        // Add parent reference
        const insertData: Record<string, string | null | undefined> = { ...data };
        
        if (level === 'accounts') {
          insertData.owner_id = user?.id;
          
          // Create account and add user as member
          const { data: newAccount, error } = await supabase
            .from('accounts')
            .insert(insertData as any)
            .select('id')
            .single();
          if (error) throw error;
          
          // Add creator as account member with admin role
          const { error: memberError } = await supabase
            .from('account_members')
            .insert({
              account_id: newAccount.id,
              user_id: user?.id,
              role: 'admin' as const,
            });
          if (memberError) throw memberError;
          
          return; // Early return, account already created
        } else if (level === 'domains') {
          insertData.account_id = context.account?.id;
        } else if (level === 'projects') {
          insertData.domain_id = context.domain?.id;
        } else if (level === 'workflows') {
          insertData.project_id = context.project?.id;
        } else if (level === 'artifacts') {
          insertData.domain_id = context.domain?.id;
        }
        
        const { error } = await supabase.from(table).insert(insertData as any);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      const queryKeys: Record<EntityLevel, string> = {
        accounts: 'entity-accounts',
        domains: 'entity-domains',
        projects: 'entity-projects',
        workflows: 'entity-workflows',
        artifacts: 'entity-artifacts',
      };
      queryClient.invalidateQueries({ queryKey: [queryKeys[currentLevel]] });
      toast.success(editingItem ? 'Обновлено' : 'Создано');
      handleCloseDialog();
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async ({ level, id }: { level: EntityLevel; id: string }) => {
      const { error } = await supabase.from(level).delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      const queryKeys: Record<EntityLevel, string> = {
        accounts: 'entity-accounts',
        domains: 'entity-domains',
        projects: 'entity-projects',
        workflows: 'entity-workflows',
        artifacts: 'entity-artifacts',
      };
      queryClient.invalidateQueries({ queryKey: [queryKeys[currentLevel]] });
      toast.success('Удалено');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const handleSelect = (level: EntityLevel, item: { id: string; name: string }) => {
    if (level === 'accounts') {
      setContext({ account: item });
      setCurrentLevel('domains');
    } else if (level === 'domains') {
      setContext((prev) => ({ ...prev, domain: item }));
      setCurrentLevel('projects');
    } else if (level === 'projects') {
      setContext((prev) => ({ ...prev, project: item }));
      setCurrentLevel('workflows');
    }
  };

  const handleNavigate = (level: EntityLevel) => {
    setCurrentLevel(level);
    if (level === 'accounts') {
      setContext({});
    } else if (level === 'domains') {
      setContext({ account: context.account });
    } else if (level === 'projects') {
      setContext({ account: context.account, domain: context.domain });
    } else if (level === 'workflows') {
      setContext({ account: context.account, domain: context.domain, project: context.project });
    }
  };

  const handleOpenDialog = (item?: any) => {
    setEditingItem(item || null);
    if (item) {
      if (currentLevel === 'artifacts') {
        setFormData({ name: item.name, description: item.description || '' });
      } else {
        setFormData({ name: item.name });
      }
    } else {
      setFormData(currentLevel === 'artifacts' ? { name: '', description: '' } : { name: '' });
    }
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingItem(null);
    setFormData({});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name?.trim()) {
      toast.error('Введите название');
      return;
    }
    saveMutation.mutate({ level: currentLevel, data: formData, id: editingItem?.id });
  };

  const handleDelete = (id: string) => {
    if (confirm('Удалить?')) {
      deleteMutation.mutate({ level: currentLevel, id });
    }
  };

  const goToArtifacts = () => {
    if (context.domain) {
      setCurrentLevel('artifacts');
    }
  };

  const handleTogglePartner = async (accountId: string, isPartner: boolean) => {
    try {
      const { error } = await supabase
        .from('accounts')
        .update({
          is_partner: isPartner,
          partner_status: isPartner ? 'pending_profile' as const : null,
        })
        .eq('id', accountId);
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['entity-accounts'] });
      toast.success(isPartner ? 'Партнёрский статус выдан' : 'Партнёрский статус снят');
    } catch (e) {
      toast.error('Ошибка: ' + (e as Error).message);
    }
  };

  const renderBreadcrumb = () => {
    const items: { level: EntityLevel; label: string }[] = [
      { level: 'accounts', label: 'Организации' },
    ];

    if (context.account) {
      items.push({ level: 'domains', label: context.account.name });
    }
    if (context.domain && currentLevel !== 'artifacts') {
      items.push({ level: 'projects', label: context.domain.name });
    }
    if (context.domain && currentLevel === 'artifacts') {
      items.push({ level: 'artifacts', label: `${context.domain.name} / Шаблоны документов` });
    }
    if (context.project) {
      items.push({ level: 'workflows', label: context.project.name });
    }

    return (
      <Breadcrumb>
        <BreadcrumbList>
          {items.map((item, index) => (
            <BreadcrumbItem key={item.level}>
              {index < items.length - 1 ? (
                <>
                  <BreadcrumbLink
                    className="cursor-pointer hover:text-foreground"
                    onClick={() => handleNavigate(item.level)}
                  >
                    {item.label}
                  </BreadcrumbLink>
                  <BreadcrumbSeparator />
                </>
              ) : (
                <BreadcrumbPage>{item.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    );
  };

  const getLevelInfo = (): { title: string; icon: React.ReactNode; description: string } => {
    switch (currentLevel) {
      case 'accounts':
        return {
          title: 'Организации',
          icon: <Building2 className="h-5 w-5" />,
          description: isAdmin ? 'Все организации в системе' : 'Ваши организации',
        };
      case 'domains':
        return {
          title: 'Области знаний',
          icon: <FolderOpen className="h-5 w-5" />,
          description: `Области знаний организации "${context.account?.name}"`,
        };
      case 'projects':
        return {
          title: 'Проекты',
          icon: <Briefcase className="h-5 w-5" />,
          description: `Проекты области "${context.domain?.name}"`,
        };
      case 'workflows':
        return {
          title: 'Workflows',
          icon: <WorkflowIcon className="h-5 w-5" />,
          description: `Workflows проекта "${context.project?.name}"`,
        };
      case 'artifacts':
        return {
          title: 'Документы',
          icon: <FileBox className="h-5 w-5" />,
          description: `Документы области "${context.domain?.name}"`,
        };
    }
  };

  const getCurrentData = () => {
    switch (currentLevel) {
      case 'accounts':
        return { data: accounts, loading: loadingAccounts };
      case 'domains':
        return { data: domains, loading: loadingDomains };
      case 'projects':
        return { data: projects, loading: loadingProjects };
      case 'workflows':
        return { data: workflows, loading: loadingWorkflows };
      case 'artifacts':
        return { data: artifacts, loading: loadingArtifacts };
    }
  };

  const { data: currentData, loading: isLoading } = getCurrentData();
  const levelInfo = getLevelInfo();

  const canDrillDown = ['accounts', 'domains', 'projects'].includes(currentLevel);

  return (
    <div className="space-y-4">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center justify-between">
        {renderBreadcrumb()}
        
        {/* Quick access to artifacts from domain level */}
        {context.domain && currentLevel !== 'artifacts' && (
          <Button variant="outline" size="sm" onClick={goToArtifacts}>
            <FileBox className="h-4 w-4 mr-2" />
            Шаблоны документов
          </Button>
        )}
      </div>

      {/* Current Level Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              {levelInfo.icon}
            </div>
            <div>
              <CardTitle className="text-lg">{levelInfo.title}</CardTitle>
              <CardDescription>{levelInfo.description}</CardDescription>
            </div>
          </div>
          <Button size="sm" onClick={() => handleOpenDialog()}>
            <Plus className="h-4 w-4 mr-2" />
            Добавить
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Загрузка...</div>
          ) : currentData && currentData.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Название</TableHead>
                  {currentLevel === 'accounts' && isAdmin && <TableHead className="w-[100px]">Партнёр</TableHead>}
                  {currentLevel === 'artifacts' && <TableHead>Описание</TableHead>}
                  <TableHead className="w-[120px]">Действия</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {currentData.map((item: any) => (
                  <TableRow key={item.id} className={canDrillDown ? 'cursor-pointer hover:bg-muted/50' : ''}>
                    <TableCell
                      className="font-medium"
                      onClick={() => canDrillDown && handleSelect(currentLevel, item)}
                    >
                      <div className="flex items-center gap-2">
                        {item.name}
                        {currentLevel === 'accounts' && item.is_partner && (
                          <Badge variant="secondary" className="gap-1 text-xs">
                            <ShieldCheck className="h-3 w-3" />
                            Партнёр
                          </Badge>
                        )}
                        {canDrillDown && (
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                    </TableCell>
                    {currentLevel === 'accounts' && isAdmin && (
                      <TableCell>
                        <Switch
                          checked={!!item.is_partner}
                          onCheckedChange={(checked) => handleTogglePartner(item.id, checked)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </TableCell>
                    )}
                    {currentLevel === 'artifacts' && (
                      <TableCell className="text-muted-foreground max-w-[300px] truncate">
                        {item.description || '—'}
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDialog(item);
                          }}
                          title="Настройка"
                        >
                          <Settings className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(item.id);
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
              Нет элементов. Создайте первый!
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingItem ? `Настройка` : `Добавить`}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="entity-name">Название</Label>
              <Input
                id="entity-name"
                value={formData.name || ''}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Введите название"
              />
            </div>
            {currentLevel === 'artifacts' && (
              <div className="space-y-2">
                <Label htmlFor="entity-description">Описание</Label>
                <Textarea
                  id="entity-description"
                  value={formData.description || ''}
                  onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Описание шаблона документа (поддерживается Markdown)"
                  rows={4}
                />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleCloseDialog}>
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
