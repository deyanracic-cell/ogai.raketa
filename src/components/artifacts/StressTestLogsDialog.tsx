import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { CheckCircle2, XCircle } from 'lucide-react';

interface ConsistencyLog {
  runIndex: number;
  answer: string;
  matched: boolean;
}

interface ParaphraseLog {
  question: string;
  answer: string;
  matched: boolean;
}

interface StressTestLogsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: 'consistency' | 'paraphrase';
  originalQuestion: string;
  expectedAnswer: string;
  consistencyLogs?: ConsistencyLog[];
  paraphraseLogs?: ParaphraseLog[];
}

export function StressTestLogsDialog({
  open,
  onOpenChange,
  type,
  originalQuestion,
  expectedAnswer,
  consistencyLogs = [],
  paraphraseLogs = [],
}: StressTestLogsDialogProps) {
  const matchedCount = type === 'consistency' 
    ? consistencyLogs.filter(l => l.matched).length 
    : paraphraseLogs.filter(l => l.matched).length;
  const totalCount = type === 'consistency' ? consistencyLogs.length : paraphraseLogs.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            {type === 'consistency' ? 'Consistency@10' : 'Paraphrase@3'}
            <Badge variant={matchedCount === totalCount ? 'default' : 'secondary'}>
              {matchedCount}/{totalCount}
            </Badge>
          </DialogTitle>
        </DialogHeader>
        
        <div className="flex-1 flex flex-col min-h-0 space-y-4">
          {/* Original question and expected answer */}
          <div className="p-3 bg-muted/50 rounded-lg space-y-2 flex-shrink-0">
            <div>
              <span className="text-xs text-muted-foreground">Оригинальный вопрос:</span>
              <p className="text-sm font-medium">{originalQuestion}</p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">Эталонный ответ:</span>
              <p className="text-sm font-medium text-primary">{expectedAnswer}</p>
            </div>
          </div>

          <ScrollArea className="flex-1 min-h-0 max-h-[50vh] pr-4">
            {type === 'consistency' ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground mb-3">
                  10 независимых запусков с тем же вопросом:
                </p>
                {consistencyLogs.map((log, idx) => (
                  <div 
                    key={idx}
                    className={`p-3 rounded-lg border ${
                      log.matched 
                        ? 'bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800' 
                        : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <span className="text-xs text-muted-foreground">Запуск #{log.runIndex}</span>
                        <p className="text-sm font-medium mt-1">{log.answer || '(пустой ответ)'}</p>
                      </div>
                      {log.matched ? (
                        <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground mb-3">
                  3 перефразировки вопроса:
                </p>
                {paraphraseLogs.map((log, idx) => (
                  <div 
                    key={idx}
                    className={`p-3 rounded-lg border ${
                      log.matched 
                        ? 'bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800' 
                        : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 space-y-2">
                        <div>
                          <span className="text-xs text-muted-foreground">Перефразировка #{idx + 1}:</span>
                          <p className="text-sm italic">{log.question}</p>
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground">Ответ:</span>
                          <p className="text-sm font-medium">{log.answer || '(пустой ответ)'}</p>
                        </div>
                      </div>
                      {log.matched ? (
                        <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
}
