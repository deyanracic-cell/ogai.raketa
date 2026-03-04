import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Loader2, Play, CheckCircle2, XCircle, Clock, Cpu, Copy, Check } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import ReactMarkdown from 'react-markdown';
import { useToast } from '@/hooks/use-toast';

interface LogEntry {
  stage: string;
  status: 'running' | 'success' | 'error';
  message: string;
  durationMs?: number;
  tokens?: { input: number; output: number };
  content?: string;
  rawContent?: string;
}

interface TestPreprocessingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  toolId: string;
  toolName: string;
  artifactId: string;
  artifactName: string;
  stepId: string;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast({ description: 'Скопировано в буфер обмена' });
      setTimeout(() => setCopied(false), 2000);

    } catch {
      toast({ description: 'Не удалось скопировать', variant: 'destructive' });
    }
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-6 w-6 flex-shrink-0"
      onClick={handleCopy}
      title="Скопировать"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
    </Button>
  );
}

export function TestPreprocessingDialog({
  open,
  onOpenChange,
  toolId,
  toolName,
  artifactName,
  stepId,
}: TestPreprocessingDialogProps) {
  const [userQuery, setUserQuery] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isRunning, setIsRunning] = useState(false);

  const addLog = (entry: LogEntry) => {
    setLogs(prev => [...prev, entry]);
  };

  const updateLastLog = (update: Partial<LogEntry>) => {
    setLogs(prev => {
      const next = [...prev];
      if (next.length > 0) {
        next[next.length - 1] = { ...next[next.length - 1], ...update };
      }
      return next;
    });
  };

  const runTest = async () => {
    setLogs([]);
    setIsRunning(true);

    try {
      addLog({ stage: 'Запуск...', status: 'running', message: 'Отправка запроса на сервер...' });

      const { data: chatResult, error: chatError } = await supabase.functions.invoke('chat', {
        body: {
          messages: [{ role: 'user', content: userQuery || 'Извлеки данные для документа' }],
          stepId,
          testPreprocessing: true,
          testToolId: toolId,
        },
      });

      if (chatError) {
        updateLastLog({
          status: 'error',
          message: `Ошибка: ${chatError.message}`,
        });
        return;
      }

      if (chatResult?.preprocessLogs) {
        setLogs(chatResult.preprocessLogs);
      } else {
        updateLastLog({
          status: 'error',
          message: 'Нет данных от сервера',
          content: JSON.stringify(chatResult, null, 2),
        });
      }
    } catch (err) {
      addLog({
        stage: 'Ошибка',
        status: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsRunning(false);
    }
  };

  const stageIcon = (status: LogEntry['status']) => {
    if (status === 'running') return <Loader2 className="w-4 h-4 animate-spin text-primary flex-shrink-0" />;
    if (status === 'success') return <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0" />;
    return <XCircle className="w-4 h-4 text-destructive flex-shrink-0" />;
  };

  const stageBorder = (status: LogEntry['status']) => {
    if (status === 'success') return 'border-green-200 dark:border-green-900';
    if (status === 'error') return 'border-destructive/40';
    return 'border-border';
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl h-[80vh] flex flex-col overflow-hidden">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-primary" />
            Тест пре-процессинга: {toolName} → {artifactName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 flex-shrink-0">
          <div className="flex gap-2">
            <div className="flex-1">
              <Label className="text-xs">Запрос пользователя (опционально)</Label>
              <Input
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Например: Найди информацию о..."
                disabled={isRunning}
                onKeyDown={(e) => e.key === 'Enter' && !isRunning && runTest()}
              />
            </div>
            <div className="flex items-end">
              <Button onClick={runTest} disabled={isRunning} size="sm" className="gap-1.5">
                {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {isRunning ? 'Выполнение...' : 'Запустить'}
              </Button>
            </div>
          </div>
        </div>

        <ScrollArea className="flex-1 min-h-0 mt-3">
          <div className="space-y-3 pr-4 pb-2">
            {logs.map((log, i) => (
              <div key={i} className={`rounded-lg border p-3 space-y-2 ${stageBorder(log.status)}`}>
                {/* Header row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {stageIcon(log.status)}
                    <span className="text-sm font-medium truncate">{log.stage}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {log.durationMs != null && (
                      <Badge variant="outline" className="text-[10px] gap-1">
                        <Clock className="w-3 h-3" />
                        {log.durationMs}ms
                      </Badge>
                    )}
                    {log.tokens && (
                      <Badge variant="secondary" className="text-[10px]">
                        {log.tokens.input}↓ {log.tokens.output}↑
                      </Badge>
                    )}
                    {(log.rawContent || log.content) && (
                      <CopyButton text={log.rawContent || log.content || ''} />
                    )}
                  </div>
                </div>

                {/* Status message */}
                <p className="text-xs text-muted-foreground">{log.message}</p>

                {/* Content */}
                {log.content && (
                  <div className="mt-1 rounded bg-muted/50 p-2 text-xs overflow-auto max-h-[300px]">
                    <div className="prose prose-sm dark:prose-invert max-w-none">
                      <ReactMarkdown>{log.content}</ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {logs.length === 0 && !isRunning && (
              <div className="text-center text-sm text-muted-foreground py-8">
                <p>Нажмите «Запустить» для тестирования пре-процессинга</p>
                <p className="text-xs mt-1 opacity-70">Пайплайн: обнаружение → AI-планирование → вызовы → Markdown → TTL</p>
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
