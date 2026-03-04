import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Send, Loader2, Sparkles, CheckCircle, X, Settings, Bot } from 'lucide-react';
import { cn } from '@/lib/utils';
import agentAvatar from '@/assets/agent-avatar.jpg';
import ReactMarkdown from 'react-markdown';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { PromptEditorDialog } from '@/components/domain/PromptEditorDialog';
import { DomainStructurePreview, tryParseDomainStructure } from '@/components/domain/DomainStructurePreview';
import { WorkflowStructurePreview, tryParseWorkflowStructure } from '@/components/workflow/WorkflowStructurePreview';
import type { Account } from '@/types/workflow';

type AssistantPhase = 'welcome' | 'create-domain' | 'create-workflow' | 'idle';

interface Message {
  role: 'user' | 'assistant' | 'system-action';
  content: string;
}

interface AIAssistantPanelProps {
  open: boolean;
  onClose: () => void;
  accounts: Account[];
  onDataRefresh: () => void;
  /** If set, immediately start in this phase */
  initialPhase?: AssistantPhase;
  /** Context for workflow creation */
  workflowContext?: {
    projectId: string;
    projectName: string;
    domainId?: string;
    domainName?: string;
  } | null;
  /** Context for domain creation */
  domainContext?: {
    accountId: string;
  } | null;
  /** Current UI selection context — used to auto-detect domain/project when user triggers workflow creation from idle */
  currentUIContext?: {
    selectedDomainId?: string | null;
    selectedProjectId?: string | null;
  } | null;
}

const DOMAIN_CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-domain`;
const WORKFLOW_CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-workflow`;

const WELCOME_MESSAGE = `👋 Привет! Я ваш AI-ассистент по настройке системы.

**Область знаний** — это фундамент работы. Она определяет:
- 📄 **Шаблоны** — типы документов, с которыми вы работаете
- 🔍 **Лупы экспертов** — экспертные перспективы для анализа документов
- 🔧 **Инструменты** — подключения к внешним сервисам

После создания области знаний мы настроим **рабочий процесс** — цепочку шагов, где каждый шаг трансформирует входные шаблоны в выходной через призму экспертных луп.

Готовы начать? Нажмите кнопку ниже или просто расскажите о вашей работе.`;

const DOMAIN_INITIAL = `Привет! Я помогу создать новую область знаний для вашей организации.

Расскажите, пожалуйста:
1. **В какой отрасли** вы работаете?
2. **Какие типы документов** вы обрабатываете?

Например: "Мы занимаемся юридическим консалтингом и работаем с договорами, судебными решениями и правовыми заключениями."`;

const WORKFLOW_INITIAL = `Отлично! Теперь настроим рабочий процесс.

**Как устроен шаг процесса:**
- На **входе** — один или несколько Шаблонов
- На каждом шаге применяются **Лупы экспертов**
- На **выходе** — всегда ровно один Шаблон

Расскажите:
1. **Какой процесс** вы хотите автоматизировать?
2. **Какие этапы** включает этот процесс?`;

function stripJsonBlocks(content: string): string {
  let cleaned = content.replace(/```json\s*[\s\S]*?```/g, '').trim();
  cleaned = cleaned.replace(/\{[\s\S]*?"domain"[\s\S]*?"artifacts"[\s\S]*?\}/g, '').trim();
  cleaned = cleaned.replace(/\{[\s\S]*?"workflow"[\s\S]*?"stages"[\s\S]*?\}/g, '').trim();
  return cleaned || content;
}

const STORAGE_KEY = 'ai-assistant-chat-history';

function loadPersistedState(): { messages: Message[]; phase: AssistantPhase } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.messages) && parsed.phase) return parsed;
  } catch { /* ignore */ }
  return null;
}

function persistState(messages: Message[], phase: AssistantPhase) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ messages, phase }));
  } catch { /* ignore */ }
}

export function AIAssistantPanel({ 
  open, 
  onClose, 
  accounts, 
  onDataRefresh,
  initialPhase,
  workflowContext,
  domainContext,
  currentUIContext,
}: AIAssistantPanelProps) {
  const { isAdmin } = useAuth();
  const persisted = useMemo(() => loadPersistedState(), []);
  const [phase, setPhase] = useState<AssistantPhase>(initialPhase || persisted?.phase || 'welcome');
  const [messages, setMessages] = useState<Message[]>(persisted?.messages || []);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const [currentPromptName, setCurrentPromptName] = useState('domain-creator');
  const scrollRef = useRef<HTMLDivElement>(null);

  // Workflow context state
  const [wfProjectId, setWfProjectId] = useState<string>('auto');
  const [wfProjectName, setWfProjectName] = useState<string>('');
  const [wfDomainId, setWfDomainId] = useState<string | undefined>();
  const [wfDomainName, setWfDomainName] = useState<string>('');
  const [wfArtifacts, setWfArtifacts] = useState<Array<{ id: string; name: string; description: string | null }>>([]);
  const [wfOntologies, setWfOntologies] = useState<Array<{ id: string; name: string }>>([]);

  // Domain context
  const accountId = domainContext?.accountId || accounts[0]?.id || '';

  // Track consumed initialPhase to avoid re-triggering
  const [consumedPhase, setConsumedPhase] = useState<string | null>(null);

  // Initialize messages based on phase
  useEffect(() => {
    if (!open) return;
    
    const phaseKey = `${initialPhase}-${workflowContext?.projectId || ''}`;
    
    if (initialPhase === 'create-domain' && consumedPhase !== phaseKey) {
      setConsumedPhase(phaseKey);
      setPhase('create-domain');
      setMessages([{ role: 'assistant', content: DOMAIN_INITIAL }]);
    } else if (initialPhase === 'create-workflow' && workflowContext && consumedPhase !== phaseKey) {
      setConsumedPhase(phaseKey);
      setPhase('create-workflow');
      setWfProjectId(workflowContext.projectId);
      setWfProjectName(workflowContext.projectName);
      setWfDomainId(workflowContext.domainId);
      setWfDomainName(workflowContext.domainName || '');
      loadWorkflowDomainData(workflowContext.domainId);
    } else if (messages.length === 0 && !persisted?.messages?.length) {
      // Check if user has domains
      const hasDomains = accounts.some(a => a.domains.length > 0);
      if (!hasDomains) {
        setPhase('welcome');
        setMessages([{ role: 'assistant', content: WELCOME_MESSAGE }]);
      } else {
        setPhase('idle');
        setMessages([{ role: 'assistant', content: '👋 Чем могу помочь? Я могу создать область знаний или настроить рабочий процесс.' }]);
      }
    }
  }, [open, initialPhase, workflowContext]);

  const loadWorkflowDomainData = async (domainId?: string) => {
    if (!domainId) return;
    try {
      const [artifactsRes, ontologiesRes] = await Promise.all([
        supabase.from('artifacts').select('id, name, description').eq('domain_id', domainId).order('name'),
        supabase.from('ontologies').select('id, name').eq('domain_id', domainId).eq('ontology_type', 'domain').order('name'),
      ]);
      setWfArtifacts(artifactsRes.data || []);
      setWfOntologies(ontologiesRes.data || []);

      // Build initial message with context
      const artifactsList = (artifactsRes.data?.length || 0) > 0
        ? `\n\n**Доступные Шаблоны:**\n${artifactsRes.data!.map(a => `- ${a.name}`).join('\n')}`
        : '\n\n*Шаблонов пока нет — новые будут созданы автоматически.*';
      const ontologiesList = (ontologiesRes.data?.length || 0) > 0
        ? `\n\n**Доступные Лупы экспертов:**\n${ontologiesRes.data!.map(o => `- ${o.name}`).join('\n')}`
        : '';

      setMessages([{ role: 'assistant', content: WORKFLOW_INITIAL + artifactsList + ontologiesList }]);
    } catch (e) {
      console.error('Failed to load domain data:', e);
      setMessages([{ role: 'assistant', content: WORKFLOW_INITIAL }]);
    }
  };

  // Parse structures from last assistant message
  const lastAssistantMsg = useMemo(() => {
    return [...messages].reverse().find(m => m.role === 'assistant');
  }, [messages]);

  const domainStructure = useMemo(() => {
    if (phase !== 'create-domain' || !lastAssistantMsg) return null;
    return tryParseDomainStructure(lastAssistantMsg.content);
  }, [phase, lastAssistantMsg]);

  const workflowStructure = useMemo(() => {
    if (phase !== 'create-workflow' || !lastAssistantMsg) return null;
    return tryParseWorkflowStructure(lastAssistantMsg.content);
  }, [phase, lastAssistantMsg]);

  const hasStructure = !!domainStructure || !!workflowStructure;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Persist messages & phase to localStorage
  useEffect(() => {
    if (messages.length > 0) {
      persistState(messages, phase);
    }
  }, [messages, phase]);

  const getChatUrl = () => {
    if (phase === 'create-domain') return DOMAIN_CHAT_URL;
    if (phase === 'create-workflow') return WORKFLOW_CHAT_URL;
    return DOMAIN_CHAT_URL; // fallback
  };

  const getRequestBody = (msgs: Message[]) => {
    const cleanMsgs = msgs.filter(m => m.role !== 'system-action').map(m => ({ role: m.role, content: m.content }));
    
    if (phase === 'create-domain') {
      return { messages: cleanMsgs };
    }
    if (phase === 'create-workflow') {
      return {
        messages: cleanMsgs,
        projectId: wfProjectId,
        projectName: wfProjectName,
        domainId: wfDomainId,
        domainName: wfDomainName,
        artifacts: wfArtifacts,
        ontologies: wfOntologies,
      };
    }
    return { messages: cleanMsgs };
  };

  const sendMessage = async (overrideInput?: string) => {
    const text = overrideInput || input.trim();
    if (!text || isLoading) return;

    // If in welcome/idle, detect intent and switch phase
    if (phase === 'welcome' || phase === 'idle') {
      const lower = text.toLowerCase();
      if (lower.includes('домен') || lower.includes('област') || lower.includes('создать') || lower.includes('начать') || lower.includes('отрасл')) {
        setPhase('create-domain');
        setMessages(prev => [
          ...prev,
          { role: 'user', content: text },
          { role: 'assistant', content: DOMAIN_INITIAL },
        ]);
        setInput('');
        return;
      }
      if (lower.includes('процесс') || lower.includes('workflow') || lower.includes('воркфлоу')) {
        // Start workflow creation with context-aware domain/project selection
        const allDomains = accounts.flatMap(a => a.domains);
        if (allDomains.length === 0) {
          setMessages(prev => [
            ...prev,
            { role: 'user', content: text },
            { role: 'assistant', content: 'Сначала нужно создать область знаний. Давайте начнём с этого!' },
          ]);
          setPhase('create-domain');
          setMessages(prev => [...prev, { role: 'assistant', content: DOMAIN_INITIAL }]);
          setInput('');
          return;
        }

        // Try to use current UI context for domain/project selection
        const contextDomainId = currentUIContext?.selectedDomainId;
        const contextProjectId = currentUIContext?.selectedProjectId;

        let targetDomain = allDomains[0]; // fallback
        let targetProject: { id: string; name: string } | null = null;

        if (contextDomainId) {
          const found = allDomains.find(d => d.id === contextDomainId);
          if (found) targetDomain = found;
        }

        if (contextProjectId) {
          const allProjects = accounts.flatMap(a => a.domains.flatMap(d => d.projects));
          const foundProject = allProjects.find(p => p.id === contextProjectId);
          if (foundProject) {
            targetProject = foundProject;
            // Also resolve domain from project
            const projectDomain = allDomains.find(d => d.projects.some(p => p.id === contextProjectId));
            if (projectDomain) targetDomain = projectDomain;
          }
        }

        if (!targetProject) {
          // Pick first project from target domain, or 'auto'
          const domainProjects = targetDomain.projects || [];
          targetProject = domainProjects[0] || null;
        }

        setWfProjectId(targetProject?.id || 'auto');
        setWfProjectName(targetProject?.name || 'Авто');
        setWfDomainId(targetDomain.id);
        setWfDomainName(targetDomain.name);
        setPhase('create-workflow');
        setMessages(prev => [...prev, { role: 'user', content: text }]);
        setInput('');
        loadWorkflowDomainData(targetDomain.id);
        return;
      }
      // Default: switch to domain creation for any other input
      setPhase('create-domain');
      // Don't return - fall through to send to the domain creation agent
    }

    const userMessage: Message = { role: 'user', content: text };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    let assistantContent = '';

    try {
      const resp = await fetch(getChatUrl(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify(getRequestBody(newMessages)),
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
                  return prev.map((m, i) => i === prev.length - 1 ? { ...m, content: assistantContent } : m);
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
      const url = getChatUrl();
      const cleanMsgs = messages.filter(m => m.role !== 'system-action').map(m => ({ role: m.role, content: m.content }));
      
      let body: Record<string, unknown>;
      if (phase === 'create-domain') {
        body = { messages: cleanMsgs, accountId, action: 'create', generationOptions: { generateOntologies: true } };
      } else {
        body = {
          messages: cleanMsgs,
          projectId: wfProjectId,
          domainId: wfDomainId,
          artifacts: wfArtifacts,
          ontologies: wfOntologies,
          action: 'create',
        };
      }

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify(body),
      });

      const result = await resp.json();

      if (result.success) {
        onDataRefresh();
        
        if (phase === 'create-domain') {
          toast.success('Область знаний создана!');
          toast.info('Запущена генерация луп экспертов...');
          
          // Transition to workflow creation
          setMessages(prev => [
            ...prev,
            { role: 'system-action', content: '✅ Область знаний успешно создана!' },
            { role: 'assistant', content: `Отлично! Область знаний создана и генерация луп экспертов запущена.\n\nТеперь давайте создадим **рабочий процесс**. Хотите продолжить?` },
          ]);
          setPhase('idle'); // Wait for user to confirm
        } else {
          toast.success('Рабочий процесс создан и полностью настроен!');
          setMessages(prev => [
            ...prev,
            { role: 'system-action', content: '✅ Рабочий процесс создан!' },
            { role: 'assistant', content: 'Рабочий процесс создан и полностью готов к работе! Все шаги настроены с входными/выходными шаблонами и лупами экспертов.\n\nМогу помочь с чем-то ещё?' },
          ]);
          setPhase('idle');
        }
      } else {
        toast.error(result.error || 'Не удалось создать');
      }
    } catch (error) {
      console.error('Create error:', error);
      toast.error('Ошибка при создании');
    } finally {
      setIsCreating(false);
    }
  };

  const handleStartDomainCreation = () => {
    setPhase('create-domain');
    setMessages(prev => [...prev, { role: 'assistant', content: DOMAIN_INITIAL }]);
  };

  const handleStartWorkflowCreation = () => {
    const allDomains = accounts.flatMap(a => a.domains);
    if (allDomains.length === 0) {
      toast.error('Сначала создайте область знаний');
      return;
    }

    // Use current UI context to pick domain/project
    const contextDomainId = currentUIContext?.selectedDomainId;
    const contextProjectId = currentUIContext?.selectedProjectId;

    let targetDomain = allDomains[0];
    let targetProject: { id: string; name: string } | null = null;

    if (contextDomainId) {
      const found = allDomains.find(d => d.id === contextDomainId);
      if (found) targetDomain = found;
    }

    if (contextProjectId) {
      const allProjects = accounts.flatMap(a => a.domains.flatMap(d => d.projects));
      const foundProject = allProjects.find(p => p.id === contextProjectId);
      if (foundProject) {
        targetProject = foundProject;
        const projectDomain = allDomains.find(d => d.projects.some(p => p.id === contextProjectId));
        if (projectDomain) targetDomain = projectDomain;
      }
    }

    if (!targetProject) {
      const domainProjects = targetDomain.projects || [];
      targetProject = domainProjects[0] || null;
    }

    setWfProjectId(targetProject?.id || 'auto');
    setWfProjectName(targetProject?.name || 'Авто');
    setWfDomainId(targetDomain.id);
    setWfDomainName(targetDomain.name);
    setPhase('create-workflow');
    loadWorkflowDomainData(targetDomain.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Reset consumed phase when panel closes so re-opening works
  useEffect(() => {
    if (!open) {
      setConsumedPhase(null);
    }
  }, [open]);

  if (!open) return null;

  const phaseLabel = phase === 'create-domain' ? 'Создание области знаний' 
    : phase === 'create-workflow' ? 'Создание рабочего процесса'
    : 'AI Ассистент';

  return (
    <>
      <div className="w-[400px] h-full border-l border-border bg-background flex flex-col flex-shrink-0">
        {/* Header */}
        <div className="px-4 py-3 border-b flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center">
              <Bot className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-medium">{phaseLabel}</h3>
              {phase === 'create-workflow' && wfDomainName && (
                <p className="text-[10px] text-muted-foreground">
                  {wfProjectName && wfProjectName !== 'Авто' ? `${wfDomainName} • ${wfProjectName}` : wfDomainName}
                </p>
              )}
              {phase === 'create-domain' && (
                <p className="text-[10px] text-muted-foreground">Настройка шаблонов и экспертных луп</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {isAdmin && (phase === 'create-domain' || phase === 'create-workflow') && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => {
                  setCurrentPromptName(phase === 'create-domain' ? 'domain-creator' : 'workflow-creator');
                  setPromptEditorOpen(true);
                }}
                title="Настроить промпт"
              >
                <Settings className="w-3.5 h-3.5" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Messages */}
        <ScrollArea className="flex-1 px-4" ref={scrollRef}>
          <div className="py-4 space-y-3">
            {messages.map((message, index) => {
              if (message.role === 'system-action') {
                return (
                  <div key={index} className="flex justify-center">
                    <span className="text-xs text-muted-foreground bg-muted px-3 py-1 rounded-full">
                      {message.content}
                    </span>
                  </div>
                );
              }

              const msgDomainStructure = message.role === 'assistant' && phase === 'create-domain'
                ? tryParseDomainStructure(message.content) : null;
              const msgWorkflowStructure = message.role === 'assistant' && phase === 'create-workflow'
                ? tryParseWorkflowStructure(message.content) : null;

              return (
                <div
                  key={index}
                  className={cn(
                    "flex gap-2",
                    message.role === 'user' ? "justify-end" : "justify-start"
                  )}
                >
                  {message.role === 'assistant' && (
                    <img src={agentAvatar} alt="AI" className="w-6 h-6 rounded-full flex-shrink-0 object-cover mt-1" />
                  )}
                  <div
                    className={cn(
                      "max-w-[90%] rounded-lg px-3 py-2",
                      message.role === 'user'
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted"
                    )}
                  >
                    {message.role === 'assistant' ? (
                      msgDomainStructure ? (
                        <DomainStructurePreview structure={msgDomainStructure} />
                      ) : msgWorkflowStructure ? (
                        <WorkflowStructurePreview structure={msgWorkflowStructure} />
                      ) : (
                        <div className="prose prose-sm dark:prose-invert max-w-none text-xs">
                          <ReactMarkdown>{stripJsonBlocks(message.content)}</ReactMarkdown>
                        </div>
                      )
                    ) : (
                      <p className="text-xs whitespace-pre-wrap">{message.content}</p>
                    )}
                  </div>
                </div>
              );
            })}
            {isLoading && messages[messages.length - 1]?.role === 'user' && (
              <div className="flex gap-2 justify-start">
                <img src={agentAvatar} alt="AI" className="w-6 h-6 rounded-full flex-shrink-0 object-cover mt-1" />
                <div className="bg-muted rounded-lg px-3 py-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="px-4 py-3 border-t space-y-2 flex-shrink-0">
          {/* Welcome actions */}
          {phase === 'welcome' && (
            <div className="flex flex-col gap-2">
              <Button onClick={handleStartDomainCreation} className="w-full" size="sm">
                <Sparkles className="w-4 h-4 mr-2" />
                Создать область знаний
              </Button>
            </div>
          )}

          {/* Idle actions - after domain created */}
          {phase === 'idle' && accounts.some(a => a.domains.length > 0) && (
            <div className="flex gap-2">
              <Button onClick={handleStartDomainCreation} variant="outline" size="sm" className="flex-1 text-xs">
                + Область знаний
              </Button>
              <Button onClick={handleStartWorkflowCreation} variant="outline" size="sm" className="flex-1 text-xs">
                + Рабочий процесс
              </Button>
            </div>
          )}

          {/* Create button when structure is ready */}
          {hasStructure && (
            <div className="flex items-center justify-between p-2 bg-primary/10 rounded-lg border border-primary/20">
              <div className="flex items-center gap-1.5 text-xs">
                <CheckCircle className="w-3.5 h-3.5 text-primary" />
                <span>Готово к созданию</span>
              </div>
              <Button onClick={handleCreate} disabled={isCreating} size="sm" className="h-7 text-xs">
                {isCreating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Создать'}
              </Button>
            </div>
          )}

          {/* Input */}
          <div className="flex gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                phase === 'welcome' ? 'Расскажите о вашей работе...'
                : phase === 'create-domain' ? 'Опишите вашу отрасль...'
                : phase === 'create-workflow' ? 'Опишите процесс...'
                : 'Напишите сообщение...'
              }
              className="min-h-[50px] resize-none text-sm"
              disabled={isLoading}
            />
            <Button
              onClick={() => sendMessage()}
              disabled={!input.trim() || isLoading}
              size="icon"
              className="h-[50px] w-[50px] flex-shrink-0"
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>
        </div>
      </div>

      <PromptEditorDialog
        open={promptEditorOpen}
        onOpenChange={setPromptEditorOpen}
        promptName={currentPromptName}
      />
    </>
  );
}
