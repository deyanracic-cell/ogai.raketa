import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Star, MessageSquare, ChevronRight, User, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import agentAvatar from '@/assets/agent-avatar.jpg';
import { ScrollArea } from '@/components/ui/scroll-area';

interface ProjectChatHistoryProps {
  projectId: string;
  workflowIds: string[];
}

interface HistorySession {
  id: string;
  step_id: string;
  user_id: string;
  rating: number | null;
  rating_comment: string | null;
  created_at: string;
  updated_at: string;
  status: string;
  stepName: string;
  workflowName: string;
  userName: string;
}

export function ProjectChatHistory({ projectId, workflowIds }: ProjectChatHistoryProps) {
  const { user } = useAuth();
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ['project-chat-history', projectId, user?.id],
    queryFn: async () => {
      if (workflowIds.length === 0) return [];

      const { data: steps, error: stepsError } = await supabase
        .from('steps')
        .select('id, name, workflow_id, workflows(name)')
        .in('workflow_id', workflowIds);

      if (stepsError) throw stepsError;
      if (!steps || steps.length === 0) return [];

      const stepIds = steps.map(s => s.id);
      const stepMap = new Map<string, { name: string; workflowName: string }>();
      steps.forEach((s: any) => {
        stepMap.set(s.id, { name: s.name, workflowName: s.workflows?.name || '' });
      });

      const { data: sessionsData, error: sessionsError } = await supabase
        .from('chat_sessions')
        .select('id, step_id, user_id, rating, rating_comment, created_at, updated_at, status')
        .in('step_id', stepIds)
        .order('updated_at', { ascending: false });

      if (sessionsError) throw sessionsError;
      if (!sessionsData || sessionsData.length === 0) return [];

      const userIds = [...new Set(sessionsData.map(s => s.user_id))];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, display_name')
        .in('user_id', userIds);

      const profileMap = new Map<string, string>();
      (profiles || []).forEach(p => {
        profileMap.set(p.user_id, p.display_name || 'Пользователь');
      });

      return sessionsData.map(s => ({
        ...s,
        stepName: stepMap.get(s.step_id)?.name || 'Шаг',
        workflowName: stepMap.get(s.step_id)?.workflowName || '',
        userName: profileMap.get(s.user_id) || 'Пользователь',
      })) as HistorySession[];
    },
    enabled: !!user?.id && workflowIds.length > 0,
  });

  const { data: sessionMessages = [] } = useQuery({
    queryKey: ['project-chat-history-messages', selectedSessionId],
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

  if (workflowIds.length === 0) return null;

  const statusLabel = (status: string) => {
    switch (status) {
      case 'rated': return null;
      case 'active': return 'активный';
      default: return status;
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            История запросов
          </CardTitle>
          <CardDescription>Все запросы по процессам этого проекта</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-6 text-center text-sm text-muted-foreground">Загрузка...</div>
          ) : sessions.length === 0 ? (
            <div className="text-center py-6">
              <MessageSquare className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">Нет запросов</p>
            </div>
          ) : (
            <div className="space-y-1">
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
                        <p className="text-xs text-muted-foreground truncate">{session.workflowName}</p>
                        {session.user_id !== user?.id && (
                          <p className="text-xs text-muted-foreground/70 flex items-center gap-1 mt-0.5">
                            <User className="w-3 h-3" />
                            {session.userName}
                          </p>
                        )}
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
        </CardContent>
      </Card>

      {/* Full conversation dialog */}
      <Dialog open={!!selectedSessionId} onOpenChange={open => !open && setSelectedSessionId(null)}>
        <DialogContent className="max-w-2xl h-[80vh] flex flex-col p-0 gap-0">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
            <div>
              <p className="text-sm font-semibold">{selectedSession?.stepName}</p>
              <p className="text-xs text-muted-foreground">{selectedSession?.workflowName}</p>
              {selectedSession && selectedSession.user_id !== user?.id && (
                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                  <User className="w-3 h-3" />
                  {selectedSession.userName}
                </p>
              )}
            </div>
            <div className="flex items-center gap-3">
              {selectedSession?.rating ? (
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
              ) : (
                <span className="text-xs text-muted-foreground">Без оценки</span>
              )}
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSelectedSessionId(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Messages */}
          <ScrollArea className="flex-1 min-h-0">
            <div className="p-4 space-y-3">
              {selectedSession?.rating_comment && (
                <p className="text-sm text-muted-foreground bg-secondary/20 rounded-lg p-3 italic">
                  {selectedSession.rating_comment}
                </p>
              )}
              {sessionMessages.map(msg => (
                <div
                  key={msg.id}
                  className={cn(
                    "rounded-lg p-3 text-sm",
                    msg.role === 'user'
                      ? "bg-primary/10 ml-8"
                      : "bg-secondary/30 mr-8"
                  )}
                >
                  {msg.role === 'assistant' ? (
                    <div className="flex items-start gap-2">
                      <img src={agentAvatar} alt="" className="w-5 h-5 rounded-md flex-shrink-0 mt-0.5" />
                      <div className="prose prose-sm dark:prose-invert max-w-none">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>
                    </div>
                  ) : (
                    <p>{msg.content}</p>
                  )}
                </div>
              ))}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}
