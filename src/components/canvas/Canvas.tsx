import { useMemo, useRef, useState, useCallback, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Workflow, Step, Stage } from '@/types/workflow';
import { WorkflowNode } from './WorkflowNode';
import { WorkflowEdge } from './WorkflowEdge';

const StepEditor = lazy(() => import('@/components/admin/StepEditor').then(m => ({ default: m.StepEditor })));
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Plus, Trash2, Link2, Check, ExternalLink, Settings, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { WorkflowChatHistoryDialog } from '@/components/workflow-editor/WorkflowChatHistoryDialog';

interface CanvasProps {
  workflow: Workflow;
  selectedStepId: string | null;
  onSelectStep: (stepId: string) => void;
  onWorkflowUpdate?: () => void;
  canEdit?: boolean;
}

// Layout constants — match WorkflowEditor
const STAGE_WIDTH = 180;
const STAGE_GAP = 24;
const NODE_WIDTH = 120;
const NODE_HEIGHT_PX = 36;
const NODE_GAP = 20;
const SLOT_HEIGHT = NODE_HEIGHT_PX + NODE_GAP; // 56
const STAGE_HEADER_HEIGHT = 28;
const SLOT_TOP_OFFSET = 10;

const STAGE_COLORS = ['1', '2', '3', '4'] as const;

export function Canvas({ workflow, selectedStepId, onSelectStep, onWorkflowUpdate, canEdit = false }: CanvasProps) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [editingStep, setEditingStep] = useState<Step | null>(null);

  // Edge creation state
  const [edgeMode, setEdgeMode] = useState(false);
  const [edgeSource, setEdgeSource] = useState<string | null>(null);

  // Dialogs
  const [showAddStage, setShowAddStage] = useState(false);
  const [newStageName, setNewStageName] = useState('');
  const [showAddStep, setShowAddStep] = useState(false);
  const [newStepName, setNewStepName] = useState('');
  const [newStepStageId, setNewStepStageId] = useState('');
  const [deletingStageId, setDeletingStageId] = useState<string | null>(null);
  const [deletingStepId, setDeletingStepId] = useState<string | null>(null);
  const [deletingEdgeId, setDeletingEdgeId] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showChatHistory, setShowChatHistory] = useState(false);

  const stagesMap = useMemo(() => {
    return new Map(workflow.stages.map(s => [s.id, s]));
  }, [workflow.stages]);

  const stepsMap = useMemo(() => {
    return new Map(workflow.steps.map(s => [s.id, s]));
  }, [workflow.steps]);

  const stepsByStage = useMemo(() => {
    const grouped = new Map<string, Step[]>();
    workflow.stages.forEach(stage => {
      grouped.set(stage.id, []);
    });
    workflow.steps.forEach(step => {
      const stageSteps = grouped.get(step.stageId);
      if (stageSteps) {
        stageSteps.push(step);
      }
    });
    return grouped;
  }, [workflow.stages, workflow.steps]);

  const showStageNames = useMemo(() => {
    return workflow.stages.length > 1 || Array.from(stepsByStage.values()).some(steps => steps.length >= 2);
  }, [stepsByStage, workflow.stages]);

  const nodePositions = useMemo(() => {
    const positions = new Map<string, { x: number; y: number }>();

    workflow.stages.forEach((stage, stageIndex) => {
      const sx = stageIndex * (STAGE_WIDTH + STAGE_GAP);
      const stepX = sx + (STAGE_WIDTH - NODE_WIDTH) / 2;
      const stageSteps = stepsByStage.get(stage.id) || [];
      stageSteps.forEach((step, stepIndex) => {
        positions.set(step.id, {
          x: stepX,
          y: STAGE_HEADER_HEIGHT + SLOT_TOP_OFFSET + stepIndex * SLOT_HEIGHT + (SLOT_HEIGHT - NODE_HEIGHT_PX) / 2,
        });
      });
    });

    return positions;
  }, [workflow.stages, stepsByStage]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current) return;
    if ((e.target as HTMLElement).closest('[data-node]')) return;
    setIsDragging(true);
    setStartX(e.pageX - containerRef.current.offsetLeft);
    setScrollLeft(containerRef.current.scrollLeft);
    containerRef.current.style.cursor = 'grabbing';
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return;
    e.preventDefault();
    const x = e.pageX - containerRef.current.offsetLeft;
    const walk = (x - startX) * 1.5;
    containerRef.current.scrollLeft = scrollLeft - walk;
  }, [isDragging, startX, scrollLeft]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
    if (containerRef.current) {
      containerRef.current.style.cursor = 'grab';
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (isDragging) {
      setIsDragging(false);
      if (containerRef.current) containerRef.current.style.cursor = 'grab';
    }
  }, [isDragging]);

  // Node click in edge mode
  const handleNodeClick = (stepId: string) => {
    if (!edgeMode) {
      onSelectStep(stepId);
      return;
    }
    if (!edgeSource) {
      setEdgeSource(stepId);
      toast.info('Теперь нажмите на целевой шаг');
      return;
    }
    if (edgeSource === stepId) {
      toast.error('Нельзя соединить шаг с самим собой');
      return;
    }
    // Check for cycle (simple: target already leads to source)
    const wouldCycle = checkWouldCycle(edgeSource, stepId);
    if (wouldCycle) {
      toast.error('Нельзя создать цикл в воркфлоу');
      setEdgeSource(null);
      setEdgeMode(false);
      return;
    }
    createEdge(edgeSource, stepId);
    setEdgeSource(null);
    setEdgeMode(false);
  };

  const checkWouldCycle = (source: string, target: string): boolean => {
    // DFS from target — if we can reach source, it's a cycle
    const visited = new Set<string>();
    const stack = [target];
    while (stack.length) {
      const node = stack.pop()!;
      if (node === source) return true;
      if (visited.has(node)) continue;
      visited.add(node);
      workflow.edges.filter(e => e.sourceStepId === node).forEach(e => stack.push(e.targetStepId));
    }
    return false;
  };

  const createEdge = async (sourceStepId: string, targetStepId: string) => {
    setIsSaving(true);
    try {
      const existing = workflow.edges.find(
        e => e.sourceStepId === sourceStepId && e.targetStepId === targetStepId
      );
      if (existing) {
        toast.error('Эта связь уже существует');
        return;
      }
      const { error } = await supabase.from('edges').insert({
        workflow_id: workflow.id,
        source_step_id: sourceStepId,
        target_step_id: targetStepId,
      });
      if (error) throw error;
      toast.success('Связь создана');
      onWorkflowUpdate?.();
    } catch (e: any) {
      toast.error(`Ошибка: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddStage = async () => {
    if (!newStageName.trim()) return;
    setIsSaving(true);
    try {
      const nextOrder = workflow.stages.length;
      const nextColor = STAGE_COLORS[nextOrder % 4];
      const { error } = await supabase.from('stages').insert({
        workflow_id: workflow.id,
        name: newStageName.trim(),
        sort_order: nextOrder,
        color: nextColor,
      });
      if (error) throw error;
      toast.success('Этап добавлен');
      setNewStageName('');
      setShowAddStage(false);
      onWorkflowUpdate?.();
    } catch (e: any) {
      toast.error(`Ошибка: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteStage = async () => {
    if (!deletingStageId) return;
    setIsSaving(true);
    try {
      // Move steps to null stage first
      await supabase.from('steps').update({ stage_id: null }).eq('stage_id', deletingStageId);
      const { error } = await supabase.from('stages').delete().eq('id', deletingStageId);
      if (error) throw error;
      toast.success('Этап удалён');
      setDeletingStageId(null);
      onWorkflowUpdate?.();
    } catch (e: any) {
      toast.error(`Ошибка: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddStep = async () => {
    if (!newStepName.trim() || !newStepStageId) return;
    setIsSaving(true);
    try {
      const stageSteps = stepsByStage.get(newStepStageId) || [];
      const { error } = await supabase.rpc('add_step_to_stage', {
        _workflow_id: workflow.id,
        _stage_id: newStepStageId,
        _name: newStepName.trim(),
        _sort_order: stageSteps.length,
      });
      if (error) throw error;
      toast.success('Шаг добавлен');
      setNewStepName('');
      setShowAddStep(false);
      onWorkflowUpdate?.();
    } catch (e: any) {
      toast.error(`Ошибка: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteStep = async () => {
    if (!deletingStepId) return;
    setIsSaving(true);
    try {
      const { error } = await supabase.rpc('delete_step', { _step_id: deletingStepId });
      if (error) throw error;
      toast.success('Шаг удалён');
      setDeletingStepId(null);
      onWorkflowUpdate?.();
    } catch (e: any) {
      toast.error(`Ошибка: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEdge = async () => {
    if (!deletingEdgeId) return;
    setIsSaving(true);
    try {
      const { error } = await supabase.from('edges').delete().eq('id', deletingEdgeId);
      if (error) throw error;
      toast.success('Связь удалена');
      setDeletingEdgeId(null);
      onWorkflowUpdate?.();
    } catch (e: any) {
      toast.error(`Ошибка: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleStepEdit = (step: Step) => {
    if (!edgeMode) setEditingStep(step);
  };

  const handleStepSave = () => {
    onWorkflowUpdate?.();
  };

  return (
    <>
      <div className="h-full flex flex-col bg-canvas">
        {/* Fixed header */}
        <div className="flex-shrink-0 z-20 bg-canvas/95 backdrop-blur-sm">
          <div className="px-4 py-1.5 border-b border-border/40 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              {workflow.name && (
                <>
                  <span className="hover:text-foreground cursor-pointer">Проект</span>
                  <span className="mx-2">›</span>
                  <span className="text-foreground font-medium">{workflow.name}</span>
                </>
              )}
            </span>

            {/* Edit toolbar */}
            {canEdit && workflow.id && (
              <div className="flex items-center gap-1">
                {isEditMode ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 text-xs"
                      onClick={() => { setNewStageName(''); setShowAddStage(true); }}
                      disabled={isSaving}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Этап
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 text-xs"
                      onClick={() => {
                        setNewStepName('');
                        setNewStepStageId(workflow.stages[0]?.id || '');
                        setShowAddStep(true);
                      }}
                      disabled={isSaving || workflow.stages.length === 0}
                      title={workflow.stages.length === 0 ? 'Сначала создайте этап' : undefined}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Шаг
                    </Button>
                    <Button
                      size="sm"
                      variant={edgeMode ? 'default' : 'ghost'}
                      className="h-7 gap-1 text-xs"
                      onClick={() => {
                        setEdgeMode(v => !v);
                        setEdgeSource(null);
                      }}
                      disabled={isSaving}
                      title="Режим создания связей"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      {edgeMode ? (edgeSource ? 'Выберите цель' : 'Выберите источник') : 'Связь'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 w-7 p-0"
                      onClick={() => {
                        setIsEditMode(false);
                        setEdgeMode(false);
                        setEdgeSource(null);
                      }}
                      title="Завершить редактирование"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </Button>
                  </>
                ) : (
                  <div className="flex items-center gap-1">
                    {workflow.id && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          onClick={() => setShowChatHistory(true)}
                          title="История диалогов"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          onClick={() => navigate(`/workflow/${workflow.id}/edit`)}
                          title="Открыть в редакторе"
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

        </div>



        {/* Scrollable canvas */}
        <div
          ref={containerRef}
          className={cn(
            "flex-1 overflow-x-auto overflow-y-auto relative select-none p-4",
            edgeMode ? "cursor-crosshair" : isDragging ? "cursor-grabbing" : "cursor-grab"
          )}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
        >
          <div className="relative" style={{ minHeight: '200px', minWidth: `${workflow.stages.length * (STAGE_WIDTH + STAGE_GAP) + 16}px` }}>
            {/* Stage column headers */}
            {showStageNames && workflow.stages.map((stage, idx) => {
              const sx = idx * (STAGE_WIDTH + STAGE_GAP);
              const maxSteps = Math.max(...workflow.stages.map(s => (stepsByStage.get(s.id) || []).length), 1);
              const colHeight = STAGE_HEADER_HEIGHT + SLOT_TOP_OFFSET + maxSteps * SLOT_HEIGHT + 10;
              const headerColors: Record<string, string> = {
                '1': 'bg-blue-500/15 border-blue-500/30',
                '2': 'bg-sky-500/15 border-sky-500/30',
                '3': 'bg-teal-500/15 border-teal-500/30',
                '4': 'bg-slate-500/15 border-slate-500/30',
              };
              return (
                <div
                  key={stage.id}
                  className="absolute rounded-lg border border-border/40 bg-card/20 backdrop-blur-sm overflow-hidden"
                  style={{ left: sx, top: 0, width: STAGE_WIDTH, height: colHeight }}
                >
                  <div className={cn('flex items-center justify-between px-2 py-1 rounded-t-lg border-b', headerColors[stage.color] || headerColors['1'])}>
                    <span className="text-xs font-semibold text-foreground/80">{stage.name}</span>
                    <span className="text-[10px] text-muted-foreground/40 tabular-nums">{(stepsByStage.get(stage.id) || []).length}</span>
                  </div>
                </div>
              );
            })}
            {/* SVG edges */}
            <svg className="absolute inset-0 w-full h-full" style={{ pointerEvents: 'none' }}>
              <defs>
                <filter id="glow">
                  <feGaussianBlur stdDeviation="2" result="coloredBlur" />
                  <feMerge>
                    <feMergeNode in="coloredBlur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {isEditMode && workflow.edges.map(edge => {
                const sourcePos = nodePositions.get(edge.sourceStepId);
                const targetPos = nodePositions.get(edge.targetStepId);
                if (!sourcePos || !targetPos) return null;
                const isHighlighted =
                  selectedStepId === edge.sourceStepId ||
                  selectedStepId === edge.targetStepId;
                return (
                  <WorkflowEdge
                    key={edge.id}
                    edge={edge}
                    sourceStep={{ ...stepsMap.get(edge.sourceStepId)!, position: sourcePos }}
                    targetStep={{ ...stepsMap.get(edge.targetStepId)!, position: targetPos }}
                    isHighlighted={isHighlighted}
                    nodeWidth={NODE_WIDTH}
                    nodeHeight={NODE_HEIGHT_PX}
                    canEdit={canEdit && isEditMode}
                    onDelete={canEdit && isEditMode ? () => setDeletingEdgeId(edge.id) : undefined}
                  />
                );
              })}
            </svg>

            {/* Nodes */}
            <motion.div
              className="relative"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
            >
              {workflow.steps.map(step => {
                const stage = stagesMap.get(step.stageId);
                const position = nodePositions.get(step.id);
                if (!stage || !position) return null;
                const isEdgeSource = edgeMode && edgeSource === step.id;

                return (
                  <div
                    key={step.id}
                    data-node
                    className="absolute z-10"
                    style={{ left: position.x, top: position.y, width: `${NODE_WIDTH}px` }}
                  >
                    <WorkflowNode
                      step={step}
                      stage={stage}
                      isSelected={selectedStepId === step.id}
                      isAdmin={canEdit && isEditMode}
                      isEdgeSource={isEdgeSource}
                      edgeMode={edgeMode}
                      onClick={() => handleNodeClick(step.id)}
                      onEdit={() => handleStepEdit(step)}
                      onDelete={canEdit && isEditMode ? () => setDeletingStepId(step.id) : undefined}
                    />
                  </div>
                );
              })}
            </motion.div>
          </div>
        </div>
      </div>

      {/* Step Editor Modal */}
      {editingStep && (
        <Suspense fallback={null}>
          <StepEditor
            step={editingStep}
            open={!!editingStep}
            onOpenChange={(open) => !open && setEditingStep(null)}
            onSave={handleStepSave}
          />
        </Suspense>
      )}

      {/* Add Stage Dialog */}
      <Dialog open={showAddStage} onOpenChange={setShowAddStage}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Новый этап</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label htmlFor="stage-name">Название этапа</Label>
            <Input
              id="stage-name"
              value={newStageName}
              onChange={e => setNewStageName(e.target.value)}
              placeholder="Например: Анализ"
              onKeyDown={e => e.key === 'Enter' && handleAddStage()}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddStage(false)}>Отмена</Button>
            <Button onClick={handleAddStage} disabled={!newStageName.trim() || isSaving}>Создать</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Step Dialog */}
      <Dialog open={showAddStep} onOpenChange={setShowAddStep}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Новый шаг</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label htmlFor="step-name">Название шага</Label>
              <Input
                id="step-name"
                value={newStepName}
                onChange={e => setNewStepName(e.target.value)}
                placeholder="Например: Сбор данных"
                className="mt-1"
                onKeyDown={e => e.key === 'Enter' && handleAddStep()}
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="step-stage">Этап</Label>
              <Select value={newStepStageId} onValueChange={setNewStepStageId}>
                <SelectTrigger id="step-stage" className="mt-1">
                  <SelectValue placeholder="Выберите этап" />
                </SelectTrigger>
                <SelectContent>
                  {workflow.stages.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddStep(false)}>Отмена</Button>
            <Button onClick={handleAddStep} disabled={!newStepName.trim() || !newStepStageId || isSaving}>Создать</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Stage Confirm */}
      <AlertDialog open={!!deletingStageId} onOpenChange={open => !open && setDeletingStageId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить этап?</AlertDialogTitle>
            <AlertDialogDescription>
              Шаги этого этапа останутся в воркфлоу без привязки к этапу. Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteStage} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Step Confirm */}
      <AlertDialog open={!!deletingStepId} onOpenChange={open => !open && setDeletingStepId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить шаг?</AlertDialogTitle>
            <AlertDialogDescription>
              Все связи этого шага также будут удалены. Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteStep} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Edge Confirm */}
      <AlertDialog open={!!deletingEdgeId} onOpenChange={open => !open && setDeletingEdgeId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить связь?</AlertDialogTitle>
            <AlertDialogDescription>
              Связь между шагами будет разорвана.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteEdge} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Workflow Chat History */}
      <WorkflowChatHistoryDialog
        workflowId={workflow.id}
        open={showChatHistory}
        onOpenChange={setShowChatHistory}
      />
    </>
  );
}
