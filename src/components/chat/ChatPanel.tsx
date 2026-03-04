import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import type { Step, Artifact, ChatMessage as ChatMessageType, Ontology } from '@/types/workflow';
import { ChatMessage } from './ChatMessage';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Upload, FileText, X, Sparkles, MessageSquare, FileOutput, Network, Check, Eye, FileInput, Paperclip, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import agentAvatar from '@/assets/agent-avatar.jpg';
import { RatingDialog } from './RatingDialog';
import { useAuth } from '@/hooks/useAuth';
import { StepChatHistory, useStepHasHistory } from './StepChatHistory';
import { useQueryClient } from '@tanstack/react-query';
import { History } from 'lucide-react';

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat`;

interface ChatPanelProps {
  step: Step | null;
  isLoadingArtifacts?: boolean;
}

// Store files per step (persists during session)
const filesPerStep = new Map<string, File[]>();

export function ChatPanel({ step, isLoadingArtifacts }: ChatPanelProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'chat' | 'history'>('chat');
  const [selectedOutputId, setSelectedOutputId] = useState<string | null>(null);
  const [selectedOntologyIds, setSelectedOntologyIds] = useState<Set<string>>(new Set());
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [awaitingAction, setAwaitingAction] = useState(false);
  const [showRatingDialog, setShowRatingDialog] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const prevStepIdRef = useRef<string | null>(null);

  // Step configuration for dynamic description
  const [stepOntologyNames, setStepOntologyNames] = useState<string[]>([]);
  const [stepToolNames, setStepToolNames] = useState<string[]>([]);

  // Check if file is expected (for hint text only, no longer blocks chat)
  const hasHistory = useStepHasHistory(step?.id);

  const isFileExpected = step?.inputArtifacts && step.inputArtifacts.length > 0 && uploadedFiles.length === 0;

  const selectedOutput = step?.outputArtifacts.find(a => a.id === selectedOutputId) || null;

  // Check if chat is ready: file uploaded + output selected + has ontology
  const hasOntologySelected = selectedOntologyIds.size > 0;
  const isChatReady = selectedOutput && hasOntologySelected;

  // Get available ontologies from output artifacts
  const availableOntologies = useMemo(() => {
    if (!step) return [];
    const ontologies: { id: string; name: string; artifactName: string }[] = [];
    step.outputArtifacts.forEach(artifact => {
      artifact.ontologies?.forEach(onto => {
        ontologies.push({
          id: onto.id,
          name: onto.name,
          artifactName: artifact.name,
        });
      });
    });
    return ontologies;
  }, [step]);

  // Get concept cloud from selected ontologies
  const conceptCloud = useMemo(() => {
    if (!step) return [];
    const concepts: string[] = [];
    step.outputArtifacts.forEach(artifact => {
      artifact.ontologies?.forEach(onto => {
        if (selectedOntologyIds.has(onto.id)) {
          concepts.push(...onto.conceptCloud);
        }
      });
    });
    return [...new Set(concepts)];
  }, [step, selectedOntologyIds]);

  // Save/restore file when step changes + load step config
  useEffect(() => {
    // Save current files for previous step
    if (prevStepIdRef.current && uploadedFiles.length > 0) {
      filesPerStep.set(prevStepIdRef.current, uploadedFiles);
    }
    
    if (step) {
      // Restore files for new step if exists
      const savedFiles = filesPerStep.get(step.id);
      setUploadedFiles(savedFiles || []);
      
      setSelectedOutputId(step.outputArtifacts[0]?.id || null);
      // Select all ontologies by default
      const allIds = new Set<string>();
      step.outputArtifacts.forEach(a => {
        a.ontologies?.forEach(onto => {
          allIds.add(onto.id);
        });
      });
      setSelectedOntologyIds(allIds);
      setActiveTab('chat');
      
      prevStepIdRef.current = step.id;

      // Load step ontologies and agent tools for description
      loadStepConfig(step.id);

      // Load last active (unrated) session for this user & step
      loadActiveSession(step.id);
    }
  }, [step?.id, user?.id]);

  const loadActiveSession = async (stepId: string) => {
    if (!user) {
      setMessages([]);
      setCurrentSessionId(null);
      setAwaitingAction(false);
      return;
    }
    try {
      // Find the last active (not rated) session for this user on this step
      const { data: session } = await supabase
        .from('chat_sessions')
        .select('id, status')
        .eq('step_id', stepId)
        .eq('user_id', user.id)
        .eq('status', 'active')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (session) {
        // Load messages for this session
        const { data: msgs } = await supabase
          .from('chat_messages')
          .select('id, role, content, created_at')
          .eq('session_id', session.id)
          .order('created_at', { ascending: true });

        if (msgs && msgs.length > 0) {
          setCurrentSessionId(session.id);
          setMessages(msgs.map(m => ({
            id: m.id,
            role: m.role as 'user' | 'assistant' | 'system',
            content: m.content,
            timestamp: new Date(m.created_at),
          })));
          // If the last message is from assistant, show action buttons
          const lastMsg = msgs[msgs.length - 1];
          setAwaitingAction(lastMsg.role === 'assistant');
          return;
        }
      }

      // No active session found — start fresh
      setMessages([]);
      setCurrentSessionId(null);
      setAwaitingAction(false);
    } catch (e) {
      console.error('Error loading active session:', e);
      setMessages([]);
      setCurrentSessionId(null);
      setAwaitingAction(false);
    }
  };

  const loadStepConfig = async (stepId: string) => {
    try {
      const { data, error } = await supabase.rpc('get_step_configuration', { _step_id: stepId });
      if (error) throw error;
      const config = data as any;
      
      const names = (config?.domain_ontologies || [])
        .filter((o: any) => (config?.ontology_ids || []).includes(o.id))
        .map((o: any) => o.name);
      setStepOntologyNames(names);

      setStepToolNames(config?.agent?.tools || []);
    } catch (e) {
      console.error('Error loading step config:', e);
    }
  };

  // Build dynamic agent description
  const agentDescription = useMemo(() => {
    if (!step) return '';
    const outputName = step.outputArtifacts[0]?.name;
    const inputNames = step.inputArtifacts.map(a => `«${a.name}»`);
    const parts: string[] = [];

    if (outputName) {
      parts.push(`Агент генерирует «${outputName}»`);
    }
    if (stepOntologyNames.length > 0) {
      parts.push(`через призму ${stepOntologyNames.map(n => `«${n}»`).join(', ')}`);
    }
    if (inputNames.length > 0) {
      parts.push(`на основе ${inputNames.join(', ')}`);
    }
    if (stepToolNames.length > 0) {
      parts.push(`используя ${stepToolNames.map(n => `«${n}»`).join(', ')}`);
    }

    return parts.join(' ');
  }, [step, stepOntologyNames, stepToolNames]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px';
    }
  }, [inputValue]);

  const handleSend = useCallback(async () => {
    if (!step || !user || isLoading || (!inputValue.trim() && uploadedFiles.length === 0)) return;

    const messageContent = inputValue.trim() || "Обработай загруженный документ";
    
    const userMessage: ChatMessageType = {
      id: crypto.randomUUID(),
      role: 'user',
      content: messageContent,
      timestamp: new Date(),
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInputValue('');
    setIsLoading(true);

    let assistantContent = "";

    try {
      // Ensure session exists
      let sessionId = currentSessionId;
      if (!sessionId) {
        const { data: session, error: sessionError } = await supabase
          .from('chat_sessions')
          .insert({
            step_id: step.id,
            user_id: user.id,
            selected_output_artifact_id: selectedOutputId,
            status: 'active',
          })
          .select('id')
          .single();
        if (sessionError) throw sessionError;
        sessionId = session.id;
        setCurrentSessionId(sessionId);
      }

      // Save user message to DB (include file names if attached)
      let savedContent = messageContent;
      if (uploadedFiles.length > 0) {
        const fileNames = uploadedFiles.map(f => f.name).join(',');
        savedContent = `<!--files:${fileNames}-->\n${messageContent}`;
      }
      await supabase.from('chat_messages').insert({
        session_id: sessionId,
        role: 'user' as const,
        content: savedContent,
      });

      // Read all file contents — binary files sent as base64, text files as text
      let documentContent: string | undefined;
      let fileAttachments: { name: string; mimeType: string; base64: string }[] | undefined;
      if (uploadedFiles.length > 0) {
        const BINARY_TYPES = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword'];
        const textParts: string[] = [];
        const binaryParts: { name: string; mimeType: string; base64: string }[] = [];

        await Promise.all(uploadedFiles.map(async (f) => {
          if (BINARY_TYPES.includes(f.type) || f.name.endsWith('.pdf') || f.name.endsWith('.docx')) {
            const buf = await f.arrayBuffer();
            const bytes = new Uint8Array(buf);
            let binary = '';
            for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
            binaryParts.push({ name: f.name, mimeType: f.type || 'application/octet-stream', base64: btoa(binary) });
          } else {
            try {
              const text = await f.text();
              textParts.push(`--- ${f.name} ---\n${text}`);
            } catch {
              console.log(`Could not read ${f.name} as text`);
            }
          }
        }));

        if (textParts.length > 0) {
          documentContent = textParts.join('\n\n');
          if (documentContent.length > 10000) {
            documentContent = documentContent.substring(0, 10000) + "\n...[документ обрезан]";
          }
        }
        if (binaryParts.length > 0) {
          fileAttachments = binaryParts;
        }
      }

      // Get user session for auth token
      const { data: { session: authSession } } = await supabase.auth.getSession();
      const authToken = authSession?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

      const response = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
          stepId: step.id,
          outputArtifactName: selectedOutput?.name,
          conceptCloud,
          documentContent,
          fileAttachments,
          selectedOntologyIds: Array.from(selectedOntologyIds),
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        if (response.status === 429) {
          toast.error("Превышен лимит запросов. Попробуйте позже.");
        } else if (response.status === 402) {
          toast.error("Недостаточно токенов на балансе. Обратитесь к администратору для пополнения.");
        } else {
          toast.error(errorData.error || "Ошибка AI-сервиса");
        }
        setIsLoading(false);
        return;
      }

      if (!response.body) {
        throw new Error("No response body");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let textBuffer = "";

      // Create initial assistant message
      const assistantMessage: ChatMessageType = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, assistantMessage]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        textBuffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
          let line = textBuffer.slice(0, newlineIndex);
          textBuffer = textBuffer.slice(newlineIndex + 1);

          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;

          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") break;

          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (content) {
              assistantContent += content;
              setMessages(prev => {
                const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (updated[lastIdx]?.role === 'assistant') {
                  updated[lastIdx] = { ...updated[lastIdx], content: assistantContent };
                }
                return updated;
              });
            }
          } catch {
            textBuffer = line + "\n" + textBuffer;
            break;
          }
        }
      }

      // Final flush
      if (textBuffer.trim()) {
        for (let raw of textBuffer.split("\n")) {
          if (!raw) continue;
          if (raw.endsWith("\r")) raw = raw.slice(0, -1);
          if (!raw.startsWith("data: ")) continue;
          const jsonStr = raw.slice(6).trim();
          if (jsonStr === "[DONE]") continue;
          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            if (content) {
              assistantContent += content;
              setMessages(prev => {
                const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (updated[lastIdx]?.role === 'assistant') {
                  updated[lastIdx] = { ...updated[lastIdx], content: assistantContent };
                }
                return updated;
              });
            }
          } catch { /* ignore */ }
        }
      }

      // Save assistant message to DB
      if (assistantContent && sessionId) {
        await supabase.from('chat_messages').insert({
          session_id: sessionId,
          role: 'assistant' as const,
          content: assistantContent,
        });
      }

    } catch (error) {
      console.error("Chat error:", error);
      toast.error("Ошибка при отправке сообщения");
    } finally {
      setIsLoading(false);
      setAwaitingAction(true);
    }
  }, [inputValue, step, user, isLoading, messages, uploadedFiles, selectedOutput, conceptCloud, currentSessionId, selectedOutputId, selectedOntologyIds]);

  const handleContinueDialog = () => {
    setAwaitingAction(false);
  };

  const handleOpenRating = () => {
    setShowRatingDialog(true);
  };

  const handleSubmitRating = async (rating: number, comment: string) => {
    if (!step || !user || !currentSessionId) return;
    setShowRatingDialog(false);

    try {
      await supabase
        .from('chat_sessions')
        .update({ status: 'rated', rating, rating_comment: comment || null })
        .eq('id', currentSessionId);

      toast.success(`Оценка сохранена: ${rating}/5`);
      setMessages([]);
      setAwaitingAction(false);
      setCurrentSessionId(null);
      // Invalidate history queries so the tab appears / updates
      queryClient.invalidateQueries({ queryKey: ['step-chat-history', step.id] });
      queryClient.invalidateQueries({ queryKey: ['step-has-history', step.id] });
    } catch (error) {
      console.error('Rating error:', error);
      toast.error('Ошибка при сохранении оценки');
    }
  };


  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0 && step) {
      const newFiles = [...uploadedFiles, ...Array.from(files)];
      setUploadedFiles(newFiles);
      filesPerStep.set(step.id, newFiles);
    }
    // Reset input so same file can be re-added
    event.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0 && step) {
      const newFiles = [...uploadedFiles, ...Array.from(files)];
      setUploadedFiles(newFiles);
      filesPerStep.set(step.id, newFiles);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const toggleOntology = (id: string) => {
    setSelectedOntologyIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAllOntologies = () => {
    const allIds = new Set(
      availableOntologies.map(o => o.id)
    );
    setSelectedOntologyIds(allIds);
  };

  const clearAllOntologies = () => {
    setSelectedOntologyIds(new Set());
  };


  if (!step) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-12 h-12 rounded-xl bg-secondary/50 flex items-center justify-center mb-3 mx-auto">
            <MessageSquare className="w-6 h-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-medium text-foreground mb-1">Выберите шаг</h3>
          <p className="text-sm text-muted-foreground">
            Кликните на узел графа для чата с AI-агентом
          </p>
        </div>
      </div>
    );
  }

  // Check if step is configured (output artifact is required)
  const isStepConfigured = step.outputArtifacts.length > 0;

  if (!isStepConfigured && !isLoadingArtifacts) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center max-w-xs">
          <div className="w-12 h-12 rounded-xl bg-destructive/10 flex items-center justify-center mb-3 mx-auto">
            <MessageSquare className="w-6 h-6 text-destructive/60" />
          </div>
          <h3 className="text-base font-medium text-foreground mb-1">Шаг не настроен</h3>
          <p className="text-sm text-muted-foreground">
            Обратитесь к администратору для настройки входных и выходных документов этого шага
          </p>
        </div>
      </div>
    );
  }

  if (!isStepConfigured && isLoadingArtifacts) {
    return (
      <div className="h-full bg-card flex items-center justify-center p-6">
        <div className="text-center max-w-xs">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Загрузка данных шага...</p>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="h-full bg-card flex flex-col relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag-and-drop overlay (non-blocking, shown only during drag) */}
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            ref={dropZoneRef}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className="absolute inset-0 z-50 flex items-center justify-center bg-primary/5 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center p-8 rounded-2xl border-2 border-dashed border-primary bg-primary/10">
              <Upload className="w-8 h-8 text-primary mb-2" />
              <p className="text-sm font-medium text-foreground">Отпустите файл</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Template description modal */}
      <Dialog open={showTemplateModal} onOpenChange={setShowTemplateModal}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Входные документы
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {step.inputArtifacts.map(artifact => (
              <div key={artifact.id} className="space-y-2">
                <h4 className="font-medium text-sm flex items-center gap-2">
                  <FileInput className="w-4 h-4 text-primary" />
                  {artifact.name}
                </h4>
                <div className="text-sm text-muted-foreground bg-secondary/50 rounded-lg p-3 prose prose-sm max-w-none">
                  <ReactMarkdown
                    components={{
                      p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                      ul: ({ children }) => <ul className="list-disc pl-4 mb-2">{children}</ul>,
                      ol: ({ children }) => <ol className="list-decimal pl-4 mb-2">{children}</ol>,
                      li: ({ children }) => <li className="mb-1">{children}</li>,
                      strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
                      em: ({ children }) => <em className="italic">{children}</em>,
                    }}
                  >
                    {artifact.description || 'Нет описания'}
                  </ReactMarkdown>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Agent description — always visible at top */}
      {agentDescription && (
        <div className="flex-shrink-0 border-b border-border/50 px-4 py-2.5 bg-secondary/30">
          <p className="text-sm text-foreground/80 text-center max-w-2xl mx-auto leading-relaxed">
            {agentDescription}
          </p>
        </div>
      )}

      {/* Tab bar — shown only when history exists */}
      {hasHistory && (
        <div className="flex-shrink-0 border-b border-border/50 px-4 flex gap-1">
          <button
            onClick={() => setActiveTab('chat')}
            className={cn(
              "px-3 py-2 text-xs font-medium border-b-2 transition-colors",
              activeTab === 'chat'
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <MessageSquare className="w-3.5 h-3.5 inline mr-1.5" />
            Чат
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={cn(
              "px-3 py-2 text-xs font-medium border-b-2 transition-colors",
              activeTab === 'history'
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <History className="w-3.5 h-3.5 inline mr-1.5" />
            История
          </button>
        </div>
      )}

      {activeTab === 'history' && hasHistory ? (
        <StepChatHistory stepId={step.id} />
      ) : (
      <>

      {/* Chat area with concept cloud background */}
      <div className="flex-1 overflow-y-auto scrollbar-thin relative">
        {/* Messages — always show full conversation thread */}
        <div className="relative z-10">
          <AnimatePresence>
            {messages.map(message => (
              <ChatMessage key={message.id} message={message} />
            ))}
          </AnimatePresence>
          
          {isLoading && (
            <div className="p-4 bg-secondary/30">
              <div className="flex items-center gap-2 max-w-3xl mx-auto">
                <div className="w-7 h-7 rounded-lg bg-gradient-primary flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5 text-primary-foreground animate-pulse" />
                </div>
                <div className="flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}
          
          <div ref={messagesEndRef} />
        </div>

        {/* Concept cloud background as hashtags - shown when no messages */}
        {messages.length === 0 && !isLoading && conceptCloud.length > 0 && (
          <div className="absolute inset-0 top-0 flex flex-wrap content-start justify-center gap-x-3 gap-y-2 p-6 pointer-events-none overflow-hidden">
            {conceptCloud.map((concept) => (
              <span
                key={concept}
                className="px-3 py-1 rounded-full bg-secondary/60 text-muted-foreground/50 text-sm font-medium select-none border border-border/30"
              >
                {concept}
              </span>
            ))}
          </div>
        )}

        {/* File upload hint — centered placeholder */}
        {messages.length === 0 && !isLoading && isFileExpected && (
          <div className="absolute inset-0 flex flex-col items-center justify-center z-20 pointer-events-none px-6">
            <p className="text-sm text-muted-foreground/60 font-medium">
              Загрузите {step.inputArtifacts.map(a => `«${a.name}»`).join(', ')}
            </p>
            <p className="text-xs text-muted-foreground/50 mt-1">
              {step.inputArtifacts.length > 1
                ? 'Один или несколько файлов — перетащите или нажмите 📎 для выбора'
                : 'Перетащите или нажмите 📎 для выбора'} — PDF, DOC, DOCX, TXT, MD
            </p>
          </div>
        )}
      </div>

      {/* Action bar or input area */}
      {awaitingAction && !isLoading ? (
        /* Post-response action bar */
        <div className="border-t border-border p-4">
          <div className="max-w-3xl mx-auto flex items-center justify-center gap-3">
            <Button
              variant="outline"
              onClick={handleOpenRating}
              className="gap-2"
            >
              <Star className="w-4 h-4" />
              Оценить результат
            </Button>
            <Button
              variant="default"
              onClick={handleContinueDialog}
              className="gap-2"
            >
              <MessageSquare className="w-4 h-4" />
              Продолжить диалог
            </Button>
          </div>
        </div>
      ) : (
        /* ChatGPT-style input area */
        <div className="border-t border-border p-4">
          <div className="max-w-3xl mx-auto">

            {/* Main input container */}
            <div className="relative bg-secondary/50 rounded-2xl border border-border focus-within:border-primary/50 focus-within:ring-1 focus-within:ring-primary/20 transition-all">
              {/* Uploaded files inside input */}
              {uploadedFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-3 pt-2.5 pb-0">
                  {uploadedFiles.map((file, index) => (
                    <div
                      key={`${file.name}-${index}`}
                      className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-secondary border border-border text-xs"
                    >
                      <FileText className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                      <span className="text-foreground truncate max-w-[150px]">{file.name}</span>
                      <button
                        onClick={() => {
                          const newFiles = uploadedFiles.filter((_, i) => i !== index);
                          setUploadedFiles(newFiles);
                          if (step) {
                            if (newFiles.length > 0) {
                              filesPerStep.set(step.id, newFiles);
                            } else {
                              filesPerStep.delete(step.id);
                            }
                          }
                        }}
                        className="text-muted-foreground hover:text-destructive transition-colors ml-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Textarea */}
              <Textarea
                ref={textareaRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Введите сообщение..."
                className="min-h-[44px] max-h-[120px] resize-none border-0 bg-transparent focus-visible:ring-0 px-4 py-3 pr-32 text-sm"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />

              {/* Action buttons row */}
              <div className="absolute right-2 bottom-2 flex items-center gap-1">
                {/* Attach file button */}
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={handleFileUpload}
                  accept=".pdf,.doc,.docx,.txt,.md"
                  multiple
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-8 w-8 rounded-lg hover:bg-secondary",
                    uploadedFiles.length > 0 ? "text-primary" : "text-muted-foreground"
                  )}
                  onClick={() => fileInputRef.current?.click()}
                  title="Прикрепить файл"
                >
                  <Paperclip className="w-4 h-4" />
                </Button>

                {/* Send button */}
                <Button
                  onClick={handleSend}
                  disabled={isLoading || (!inputValue.trim() && uploadedFiles.length === 0)}
                  size="icon"
                  className="h-8 w-8 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50"
                  title="Отправить"
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}

      {/* Rating Dialog */}
      <RatingDialog
        open={showRatingDialog}
        onOpenChange={setShowRatingDialog}
        onSubmit={handleSubmitRating}
      />
    </motion.div>
  );
}