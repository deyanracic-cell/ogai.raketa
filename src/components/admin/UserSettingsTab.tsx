import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { User, Building2, Save, Pencil, X, ShieldCheck, Loader2 } from 'lucide-react';

interface AccountWithRole {
  id: string;
  name: string;
  is_partner: boolean;
  partner_status: string | null;
  role: string;
}

interface PartnerProfile {
  id: string;
  legal_name: string;
  inn: string;
  description: string | null;
  referral_code: string;
}

export function UserSettingsTab() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();

  // Fetch profile
  const { data: profile } = useQuery({
    queryKey: ['my-profile', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_url')
        .eq('user_id', user!.id)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // Fetch accounts with roles
  const { data: accounts } = useQuery({
    queryKey: ['my-accounts', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('account_members')
        .select('role, account_id, accounts!inner(id, name, is_partner, partner_status)')
        .eq('user_id', user!.id);
      if (error) throw error;
      return (data || []).map((row: any) => ({
        id: row.accounts.id,
        name: row.accounts.name,
        is_partner: row.accounts.is_partner,
        partner_status: row.accounts.partner_status,
        role: row.role,
      })) as AccountWithRole[];
    },
    enabled: !!user?.id,
  });

  // --- Display name editing ---
  const [editingName, setEditingName] = useState(false);
  const [displayName, setDisplayName] = useState('');

  useEffect(() => {
    if (profile?.display_name) setDisplayName(profile.display_name);
  }, [profile?.display_name]);

  const updateNameMutation = useMutation({
    mutationFn: async (name: string) => {
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: name.trim() || null })
        .eq('user_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-profile'] });
      toast.success('Имя обновлено');
      setEditingName(false);
    },
    onError: (e) => toast.error('Ошибка: ' + (e as Error).message),
  });

  // --- Account name editing ---
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [accountName, setAccountName] = useState('');

  const updateAccountMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { error } = await supabase
        .from('accounts')
        .update({ name: name.trim() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-accounts'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-data-rpc'] });
      toast.success('Название организации обновлено');
      setEditingAccountId(null);
    },
    onError: (e) => toast.error('Ошибка: ' + (e as Error).message),
  });

  // --- Partner profile editing ---
  const [editingPartnerId, setEditingPartnerId] = useState<string | null>(null);
  const [partnerForm, setPartnerForm] = useState({ legal_name: '', inn: '', description: '' });

  const { data: partnerProfiles } = useQuery({
    queryKey: ['my-partner-profiles', user?.id],
    queryFn: async () => {
      if (!accounts) return [];
      const partnerIds = accounts.filter(a => a.is_partner).map(a => a.id);
      if (partnerIds.length === 0) return [];
      const { data, error } = await supabase
        .from('partner_profiles')
        .select('*')
        .in('account_id', partnerIds);
      if (error) throw error;
      return data as (PartnerProfile & { account_id: string })[];
    },
    enabled: !!accounts && accounts.some(a => a.is_partner),
  });

  const updatePartnerMutation = useMutation({
    mutationFn: async ({ accountId, data }: { accountId: string; data: { legal_name: string; inn: string; description: string } }) => {
      const { error } = await supabase
        .from('partner_profiles')
        .update({
          legal_name: data.legal_name.trim(),
          inn: data.inn.trim(),
          description: data.description.trim() || null,
        })
        .eq('account_id', accountId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-partner-profiles'] });
      toast.success('Карточка партнёра обновлена');
      setEditingPartnerId(null);
    },
    onError: (e) => toast.error('Ошибка: ' + (e as Error).message),
  });

  const roleLabel = (role: string) => {
    switch (role) {
      case 'admin': return 'Администратор';
      case 'member': return 'Участник';
      case 'viewer': return 'Наблюдатель';
      default: return role;
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      {/* User Profile */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <User className="h-4 w-4 text-primary" />
            Профиль
          </CardTitle>
          <CardDescription>Ваши личные данные</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Email</Label>
            <p className="text-sm">{user?.email}</p>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Отображаемое имя</Label>
            {editingName ? (
              <div className="flex items-center gap-2">
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Введите имя"
                  className="max-w-xs h-8 text-sm"
                  autoFocus
                />
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0"
                  onClick={() => updateNameMutation.mutate(displayName)}
                  disabled={updateNameMutation.isPending}
                >
                  {updateNameMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                </Button>
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => { setEditingName(false); setDisplayName(profile?.display_name || ''); }}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <p className="text-sm">{profile?.display_name || <span className="text-muted-foreground italic">не задано</span>}</p>
                <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => setEditingName(true)}>
                  <Pencil className="h-3 w-3 text-muted-foreground" />
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Organizations */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-primary" />
            Организации
          </CardTitle>
          <CardDescription>Аккаунты, в которых вы состоите</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {accounts?.map((account, i) => {
            const partnerProfile = partnerProfiles?.find(p => p.account_id === account.id);
            const canEdit = account.role === 'admin' || isAdmin;

            return (
              <div key={account.id}>
                {i > 0 && <Separator className="mb-4" />}
                <div className="space-y-3">
                  {/* Account header */}
                  <div className="flex items-center justify-between">
                    {editingAccountId === account.id ? (
                      <div className="flex items-center gap-2 flex-1">
                        <Input
                          value={accountName}
                          onChange={(e) => setAccountName(e.target.value)}
                          className="max-w-xs h-8 text-sm"
                          autoFocus
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0"
                          onClick={() => updateAccountMutation.mutate({ id: account.id, name: accountName })}
                          disabled={updateAccountMutation.isPending || !accountName.trim()}
                        >
                          {updateAccountMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setEditingAccountId(null)}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{account.name}</span>
                        {canEdit && (
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => { setEditingAccountId(account.id); setAccountName(account.name); }}>
                            <Pencil className="h-3 w-3 text-muted-foreground" />
                          </Button>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">{roleLabel(account.role)}</Badge>
                      {account.is_partner && (
                        <Badge variant="secondary" className="text-xs gap-1">
                          <ShieldCheck className="h-3 w-3" />
                          Партнёр
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Partner profile */}
                  {account.is_partner && partnerProfile && (
                    <div className="ml-2 pl-3 border-l-2 border-primary/20 space-y-2">
                      {editingPartnerId === account.id ? (
                        <div className="space-y-3">
                          <div className="space-y-1">
                            <Label className="text-xs">Название юрлица</Label>
                            <Input
                              value={partnerForm.legal_name}
                              onChange={(e) => setPartnerForm(p => ({ ...p, legal_name: e.target.value }))}
                              className="h-8 text-sm"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">ИНН</Label>
                            <Input
                              value={partnerForm.inn}
                              onChange={(e) => setPartnerForm(p => ({ ...p, inn: e.target.value.replace(/\D/g, '') }))}
                              className="h-8 text-sm"
                              maxLength={12}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Описание</Label>
                            <Textarea
                              value={partnerForm.description}
                              onChange={(e) => setPartnerForm(p => ({ ...p, description: e.target.value }))}
                              className="text-sm"
                              rows={2}
                            />
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => updatePartnerMutation.mutate({ accountId: account.id, data: partnerForm })}
                              disabled={updatePartnerMutation.isPending || !partnerForm.legal_name.trim() || !partnerForm.inn.trim()}
                            >
                              {updatePartnerMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Save className="h-3.5 w-3.5 mr-1" />}
                              Сохранить
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setEditingPartnerId(null)}>
                              Отмена
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <p className="text-xs text-muted-foreground">Юрлицо: <span className="text-foreground">{partnerProfile.legal_name}</span></p>
                            {canEdit && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 px-2 text-xs"
                                onClick={() => {
                                  setEditingPartnerId(account.id);
                                  setPartnerForm({
                                    legal_name: partnerProfile.legal_name,
                                    inn: partnerProfile.inn,
                                    description: partnerProfile.description || '',
                                  });
                                }}
                              >
                                <Pencil className="h-3 w-3 mr-1" />
                                Изменить
                              </Button>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">ИНН: <span className="text-foreground">{partnerProfile.inn}</span></p>
                          {partnerProfile.description && (
                            <p className="text-xs text-muted-foreground">{partnerProfile.description}</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {(!accounts || accounts.length === 0) && (
            <p className="text-sm text-muted-foreground text-center py-4">Нет организаций</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}