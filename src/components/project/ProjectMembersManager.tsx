import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Users, Plus, Trash2, Pencil, Loader2, Mail, Shield, Eye, Edit3, Clock, AlertCircle, RefreshCw } from 'lucide-react';

interface ProjectMember {
  id: string;
  user_id: string;
  role: string;
  created_at: string;
  email?: string;
}

interface PendingInvite {
  id: string;
  project_id: string;
  email: string;
  role: string;
  invited_by: string;
  created_at: string;
  email_sent: boolean;
  email_error: string | null;
}

interface ProjectMembersManagerProps {
  projectId: string;
  canEdit: boolean;
  autoOpenAdd?: boolean;
  onAutoOpenAddHandled?: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  editor: 'Редактор',
  viewer: 'Пользователь',
};

const ROLE_ICONS: Record<string, typeof Shield> = {
  editor: Edit3,
  viewer: Eye,
};

const ROLE_COLORS: Record<string, string> = {
  editor: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
  viewer: 'bg-muted text-muted-foreground border-border',
};

export function ProjectMembersManager({ projectId, canEdit, autoOpenAdd, onAutoOpenAddHandled }: ProjectMembersManagerProps) {
  const queryClient = useQueryClient();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<ProjectMember | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('viewer');

  useEffect(() => {
    if (autoOpenAdd) {
      setIsAddDialogOpen(true);
      onAutoOpenAddHandled?.();
    }
  }, [autoOpenAdd, onAutoOpenAddHandled]);

  // Fetch project members with emails
  const { data: members, isLoading } = useQuery({
    queryKey: ['project-members', projectId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('project_members')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at');
      if (error) throw error;

      let emailMap = new Map<string, string>();

      // Try project-specific email RPC first (works for all authorized users)
      const { data: projEmails } = await supabase.rpc('get_project_member_emails' as any, {
        _project_id: projectId,
      });
      if (projEmails && Array.isArray(projEmails) && projEmails.length > 0) {
        emailMap = new Map(projEmails.map((e: any) => [e.user_id, e.email]));
      } else {
        // Fallback: try global admin RPC
        const { data: emailsData } = await supabase.rpc('get_user_emails');
        if (emailsData && emailsData.length > 0) {
          emailMap = new Map(emailsData.map((e: any) => [e.user_id, e.email]));
        }
      }

      return (data || []).map((m: any) => ({
        ...m,
        email: emailMap.get(m.user_id) || m.user_id.slice(0, 8),
      })) as ProjectMember[];
    },
    enabled: !!projectId,
  });

  // Fetch pending invites
  const { data: pendingInvites } = useQuery({
    queryKey: ['pending-invites', projectId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('pending_invites')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at');
      if (error) throw error;
      return (data || []) as unknown as PendingInvite[];
    },
    enabled: !!projectId,
  });

  // Add member mutation
  const addMutation = useMutation({
    mutationFn: async ({ email, role }: { email: string; role: string }) => {
      const trimmedEmail = email.trim().toLowerCase();

      // Find user by email using security definer function
      const { data: foundUsers, error: findError } = await supabase.rpc('find_user_by_email' as any, {
        _email: trimmedEmail,
      });
      if (findError) throw findError;

      const user = Array.isArray(foundUsers) ? foundUsers[0] : null;

      // Get current user info and project name for the invite email
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      const { data: profile } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('user_id', currentUser?.id ?? '')
        .maybeSingle();
      const { data: project } = await supabase
        .from('projects')
        .select('name')
        .eq('id', projectId)
        .single();

      if (!user) {
        // User not found — save pending invite and send email
        await (supabase as any).from('pending_invites').upsert({
          project_id: projectId,
          email: trimmedEmail,
          role,
          invited_by: currentUser?.id,
          email_sent: false,
          email_error: null,
        }, { onConflict: 'project_id,email' });

        try {
          const { data: invokeData, error: invokeError } = await supabase.functions.invoke('send-invite', {
            body: {
              inviteeEmail: trimmedEmail,
              projectName: project?.name || 'Проект',
              roleName: role,
              inviterName: profile?.display_name || currentUser?.email || '',
              projectId,
            },
          });
          if (invokeError) {
            console.error('send-invite invoke error:', invokeError);
          }
        } catch (emailErr) {
          console.error('Failed to send invite email:', emailErr);
        }
        return { invited: true };
      }

      // Check if already a member
      const existing = members?.find(m => m.user_id === user.user_id);
      if (existing) throw new Error('Пользователь уже является участником проекта');

      const { error } = await supabase.from('project_members').insert({
        project_id: projectId,
        user_id: user.user_id,
        role,
      });
      if (error) throw error;

      // Send invitation email
      try {
        await supabase.functions.invoke('send-invite', {
          body: {
            inviteeEmail: trimmedEmail,
            projectName: project?.name || 'Проект',
            roleName: role,
            inviterName: profile?.display_name || currentUser?.email || '',
          },
        });
      } catch (emailErr) {
        console.error('Failed to send invite email:', emailErr);
      }
      return { invited: false };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['project-members', projectId] });
      queryClient.invalidateQueries({ queryKey: ['pending-invites', projectId] });
      if (result?.invited) {
        toast.success('Приглашение создано');
      } else {
        toast.success('Участник добавлен');
      }
      setIsAddDialogOpen(false);
      setNewEmail('');
      setNewRole('viewer');
    },
    onError: (error) => {
      toast.error((error as Error).message);
    },
  });

  // Update role mutation
  const updateMutation = useMutation({
    mutationFn: async ({ memberId, role }: { memberId: string; role: string }) => {
      const { error } = await supabase
        .from('project_members')
        .update({ role })
        .eq('id', memberId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-members', projectId] });
      toast.success('Роль обновлена');
      setEditingMember(null);
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Delete member mutation
  const deleteMutation = useMutation({
    mutationFn: async (memberId: string) => {
      const { error } = await supabase
        .from('project_members')
        .delete()
        .eq('id', memberId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-members', projectId] });
      toast.success('Участник удалён');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Delete pending invite mutation
  const deletePendingMutation = useMutation({
    mutationFn: async (inviteId: string) => {
      const { error } = await (supabase as any)
        .from('pending_invites')
        .delete()
        .eq('id', inviteId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pending-invites', projectId] });
      toast.success('Приглашение отменено');
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  // Resend invite mutation
  const resendMutation = useMutation({
    mutationFn: async (invite: PendingInvite) => {
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      const { data: profile } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('user_id', currentUser?.id ?? '')
        .maybeSingle();
      const { data: project } = await supabase
        .from('projects')
        .select('name')
        .eq('id', projectId)
        .single();

      // Reset status before retry
      await (supabase as any).from('pending_invites')
        .update({ email_sent: false, email_error: null })
        .eq('id', invite.id);

      const { error: invokeError } = await supabase.functions.invoke('send-invite', {
        body: {
          inviteeEmail: invite.email,
          projectName: project?.name || 'Проект',
          roleName: invite.role,
          inviterName: profile?.display_name || currentUser?.email || '',
          projectId,
        },
      });
      if (invokeError) throw invokeError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pending-invites', projectId] });
      toast.success('Приглашение отправлено повторно');
    },
    onError: (error) => {
      queryClient.invalidateQueries({ queryKey: ['pending-invites', projectId] });
      toast.error('Не удалось отправить: ' + (error as Error).message);
    },
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) {
      toast.error('Введите email');
      return;
    }
    addMutation.mutate({ email: newEmail, role: newRole });
  };

  const handleDelete = (member: ProjectMember) => {
    if (confirm(`Удалить участника ${member.email}?`)) {
      deleteMutation.mutate(member.id);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="w-4 h-4" />
              Участники проекта
            </CardTitle>
            <CardDescription>
              Управление доступом к проекту
            </CardDescription>
          </div>
          {canEdit && (
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setIsAddDialogOpen(true)}>
              <Plus className="w-4 h-4" />
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : !members?.length && !pendingInvites?.length ? (
          <div className="text-center py-6">
            <Users className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
            <p className="text-sm text-muted-foreground">
              Нет назначенных участников
            </p>
            <p className="text-xs text-muted-foreground/60 mt-1">
              Добавьте участника с правами «Пользователь» или «Редактор»
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {members?.map((member) => {
              const RoleIcon = ROLE_ICONS[member.role] || Eye;
              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-border hover:bg-accent/5 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{member.email}</p>
                      <Badge variant="outline" className={`text-[10px] mt-0.5 ${ROLE_COLORS[member.role] || ''}`}>
                        <RoleIcon className="w-3 h-3 mr-1" />
                        {ROLE_LABELS[member.role] || member.role}
                      </Badge>
                    </div>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setEditingMember(member)}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => handleDelete(member)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
            {pendingInvites?.map((invite) => {
              const RoleIcon = ROLE_ICONS[invite.role] || Eye;
              const hasEmailError = !invite.email_sent && invite.email_error;
              return (
                <div
                  key={`pending-${invite.id}`}
                  className={`flex items-center justify-between p-3 rounded-lg border border-dashed transition-colors ${
                    hasEmailError 
                      ? 'border-destructive/40 bg-destructive/5' 
                      : 'border-border/60 bg-muted/30'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      hasEmailError ? 'bg-destructive/10' : 'bg-secondary/50'
                    }`}>
                      {hasEmailError 
                        ? <AlertCircle className="w-4 h-4 text-destructive" />
                        : <Clock className="w-4 h-4 text-muted-foreground/70" />
                      }
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-muted-foreground truncate">{invite.email}</p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <Badge variant="outline" className={`text-[10px] ${ROLE_COLORS[invite.role] || ''}`}>
                          <RoleIcon className="w-3 h-3 mr-1" />
                          {ROLE_LABELS[invite.role] || invite.role}
                        </Badge>
                        {hasEmailError ? (
                          <Badge variant="outline" className="text-[10px] bg-destructive/10 text-destructive border-destructive/30">
                            <AlertCircle className="w-3 h-3 mr-1" />
                            Письмо не отправлено
                          </Badge>
                        ) : invite.email_sent ? (
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                            <Mail className="w-3 h-3 mr-1" />
                            Письмо отправлено
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30">
                            <Clock className="w-3 h-3 mr-1" />
                            Ожидает регистрации
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      {(hasEmailError || !invite.email_sent) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-primary hover:text-primary"
                          onClick={() => resendMutation.mutate(invite)}
                          disabled={resendMutation.isPending}
                          title="Отправить повторно"
                        >
                          {resendMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => {
                          if (confirm(`Отменить приглашение ${invite.email}?`)) {
                            deletePendingMutation.mutate(invite.id);
                          }
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      {/* Add Member Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Добавить участника</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Email пользователя</label>
              <Input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="user@example.com"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Роль</label>
              <Select value={newRole} onValueChange={setNewRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="viewer">
                    <div className="flex items-center gap-2">
                      <Eye className="w-3.5 h-3.5" />
                      Пользователь
                    </div>
                  </SelectItem>
                  <SelectItem value="editor">
                    <div className="flex items-center gap-2">
                      <Edit3 className="w-3.5 h-3.5" />
                      Редактор
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsAddDialogOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" disabled={addMutation.isPending}>
                {addMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4 mr-1" />
                )}
                Добавить
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Role Dialog */}
      <Dialog open={!!editingMember} onOpenChange={(open) => !open && setEditingMember(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Изменить роль</DialogTitle>
          </DialogHeader>
          {editingMember && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Участник: <span className="text-foreground font-medium">{editingMember.email}</span>
              </p>
              <div className="space-y-2">
                <label className="text-sm font-medium">Роль</label>
                <Select
                  value={editingMember.role}
                  onValueChange={(role) => setEditingMember({ ...editingMember, role })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="viewer">Пользователь</SelectItem>
                    <SelectItem value="editor">Редактор</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditingMember(null)}>
                  Отмена
                </Button>
                <Button
                  onClick={() => updateMutation.mutate({ memberId: editingMember.id, role: editingMember.role })}
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  ) : null}
                  Сохранить
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
