import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Star, MessageSquare, ChevronRight, User, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parseMessageFiles } from './ChatMessage';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import agentAvatar from '@/assets/agent-avatar.jpg';
import { ScrollArea } from '@/components/ui/scroll-area';

interface StepChatHistoryProps {
  stepId: string;
}

interface StepHistorySession {
  id: string;
  user_id: string;
  rating: number | null;
  rating_comment: string | null;
  created_at: string;
  updated_at: string;
  status: string;
  userName: string;
  userEmail?: string;
}

export function StepChatHistory({ stepId }: StepChatHistoryProps) {
  const { user } = useAuth();
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const { data: sessions = [] } = useQuery({
    queryKey: ['step-chat-history', stepId, user?.id],
    queryFn: async () => {
      // RLS controls visibility — editors/admins see all, regular users see own
      const { data, error } = await supabase
        .from('chat_sessions')
        .select('id, user_id, rating, rating_comment, created_at, updated_at, status')
        .eq('step_id', stepId)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      if (!data || data.length === 0) return [];

      // Fetch user display names and emails
      const userIds = [...new Set(data.map(s => s.user_id))];
      const [profilesRes, emailsRes] = await Promise.all([
        supabase.from('profiles').select('user_id, display_name').in('user_id', userIds),
        supabase.rpc('get_emails_by_user_ids', { _user_ids: userIds }),
      ]);

      const profileMap = new Map<string, string>();
      (profilesRes.data || []).forEach(p => {
        profileMap.set(p.user_id, p.display_name || 'Пользователь');
      });
      const emailMap = new Map<string, string>();
      (emailsRes.data || []).forEach((e: any) => {
        emailMap.set(e.user_id, e.email);
      });

      return data.map(s => ({
        ...s,
        userName: profileMap.get(s.user_id) || 'Пользователь',
        userEmail: emailMap.get(s.user_id) || undefined,
      })) as StepHistorySession[];
    },
    enabled: !!user?.id,
  });

  const { data: sessionMessages = [] } = useQuery({
    queryKey: ['step-chat-history-messages', selectedSessionId],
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

  if (sessions.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center">
          <MessageSquare className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">Нет диалогов</p>
        </div>
      </div>
    );
  }

  if (selectedSessionId && selectedSession) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-border/50">
          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setSelectedSessionId(null)}>
            ← Назад
          </Button>
          {selectedSession.user_id !== user?.id && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <User className="w-3 h-3" />
              {selectedSession.userEmail || selectedSession.userName}
            </span>
          )}
          <div className="flex items-center gap-1 ml-auto" />
        </div>
        <ScrollArea className="flex-1">
          <div className="p-4 space-y-3">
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
      </div>
    );
  }

  return (
    <ScrollArea className="flex-1">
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
                  <p className="text-xs text-muted-foreground">
                    {format(new Date(session.created_at), 'dd MMM yyyy, HH:mm', { locale: ru })}
                  </p>
                  {session.user_id !== user?.id && (
                    <p className="text-xs text-muted-foreground/70 flex items-center gap-1 mt-0.5">
                      <User className="w-3 h-3" />
                      {session.userEmail || session.userName}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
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
            </button>
          );
        })}
      </div>
    </ScrollArea>
  );
}

/** Hook to check if a step has any history sessions */
export function useStepHasHistory(stepId: string | undefined) {
  const { user } = useAuth();
  const { data: count = 0 } = useQuery({
    queryKey: ['step-has-history', stepId, user?.id],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('chat_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('step_id', stepId!);
      if (error) throw error;
      return count || 0;
    },
    enabled: !!stepId && !!user?.id,
  });
  return count > 0;
}
