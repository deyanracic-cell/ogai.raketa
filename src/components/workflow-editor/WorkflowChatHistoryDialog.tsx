import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Star, MessageSquare, ChevronRight, User, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parseMessageFiles } from '@/components/chat/ChatMessage';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import agentAvatar from '@/assets/agent-avatar.jpg';

interface Props {
  workflowId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface WfSession {
  id: string;
  step_id: string;
  user_id: string;
  rating: number | null;
  rating_comment: string | null;
  created_at: string;
  updated_at: string;
  status: string;
  stepName: string;
  userName: string;
  userEmail?: string;
}

export function WorkflowChatHistoryDialog({ workflowId, open, onOpenChange }: Props) {
  const { user } = useAuth();
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ['workflow-chat-history', workflowId, user?.id],
    queryFn: async () => {
      // Get all steps for this workflow
      const { data: steps } = await supabase
        .from('steps')
        .select('id, name')
        .eq('workflow_id', workflowId);
      if (!steps || steps.length === 0) return [];

      const stepIds = steps.map(s => s.id);
      const stepMap = new Map(steps.map(s => [s.id, s.name]));

      // Get all chat sessions for these steps
      const { data: sessionsData, error } = await supabase
        .from('chat_sessions')
        .select('id, step_id, user_id, rating, rating_comment, created_at, updated_at, status')
        .in('step_id', stepIds)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      if (!sessionsData || sessionsData.length === 0) return [];

      // Fetch user profiles and emails
      const userIds = [...new Set(sessionsData.map(s => s.user_id))];
      const [profilesRes, emailsRes] = await Promise.all([
        supabase.from('profiles').select('user_id, display_name').in('user_id', userIds),
        supabase.rpc('get_emails_by_user_ids', { _user_ids: userIds }),
      ]);

      const profileMap = new Map<string, string>();
      (profilesRes.data || []).forEach(p => profileMap.set(p.user_id, p.display_name || 'Пользователь'));
      const emailMap = new Map<string, string>();
      (emailsRes.data || []).forEach((e: any) => emailMap.set(e.user_id, e.email));

      return sessionsData.map(s => ({
        ...s,
        stepName: stepMap.get(s.step_id) || 'Шаг',
        userName: profileMap.get(s.user_id) || 'Пользователь',
        userEmail: emailMap.get(s.user_id),
      })) as WfSession[];
    },
    enabled: open && !!user?.id,
  });

  const { data: sessionMessages = [] } = useQuery({
    queryKey: ['workflow-chat-history-messages', selectedSessionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('id, role, content, created_at')
        .eq('session_id', selectedSessionId!)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!selectedSessionId,
  });

  const selectedSession = sessions.find(s => s.id === selectedSessionId);

  const statusLabel = (status: string) => {
    switch (status) {
      case 'rated': return null;
      case 'active': return 'активный';
      default: return status;
    }
  };

  const handleClose = () => {
    setSelectedSessionId(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-4 py-3 border-b border-border/50 flex-shrink-0">
          <div className="flex items-center gap-2">
            {selectedSession && (
              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setSelectedSessionId(null)}>
                ← Назад
              </Button>
            )}
            <DialogTitle className="text-sm">
              {selectedSession ? `Диалог — ${selectedSession.stepName}` : 'История диалогов воркфлоу'}
            </DialogTitle>
          </div>
        </DialogHeader>

        {selectedSessionId && selectedSession ? (
          <ScrollArea className="flex-1 min-h-0">
            <div className="p-4 space-y-3">
              {/* Session info */}
              <div className="bg-secondary/30 rounded-lg p-3 space-y-1">
                <p className="text-sm font-medium">{selectedSession.stepName}</p>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {selectedSession.userEmail || selectedSession.userName}
                </p>
                <p className="text-xs text-muted-foreground/60">
                  {format(new Date(selectedSession.created_at), 'dd MMM yyyy, HH:mm', { locale: ru })}
                </p>
              </div>

              {/* Messages */}
              {sessionMessages.map(msg => {
                const { files, text } = msg.role === 'user' ? parseMessageFiles(msg.content) : { files: [], text: msg.content };
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "rounded-lg p-3 text-sm",
                      msg.role === 'user' ? "bg-primary/10 ml-8" : "bg-secondary/30 mr-8"
                    )}
                  >
                    {msg.role === 'assistant' ? (
                      <div className="flex items-start gap-2">
                        <img src={agentAvatar} alt="" className="w-5 h-5 rounded-md flex-shrink-0 mt-0.5" />
                        <div className="prose prose-sm dark:prose-invert max-w-none">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
                        </div>
                      </div>
                    ) : (
                      <>
                        {files.length > 0 && (
                          <div className="flex flex-wrap gap-1 mb-1.5">
                            {files.map((name, i) => (
                              <span key={i} className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                                <FileText className="w-3 h-3" />
                                {name}
                              </span>
                            ))}
                          </div>
                        )}
                        <p>{text}</p>
                      </>
                    )}
                  </div>
                );
              })}

              {/* Rating & comment at the end */}
              {(selectedSession.rating || selectedSession.rating_comment) && (
                <div className="border-t border-border/50 pt-3 mt-3 space-y-2">
                  {selectedSession.rating && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Оценка:</span>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map(s => (
                          <Star
                            key={s}
                            className={cn(
                              "w-4 h-4",
                              (selectedSession.rating || 0) >= s
                                ? "fill-yellow-400 text-yellow-400"
                                : "text-muted-foreground/20"
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                  {selectedSession.rating_comment && (
                    <p className="text-sm text-muted-foreground bg-secondary/20 rounded-lg p-3 italic">
                      «{selectedSession.rating_comment}»
                    </p>
                  )}
                </div>
              )}
            </div>
          </ScrollArea>
        ) : (
          <ScrollArea className="flex-1 min-h-0">
            {isLoading ? (
              <div className="p-6 text-center text-sm text-muted-foreground">Загрузка...</div>
            ) : sessions.length === 0 ? (
              <div className="p-6 text-center">
                <MessageSquare className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">Нет диалогов</p>
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {sessions.map(session => {
                  const status = statusLabel(session.status);
                  return (
                    <button
                      key={session.id}
                      onClick={() => setSelectedSessionId(session.id)}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-secondary/50 transition-colors group"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{session.stepName}</p>
                          <p className="text-xs text-muted-foreground/70 flex items-center gap-1 mt-0.5">
                            <User className="w-3 h-3" />
                            {session.userEmail || session.userName}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {status && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                              {status}
                            </span>
                          )}
                          {session.rating ? (
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map(s => (
                                <Star
                                  key={s}
                                  className={cn(
                                    "w-3 h-3",
                                    (session.rating || 0) >= s
                                      ? "fill-yellow-400 text-yellow-400"
                                      : "text-muted-foreground/20"
                                  )}
                                />
                              ))}
                            </div>
                          ) : null}
                          <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground/60 mt-1">
                        {format(new Date(session.updated_at), 'dd MMM yyyy, HH:mm', { locale: ru })}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        )}
      </DialogContent>
    </Dialog>
  );
}
