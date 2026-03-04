import { useState, useRef, useEffect, useMemo } from 'react';
import stepSchemaImage from '@/assets/step-schema.png';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Send, Loader2, Sparkles, CheckCircle, Settings, ChevronDown, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import agentAvatar from '@/assets/agent-avatar.jpg';
import ReactMarkdown from 'react-markdown';
import { toast } from 'sonner';
import { PromptEditorDialog } from '@/components/domain/PromptEditorDialog';
import { useAuth } from '@/hooks/useAuth';
import { WorkflowStructurePreview, tryParseWorkflowStructure, type WorkflowStructure } from './WorkflowStructurePreview';
import { supabase } from '@/integrations/supabase/client';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface DomainOption {
  id: string;
  name: string;
  artifactsCount: number;
}

interface ArtifactInfo {
  id: string;
  name: string;
  description: string | null;
}

interface OntologyInfo {
  id: string;
  name: string;
}

interface DomainInfo {
  id: string;
  name: string;
  workflowExample: string | null;
}

interface CreateWorkflowAssistantProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectName: string;
  domainId?: string;
  domainName?: string;
  availableDomains?: DomainOption[];
  onWorkflowCreated: () => void;
}

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-workflow`;

// Helper to strip JSON code blocks from message content
function stripJsonBlocks(content: string): string {
  let cleaned = content.replace(/```json\s*[\s\S]*?```/g, '').trim();
  cleaned = cleaned.replace(/\{[\s\S]*?"workflow"[\s\S]*?"stages"[\s\S]*?\}/g, '').trim();
  return cleaned || content;
}

const INITIAL_PROMPT = `Привет! Я помогу создать новый рабочий процесс.

**Как устроен шаг процесса:**

- На **входе** — один или несколько Шаблонов
- На каждом шаге применяются **Лупы экспертов** — они задают экспертный контекст
- На **выходе** — всегда ровно один Шаблон

Если нужных Шаблонов нет — я предложу создать новые, они будут созданы автоматически.

Расскажите, пожалуйста:
1. **Какой процесс** вы хотите автоматизировать?
2. **Какие этапы** включает этот процесс?`;

export function CreateWorkflowAssistant({ 
  open, 
  onOpenChange, 
  projectId, 
  projectName,
  domainId: initialDomainId,
  domainName: initialDomainName,
  availableDomains = [],
  onWorkflowCreated 
}: CreateWorkflowAssistantProps) {
  const { isAdmin } = useAuth();
  
  // Domain selection state
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(initialDomainId || null);
  const [selectedDomainName, setSelectedDomainName] = useState<string>(initialDomainName || '');
  const [domainArtifacts, setDomainArtifacts] = useState<ArtifactInfo[]>([]);
  const [domainOntologies, setDomainOntologies] = useState<OntologyInfo[]>([]);
  const [domainInfo, setDomainInfo] = useState<DomainInfo | null>(null);
  const [artifactsLoadedForDomain, setArtifactsLoadedForDomain] = useState<string | null>(null);
  const [isLoadingArtifacts, setIsLoadingArtifacts] = useState(false);
  
  // Chat state
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [excludedNewArtifacts, setExcludedNewArtifacts] = useState<Set<string>>(new Set());
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Determine if we need domain selection
  const needsDomainSelection = !initialDomainId && availableDomains.length > 1;
  const hasDomainSelected = !!selectedDomainId;
  // Check if artifacts have been loaded for the currently selected domain
  const artifactsReady = artifactsLoadedForDomain === selectedDomainId;

  // Load domain info and artifacts when domain is selected
  useEffect(() => {
    if (!selectedDomainId) {
      setDomainArtifacts([]);
      setDomainOntologies([]);
      setDomainInfo(null);
      setArtifactsLoadedForDomain(null);
      return;
    }

    // Don't reload if already loaded for this domain
    if (artifactsLoadedForDomain === selectedDomainId) {
      return;
    }

    const loadDomainData = async () => {
      setIsLoadingArtifacts(true);
      try {
        // Load domain info with workflow_example
        const { data: domainData, error: domainError } = await supabase
          .from('domains')
          .select('id, name, workflow_example')
          .eq('id', selectedDomainId)
          .single();
        
        if (domainError) throw domainError;
        setDomainInfo({
          id: domainData.id,
          name: domainData.name,
          workflowExample: domainData.workflow_example
        });

        // Load artifacts
        const { data: artifactsData, error: artifactsError } = await supabase
          .from('artifacts')
          .select('id, name, description')
          .eq('domain_id', selectedDomainId)
          .order('name');
        
        if (artifactsError) throw artifactsError;
        setDomainArtifacts(artifactsData || []);

        // Load domain ontologies (expert lenses)
        const { data: ontologiesData, error: ontologiesError } = await supabase
          .from('ontologies')
          .select('id, name')
          .eq('domain_id', selectedDomainId)
          .eq('ontology_type', 'domain')
          .order('name');
        
        if (ontologiesError) throw ontologiesError;
        setDomainOntologies(ontologiesData || []);

        setArtifactsLoadedForDomain(selectedDomainId);
      } catch (error) {
        console.error('Failed to load domain data:', error);
        setDomainArtifacts([]);
        setDomainOntologies([]);
        setDomainInfo(null);
        setArtifactsLoadedForDomain(selectedDomainId); // Mark as loaded even on error
      } finally {
        setIsLoadingArtifacts(false);
      }
    };

    loadDomainData();
  }, [selectedDomainId, artifactsLoadedForDomain]);

  // Set initial domain if only one available or provided
  useEffect(() => {
    if (initialDomainId) {
      setSelectedDomainId(initialDomainId);
      setSelectedDomainName(initialDomainName || '');
    } else if (availableDomains.length === 1) {
      setSelectedDomainId(availableDomains[0].id);
      setSelectedDomainName(availableDomains[0].name);
    }
  }, [initialDomainId, initialDomainName, availableDomains]);

  // Initialize chat when domain is selected and artifacts are fully loaded
  useEffect(() => {
    // Only create initial message when artifacts have been loaded for this specific domain
    if (hasDomainSelected && artifactsReady && !isLoadingArtifacts && messages.length === 0) {
      // Create initial message with artifacts context and workflow example
      const artifactsList = domainArtifacts.length > 0
        ? `\n\n**Доступные Шаблоны домена "${selectedDomainName}":**\n${domainArtifacts.map(a => `- ${a.name}`).join('\n')}`
        : `\n\n*В домене "${selectedDomainName}" пока нет Шаблонов. Новые шаблоны будут созданы автоматически.*`;
      
      const ontologiesList = domainOntologies.length > 0
        ? `\n\n**Доступные Лупы экспертов:**\n${domainOntologies.map(o => `- ${o.name}`).join('\n')}`
        : '';
      
      const workflowExampleText = domainInfo?.workflowExample
        ? `\n\n**Пример рабочего процесса для этого домена:**\n> "${domainInfo.workflowExample}"`
        : '';
      
      setMessages([{ role: 'assistant', content: INITIAL_PROMPT + artifactsList + ontologiesList + workflowExampleText }]);
    }
  }, [hasDomainSelected, artifactsReady, isLoadingArtifacts, domainArtifacts, domainInfo, selectedDomainName, messages.length]);

  // Parse structure from the last assistant message
  const parsedStructure = useMemo(() => {
    const lastAssistantMsg = [...messages].reverse().find(m => m.role === 'assistant');
    if (!lastAssistantMsg) return null;
    return tryParseWorkflowStructure(lastAssistantMsg.content);
  }, [messages]);

  const hasStructure = !!parsedStructure;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (!open) {
      // Reset all state when dialog closes
      setMessages([]);
      setInput('');
      setIsCreating(false);
      setExcludedNewArtifacts(new Set());
      setDomainArtifacts([]);
      setDomainOntologies([]);
      setDomainInfo(null);
      setArtifactsLoadedForDomain(null);
      // Reset domain selection if it was dynamic
      if (!initialDomainId) {
        setSelectedDomainId(null);
        setSelectedDomainName('');
      }
    }
  }, [open, initialDomainId]);

  const handleSelectDomain = (domain: DomainOption) => {
    setSelectedDomainId(domain.id);
    setSelectedDomainName(domain.name);
    setArtifactsLoadedForDomain(null); // Reset to trigger artifact reload
    setMessages([]); // Reset messages to trigger reload with new artifacts
  };

  const sendMessage = async () => {
    if (!input.trim() || isLoading || !selectedDomainId) return;

    const userMessage: Message = { role: 'user', content: input.trim() };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    let assistantContent = '';

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

      const resp = await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ 
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
          projectId,
          projectName,
          domainId: selectedDomainId,
          domainName: selectedDomainName,
          artifacts: domainArtifacts,
          ontologies: domainOntologies,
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
    if (!selectedDomainId) {
      toast.error('Пожалуйста, выберите домен перед созданием процесса');
      return;
    }
    
    setIsCreating(true);
    try {
      // If user excluded some new artifacts, modify the last assistant message's JSON
      let messagesToSend = messages.map(m => ({ role: m.role, content: m.content }));
      if (excludedNewArtifacts.size > 0) {
        // Find last assistant message with JSON and filter newArtifacts
        const lastIdx = [...messagesToSend].reverse().findIndex(m => m.role === 'assistant');
        if (lastIdx >= 0) {
          const idx = messagesToSend.length - 1 - lastIdx;
          const content = messagesToSend[idx].content;
          const jsonMatch = content.match(/```json\s*([\s\S]*?)```/);
          if (jsonMatch) {
            try {
              const parsed = JSON.parse(jsonMatch[1]);
              if (parsed.newArtifacts) {
                parsed.newArtifacts = parsed.newArtifacts.filter(
                  (a: { name: string }) => !excludedNewArtifacts.has(a.name)
                );
              }
              const updatedJson = '```json\n' + JSON.stringify(parsed, null, 2) + '\n```';
              messagesToSend[idx] = {
                ...messagesToSend[idx],
                content: content.replace(/```json\s*[\s\S]*?```/, updatedJson)
              };
            } catch { /* ignore parse errors */ }
          }
        }
      }

      const { data: { session: createSession } } = await supabase.auth.getSession();
      const createToken = createSession?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

      const resp = await fetch(CHAT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${createToken}`,
        },
        body: JSON.stringify({ 
          messages: messagesToSend,
          projectId,
          domainId: selectedDomainId,
          artifacts: domainArtifacts,
          ontologies: domainOntologies,
          action: 'create'
        }),
      });

      const result = await resp.json();

      if (result.success) {
        toast.success('Рабочий процесс успешно создан!');
        onWorkflowCreated();
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Не удалось создать рабочий процесс');
      }
    } catch (error) {
      console.error('Create error:', error);
      toast.error('Ошибка при создании рабочего процесса');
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
                <div className="flex flex-col">
                  <span>Создание рабочего процесса</span>
                   <span className="text-xs font-normal text-muted-foreground">
                     {projectId === 'auto' ? (selectedDomainName || 'Выберите домен') : `${projectName} • ${selectedDomainName || 'Выберите домен'}`}
                   </span>
                </div>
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

          {/* Domain Selection Step */}
          {needsDomainSelection && !hasDomainSelected ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 space-y-4">
              <div className="text-center space-y-2">
                <h3 className="text-lg font-medium">Выберите домен</h3>
                <p className="text-sm text-muted-foreground">
                  Рабочий процесс будет использовать Документы выбранного домена
                </p>
              </div>
              
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-64 justify-between">
                    <span className="text-muted-foreground">Выберите домен...</span>
                    <ChevronDown className="w-4 h-4 ml-2" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-64">
                  {availableDomains.map((domain) => (
                    <DropdownMenuItem
                      key={domain.id}
                      onClick={() => handleSelectDomain(domain)}
                      className="flex items-center justify-between"
                    >
                      <span>{domain.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {domain.artifactsCount} док.
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : isLoadingArtifacts ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : (
            <>
              <ScrollArea className="flex-1 px-6" ref={scrollRef}>
                <div className="py-4 space-y-4">
                  {messages.map((message, index) => {
                    const messageStructure = message.role === 'assistant' 
                      ? tryParseWorkflowStructure(message.content) 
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
                              <WorkflowStructurePreview 
                                structure={messageStructure} 
                                excludedNewArtifacts={excludedNewArtifacts}
                                onToggleNewArtifact={(name) => {
                                  setExcludedNewArtifacts(prev => {
                                    const next = new Set(prev);
                                    if (next.has(name)) next.delete(name);
                                    else next.add(name);
                                    return next;
                                  });
                                }}
                              />
                            ) : (
                              <div className="prose prose-sm dark:prose-invert max-w-none">
                                {index === 0 && (
                                  <img 
                                    src={stepSchemaImage} 
                                    alt="Схема шага процесса" 
                                    className="rounded-lg border border-border my-2 max-w-[320px] w-full"
                                  />
                                )}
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
                    <div className="flex justify-start">
                      <div className="bg-muted rounded-lg px-4 py-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>

              <div className="px-6 py-4 border-t space-y-3">
                {hasStructure && (
                  <div className="flex items-center justify-between p-3 bg-primary/10 rounded-lg border border-primary/20">
                    <div className="flex items-center gap-2 text-sm">
                      <CheckCircle className="w-4 h-4 text-primary" />
                      <span>Структура процесса готова к созданию</span>
                    </div>
                    <Button 
                      onClick={handleCreate} 
                      disabled={isCreating}
                      size="sm"
                    >
                      {isCreating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin mr-2" />
                          Создаём...
                        </>
                      ) : (
                        'Создать процесс'
                      )}
                    </Button>
                  </div>
                )}
                
                <div className="flex gap-2">
                  <Textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Опишите ваш рабочий процесс..."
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
            </>
          )}
        </DialogContent>
      </Dialog>
      
      <PromptEditorDialog
        open={promptEditorOpen}
        onOpenChange={setPromptEditorOpen}
        promptName="workflow-creator"
      />
    </>
  );
}
