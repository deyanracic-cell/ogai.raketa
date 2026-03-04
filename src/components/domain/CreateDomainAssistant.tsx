import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Send, Loader2, Sparkles, CheckCircle, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';
import agentAvatar from '@/assets/agent-avatar.jpg';
import ReactMarkdown from 'react-markdown';
import { toast } from 'sonner';
import { DomainStructurePreview, tryParseDomainStructure } from './DomainStructurePreview';
import { PromptEditorDialog } from './PromptEditorDialog';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}


interface CreateDomainAssistantProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
  onDomainCreated: () => void;
}

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-domain`;

// Helper to strip JSON code blocks from message content
function stripJsonBlocks(content: string): string {
  // Remove ```json ... ``` blocks
  let cleaned = content.replace(/```json\s*[\s\S]*?```/g, '').trim();
  // Remove standalone JSON objects that look like domain structures
  cleaned = cleaned.replace(/\{[\s\S]*?"domain"[\s\S]*?"artifacts"[\s\S]*?\}/g, '').trim();
  return cleaned || content;
}

function buildInitialPrompt(existingDomains: string[]): string {
  const base = `Привет! Я помогу создать новую область знаний для вашей организации.

Расскажите, пожалуйста:
1. **В какой отрасли** вы работаете?
2. **Какие типы документов** вы обрабатываете?`;

  if (existingDomains.length > 0) {
    // Generate a contextual example based on existing domains
    const domainsList = existingDomains.join(', ');
    return `${base}

У вас уже есть: **${domainsList}**. Вы можете добавить смежное направление или новую сферу.

Например: _"Хочу добавить область для предпродакшена / маркетинга / аналитики..."_ — опишите своими словами.`;
  }

  return `${base}

Например: "Мы занимаемся юридическим консалтингом и работаем с договорами, судебными решениями и правовыми заключениями."`;
}

export function CreateDomainAssistant({ open, onOpenChange, accountId, onDomainCreated }: CreateDomainAssistantProps) {
  const { isAdmin } = useAuth();
  const [existingDomains, setExistingDomains] = useState<string[]>([]);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: buildInitialPrompt([]) }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Fetch existing domains for the account
  useEffect(() => {
    if (!open || !accountId) return;
    const fetchDomains = async () => {
      const { data } = await supabase
        .from('domains')
        .select('name')
        .eq('account_id', accountId);
      const names = (data || []).map(d => d.name);
      setExistingDomains(names);
      setMessages([{ role: 'assistant', content: buildInitialPrompt(names) }]);
    };
    fetchDomains();
  }, [open, accountId]);

  // Parse structure from the last assistant message
  const parsedStructure = useMemo(() => {
    const lastAssistantMsg = [...messages].reverse().find(m => m.role === 'assistant');
    if (!lastAssistantMsg) return null;
    return tryParseDomainStructure(lastAssistantMsg.content);
  }, [messages]);

  const hasStructure = !!parsedStructure;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (!open) {
      setInput('');
      setIsCreating(false);
    }
  }, [open]);



  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: Message = { role: 'user', content: input.trim() };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    let assistantContent = '';

    try {
      const resp = await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ 
          messages: newMessages.map(m => ({ role: m.role, content: m.content }))
        }),
      });

      if (!resp.ok) {
        const error = await resp.json();
        throw new Error(error.error || 'Failed to get response');
      }

      if (!resp.body) throw new Error('No response body');

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let textBuffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        textBuffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = textBuffer.indexOf('\n')) !== -1) {
          let line = textBuffer.slice(0, newlineIndex);
          textBuffer = textBuffer.slice(newlineIndex + 1);

          if (line.endsWith('\r')) line = line.slice(0, -1);
          if (line.startsWith(':') || line.trim() === '') continue;
          if (!line.startsWith('data: ')) continue;

          const jsonStr = line.slice(6).trim();
          if (jsonStr === '[DONE]') break;

          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) {
              assistantContent += content;
              setMessages(prev => {
                const last = prev[prev.length - 1];
                if (last?.role === 'assistant' && prev.length > 1 && prev[prev.length - 2]?.role === 'user') {
                  return prev.map((m, i) => 
                    i === prev.length - 1 ? { ...m, content: assistantContent } : m
                  );
                }
                return [...prev, { role: 'assistant', content: assistantContent }];
              });
            }
          } catch {
            textBuffer = line + '\n' + textBuffer;
            break;
          }
        }
      }

    } catch (error) {
      console.error('Chat error:', error);
      toast.error('Ошибка при получении ответа');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreate = async () => {
    setIsCreating(true);
    try {
      const resp = await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ 
          messages: messages.map(m => ({ role: m.role, content: m.content })),
          accountId,
          action: 'create',
          generationOptions: { generateOntologies: true },
        }),
      });

      const result = await resp.json();

      if (result.success) {
        toast.success('Область знаний создана!');
        toast.info('Запущена генерация луп экспертов...');
        
        onDomainCreated();
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Не удалось создать область знаний');
      }
    } catch (error) {
      console.error('Create error:', error);
      toast.error('Ошибка при создании области знаний');
    } finally {
      setIsCreating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl h-[80vh] flex flex-col p-0">
          <DialogHeader className="px-6 py-4 border-b">
            <DialogTitle className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-primary" />
                Создание области знаний
              </div>
              {isAdmin && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setPromptEditorOpen(true)}
                  title="Настроить промпт"
                >
                  <Settings className="w-4 h-4" />
                </Button>
              )}
            </DialogTitle>
          </DialogHeader>

        <ScrollArea className="flex-1 px-6" ref={scrollRef}>
          <div className="py-4 space-y-4">
            {messages.map((message, index) => {
              // Check if this message contains a parseable structure
              const messageStructure = message.role === 'assistant' 
                ? tryParseDomainStructure(message.content) 
                : null;
              
              return (
                <div
                  key={index}
                  className={cn(
                    "flex gap-2",
                    message.role === 'user' ? "justify-end" : "justify-start"
                  )}
                >
                  {message.role === 'assistant' && (
                    <img src={agentAvatar} alt="AI" className="w-7 h-7 rounded-full flex-shrink-0 object-cover mt-1" />
                  )}
                  <div
                    className={cn(
                      "max-w-[85%] rounded-lg px-4 py-2",
                      message.role === 'user'
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted"
                    )}
                  >
                    {message.role === 'assistant' ? (
                      messageStructure ? (
                        <DomainStructurePreview structure={messageStructure} />
                      ) : (
                        <div className="prose prose-sm dark:prose-invert max-w-none">
                          <ReactMarkdown>{stripJsonBlocks(message.content)}</ReactMarkdown>
                        </div>
                      )
                    ) : (
                      <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                    )}
                  </div>
                </div>
              );
            })}
            {isLoading && messages[messages.length - 1]?.role === 'user' && (
              <div className="flex gap-2 justify-start">
                <img src={agentAvatar} alt="AI" className="w-7 h-7 rounded-full flex-shrink-0 object-cover mt-1" />
                <div className="bg-muted rounded-lg px-4 py-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="px-6 py-4 border-t space-y-3">
          {hasStructure && (
            <div className="space-y-3 p-3 bg-primary/10 rounded-lg border border-primary/20">
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle className="w-4 h-4 text-primary" />
                <span>Структура готова к созданию</span>
              </div>
              
              <Button 
                onClick={handleCreate} 
                disabled={isCreating}
                className="w-full"
              >
                {isCreating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Создаём...
                  </>
                ) : (
                  'Создать'
                )}
              </Button>
            </div>
          )}
          
          <div className="flex gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Опишите вашу отрасль и документы..."
              className="min-h-[60px] resize-none"
              disabled={isLoading}
            />
            <Button 
              onClick={sendMessage} 
              disabled={!input.trim() || isLoading}
              size="icon"
              className="h-[60px] w-[60px]"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </Button>
          </div>
        </div>
        </DialogContent>
      </Dialog>
      
      <PromptEditorDialog
        open={promptEditorOpen}
        onOpenChange={setPromptEditorOpen}
        promptName="domain-creator"
      />
    </>
  );
}
