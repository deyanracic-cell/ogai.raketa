import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Trash2, ChevronDown, ChevronRight, Pencil, FlaskConical, Loader2 } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { StressTestLogsDialog } from './StressTestLogsDialog';

interface TestDataRow {
  id: string;
  ontology_id: string;
  input_data: string;
  query: string;
  result: string;
}

interface TestDataGroupedViewProps {
  testData: TestDataRow[];
  isAdmin: boolean;
  onEdit: (row: TestDataRow) => void;
  onDelete: (id: string) => void;
  ontologyTtl?: string;
}

interface GroupedData {
  inputData: string;
  rows: TestDataRow[];
}

interface StressTestResult {
  id: string;
  consistency: number;
  paraphrase: number;
  consistencyDetails?: string[];
  paraphraseDetails?: { question: string; answer: string; matched: boolean }[];
}

interface LogsDialogState {
  open: boolean;
  type: 'consistency' | 'paraphrase';
  rowId: string;
}

export function TestDataGroupedView({ testData, isAdmin, onEdit, onDelete, ontologyTtl }: TestDataGroupedViewProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<number>>(new Set([0]));
  const [isRunningStressTest, setIsRunningStressTest] = useState(false);
  const [stressTestResults, setStressTestResults] = useState<Map<string, StressTestResult>>(new Map());
  const [logsDialog, setLogsDialog] = useState<LogsDialogState>({ open: false, type: 'consistency', rowId: '' });

  // Group test data by input_data
  const groupedData: GroupedData[] = [];
  const inputDataMap = new Map<string, TestDataRow[]>();

  for (const row of testData) {
    const key = row.input_data || '';
    if (!inputDataMap.has(key)) {
      inputDataMap.set(key, []);
    }
    inputDataMap.get(key)!.push(row);
  }

  inputDataMap.forEach((rows, inputData) => {
    groupedData.push({ inputData, rows });
  });

  const toggleGroup = (index: number) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handleDeleteGroup = (rows: TestDataRow[]) => {
    if (confirm(`Удалить все ${rows.length} Q&A для этого текста?`)) {
      rows.forEach(row => onDelete(row.id));
    }
  };

  const runStressTest = async () => {
    if (testData.length === 0) {
      toast.error('Нет тестовых данных');
      return;
    }

    setIsRunningStressTest(true);
    setStressTestResults(new Map());
    
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Требуется авторизация');
        return;
      }

      toast.info(`Запуск стресс-теста для ${testData.length} вопросов...`);

      const response = await supabase.functions.invoke('stress-test-ontology', {
        body: {
          testItems: testData.map(row => ({
            id: row.id,
            input_data: row.input_data,
            query: row.query,
            result: row.result,
          })),
          ontologyTtl: ontologyTtl || '',
        },
      });

      if (response.error) {
        throw new Error(response.error.message);
      }

      const { results } = response.data;
      const resultsMap = new Map<string, StressTestResult>();
      
      for (const r of results) {
        resultsMap.set(r.id, r);
      }
      
      setStressTestResults(resultsMap);
      toast.success('Стресс-тест завершён');
    } catch (error) {
      console.error('Stress test error:', error);
      toast.error('Ошибка при выполнении стресс-теста');
    } finally {
      setIsRunningStressTest(false);
    }
  };

  const getScoreColor = (score: number, max: number) => {
    const ratio = score / max;
    if (ratio >= 0.9) return 'text-green-600 dark:text-green-400';
    if (ratio >= 0.7) return 'text-yellow-600 dark:text-yellow-400';
    return 'text-red-600 dark:text-red-400';
  };

  const openLogsDialog = (rowId: string, type: 'consistency' | 'paraphrase') => {
    setLogsDialog({ open: true, type, rowId });
  };

  const getDialogData = () => {
    const row = testData.find(r => r.id === logsDialog.rowId);
    const result = stressTestResults.get(logsDialog.rowId);
    
    if (!row || !result) return null;
    
    const consistencyLogs = result.consistencyDetails?.map((answer, idx) => ({
      runIndex: idx + 1,
      answer,
      matched: answer !== 'ERROR' && compareAnswersLocal(answer, row.result),
    })) || [];
    
    const paraphraseLogs = result.paraphraseDetails || [];
    
    return {
      originalQuestion: row.query,
      expectedAnswer: row.result,
      consistencyLogs,
      paraphraseLogs,
    };
  };

  // Local comparison function for UI
  const compareAnswersLocal = (actual: string, expected: string): boolean => {
    const normalize = (s: string) => s.toLowerCase().replace(/[.,!?;:«»"'()]/g, '').replace(/\s+/g, ' ').trim();
    const normActual = normalize(actual);
    const normExpected = normalize(expected);
    if (normActual === normExpected) return true;
    if (normActual.includes(normExpected) || normExpected.includes(normActual)) return true;
    return false;
  };

  const hasStressTestResults = stressTestResults.size > 0;
  const dialogData = getDialogData();

  return (
    <TooltipProvider>
      <div className="space-y-3">
        {/* Stress Test Logs Dialog */}
        {dialogData && (
          <StressTestLogsDialog
            open={logsDialog.open}
            onOpenChange={(open) => setLogsDialog(prev => ({ ...prev, open }))}
            type={logsDialog.type}
            originalQuestion={dialogData.originalQuestion}
            expectedAnswer={dialogData.expectedAnswer}
            consistencyLogs={dialogData.consistencyLogs}
            paraphraseLogs={dialogData.paraphraseLogs}
          />
        )}

        {/* Stress Test Button */}
        {isAdmin && testData.length > 0 && (
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={runStressTest}
              disabled={isRunningStressTest}
              className="gap-2"
            >
              {isRunningStressTest ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FlaskConical className="w-4 h-4" />
              )}
              {isRunningStressTest ? 'Тестирование...' : 'Ответы корректные — запустить стресс-тест'}
            </Button>
          </div>
        )}

        {groupedData.map((group, idx) => {
          const isExpanded = expandedGroups.has(idx);
          return (
            <Collapsible 
              key={idx} 
              open={isExpanded} 
              onOpenChange={() => toggleGroup(idx)}
              className="border rounded-lg overflow-hidden"
            >
              <CollapsibleTrigger className="w-full">
                <div className="flex items-center gap-3 p-3 bg-secondary/30 hover:bg-secondary/50 transition-colors">
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  )}
                  <div className="flex-1 text-left">
                    <span className="text-sm font-medium text-foreground">
                      Текст #{idx + 1}
                    </span>
                    <span className="text-xs text-muted-foreground ml-2">
                      {group.inputData.slice(0, 100)}
                      {group.inputData.length > 100 ? '...' : ''}
                    </span>
                  </div>
                  <Badge variant="secondary" className="text-[10px]">
                    {group.rows.length} Q&A
                  </Badge>
                  {isAdmin && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-destructive hover:text-destructive"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteGroup(group.rows);
                      }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  )}
                </div>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="p-3 border-t border-border">
                  {/* Input Text Display */}
                  <div className="mb-4 p-3 bg-muted/30 rounded-lg">
                    <div className="text-xs text-muted-foreground mb-2 font-medium">Входной текст:</div>
                    <div className="prose prose-sm dark:prose-invert max-w-none text-sm">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {group.inputData || '—'}
                      </ReactMarkdown>
                    </div>
                  </div>

                  {/* Q&A Pairs Table */}
                  <div className="border rounded-lg overflow-hidden overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-secondary">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium text-foreground w-8">#</th>
                          <th className="px-3 py-2 text-left font-medium text-foreground">Вопрос</th>
                          <th className="px-3 py-2 text-left font-medium text-foreground w-40">Ответ</th>
                          {hasStressTestResults && (
                            <>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <th className="px-2 py-2 text-center font-medium text-foreground w-16 cursor-help">
                                    C@10
                                  </th>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Consistency@10: сколько из 10 повторных запросов дали тот же ответ</p>
                                </TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <th className="px-2 py-2 text-center font-medium text-foreground w-16 cursor-help">
                                    P@3
                                  </th>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Paraphrase@3: сколько из 3 перефразировок дали тот же ответ</p>
                                </TooltipContent>
                              </Tooltip>
                            </>
                          )}
                          {isAdmin && <th className="px-3 py-2 w-16"></th>}
                        </tr>
                      </thead>
                      <tbody>
                        {group.rows.map((row, qIdx) => {
                          const result = stressTestResults.get(row.id);
                          return (
                            <tr 
                              key={row.id} 
                              className="border-t border-border hover:bg-muted/30"
                            >
                              <td className="px-3 py-2 text-muted-foreground text-xs">
                                {qIdx + 1}
                              </td>
                              <td className="px-3 py-2 text-foreground">
                                {row.query || '—'}
                              </td>
                              <td className="px-3 py-2 text-foreground font-medium">
                                {row.result || '—'}
                              </td>
                              {hasStressTestResults && (
                                <>
                                  <td className="px-2 py-2 text-center">
                                    {result ? (
                                      <button
                                        onClick={() => openLogsDialog(row.id, 'consistency')}
                                        className={`font-mono font-bold cursor-pointer hover:underline ${getScoreColor(result.consistency, 10)}`}
                                      >
                                        {result.consistency}/10
                                      </button>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>
                                  <td className="px-2 py-2 text-center">
                                    {result ? (
                                      <button
                                        onClick={() => openLogsDialog(row.id, 'paraphrase')}
                                        className={`font-mono font-bold cursor-pointer hover:underline ${getScoreColor(result.paraphrase, 3)}`}
                                      >
                                        {result.paraphrase}/3
                                      </button>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>
                                </>
                              )}
                              {isAdmin && (
                                <td className="px-3 py-2">
                                  <div className="flex items-center gap-1">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6"
                                      onClick={() => onEdit(row)}
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 text-destructive hover:text-destructive"
                                      onClick={() => onDelete(row.id)}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </Button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </div>
    </TooltipProvider>
  );
}
