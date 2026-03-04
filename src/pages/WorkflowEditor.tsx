import { useCallback, useEffect, useRef, useState } from 'react';

import { useParams, useNavigate } from 'react-router-dom';
import {
  ReactFlow,
  Background,
  addEdge,
  useNodesState,
  useEdgesState,
  Connection,
  Edge,
  Node,
  NodeTypes,
  MarkerType,
  BackgroundVariant,
  useReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useWorkflowEditor } from '@/hooks/useWorkflowEditor';
import { StepNode, StepNodeData } from '@/components/workflow-editor/StepNode';
import { StageGroup, StageGroupData } from '@/components/workflow-editor/StageGroup';
import { AddStageNode } from '@/components/workflow-editor/AddStageNode';
import { StepEditorPanel } from '@/components/admin/StepEditor';
import type { Step } from '@/types/workflow';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { ArrowLeft, Plus, MessageSquare } from 'lucide-react';
import { WorkflowChatHistoryDialog } from '@/components/workflow-editor/WorkflowChatHistoryDialog';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';

// Layout constants (shared conceptually with StageGroup.tsx)
const STAGE_WIDTH = 180;
const STAGE_GAP = 24;
const STAGE_HEADER = 36;   // full header height in flow coords
const NODE_HEIGHT = 36;
const NODE_GAP = 20;
const SLOT_HEIGHT = NODE_HEIGHT + NODE_GAP; // 56
const FIRST_SLOT_Y = STAGE_HEADER + 10;     // 46
const FIXED_ZOOM = 1;

function slotY(slotIndex: number) {
  return FIRST_SLOT_Y + slotIndex * SLOT_HEIGHT;
}

function stageX(stageIndex: number) {
  return stageIndex * (STAGE_WIDTH + STAGE_GAP);
}

function stepX(sx: number) {
  return sx + (STAGE_WIDTH - 120) / 2;
}

function stageHeight(stepCount: number) {
  // +1 slot for empty drop target at bottom
  return Math.max(STAGE_HEADER + (stepCount + 1) * SLOT_HEIGHT + 10, 100);
}

const nodeTypes: NodeTypes = {
  step: StepNode,
  stage: StageGroup,
  addStage: AddStageNode,
};

// ─── Inner editor (needs ReactFlowProvider context) ───────────────────────────

function WorkflowEditorInner() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const navigate = useNavigate();
  const { setViewport } = useReactFlow();

  const {
    workflow,
    isLoading,
    refetch,
    addStep,
    renameStep,
    moveStepToSlot,
    deleteStep,
    addStage,
    renameStage,
    renameWorkflow,
    deleteStage,
    addEdge: createEdge,
    deleteEdge,
  } = useWorkflowEditor(workflowId!);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Workflow name inline edit
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);

  const startNameEdit = useCallback(() => {
    setNameDraft(workflow?.name ?? '');
    setEditingName(true);
    setTimeout(() => { nameInputRef.current?.select(); nameInputRef.current?.focus(); }, 0);
  }, [workflow?.name]);

  const commitNameEdit = useCallback(async () => {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== workflow?.name) await renameWorkflow(trimmed);
  }, [nameDraft, workflow?.name, renameWorkflow]);

  // Dialogs
  const [showAddStage, setShowAddStage] = useState(false);
  const [newStageName, setNewStageName] = useState('');
  const [showAddStep, setShowAddStep] = useState(false);
  const [newStepName, setNewStepName] = useState('');
  const [newStepStageId, setNewStepStageId] = useState('');
  const [isAddingStep, setIsAddingStep] = useState(false);
  const [deletingStageId, setDeletingStageId] = useState<string | null>(null);
  const [deletingStepId, setDeletingStepId] = useState<string | null>(null);
  const [editingStep, setEditingStep] = useState<Step | null>(null);
  const [showChatHistory, setShowChatHistory] = useState(false);

  // Drag target tracking (ref = no re-render on every mouse move)
  const dragTargetRef = useRef<{ stageId: string; slotIndex: number; draggedStepId: string } | null>(null);
  // Separate state for updating stage node data (only changes when slot changes)
  const [dragHighlight, setDragHighlight] = useState<{ stageId: string; slotIndex: number; draggedStepId: string } | null>(null);

  // ── Stable callbacks ────────────────────────────────────────────────────────

  const handleRenameStep = useCallback((id: string, name: string) => renameStep(id, name), [renameStep]);
  const handleDeleteStep = useCallback((id: string) => setDeletingStepId(id), []);
  const handleSettings = useCallback((id: string) => {
    if (!workflow) return;
    const s = workflow.steps.find(s => s.id === id);
    if (!s) return;
    setEditingStep({ id: s.id, name: s.name, stageId: s.stageId ?? '', position: { x: s.positionX, y: s.positionY }, inputArtifacts: [], outputArtifacts: [], agentId: '', isValid: s.isValid });
  }, [workflow]);

  const handleRenameStage = useCallback((id: string, name: string) => renameStage(id, name), [renameStage]);
  const handleDeleteStage = useCallback((id: string) => setDeletingStageId(id), []);
  const handleAddStepToStage = useCallback((stageId: string) => {
    setNewStepName('');
    setNewStepStageId(stageId);
    setShowAddStep(true);
  }, []);
  const handleAddStageInline = useCallback(async (name: string) => {
    await addStage(name);
  }, [addStage]);

  // ── onNodeClick — open step editor panel ────────────────────────────────────

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    if (node.type !== 'step' || !workflow) return;
    const s = workflow.steps.find(s => s.id === node.id);
    if (!s) return;
    setEditingStep({
      id: s.id,
      name: s.name,
      stageId: s.stageId ?? '',
      position: { x: s.positionX, y: s.positionY },
      inputArtifacts: [],
      outputArtifacts: [],
      agentId: '',
      isValid: s.isValid,
    });
  }, [workflow]);

  // ── Build nodes & edges from workflow data ───────────────────────────────────

  useEffect(() => {
    if (!workflow) return;

    const newNodes: Node[] = [];
    const newEdges: Edge[] = [];

    const orderedStages = [...workflow.stages].sort((a, b) => a.sortOrder - b.sortOrder);

    orderedStages.forEach((stage, idx) => {
      const sx = stageX(idx);
      const stageSteps = workflow.steps
        .filter(s => s.stageId === stage.id)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      newNodes.push({
        id: `stage-${stage.id}`,
        type: 'stage',
        position: { x: sx, y: 0 },
        data: {
          label: stage.name,
          color: stage.color,
          stepCount: stageSteps.length,
          activeSlotIndex: null,
          onRename: handleRenameStage,
          onDelete: handleDeleteStage,
          onAddStep: handleAddStepToStage,
        } satisfies StageGroupData,
        style: { width: STAGE_WIDTH, height: stageHeight(stageSteps.length) },
        draggable: false,
        selectable: false,
        zIndex: 0,
      });

      stageSteps.forEach((step, stepIdx) => {
        newNodes.push({
          id: step.id,
          type: 'step',
          position: { x: stepX(sx), y: slotY(stepIdx) },
          data: {
            label: step.name,
            stageColor: stage.color,
            isValid: step.isValid,
            onRename: handleRenameStep,
            onDelete: handleDeleteStep,
            onSettings: handleSettings,
          } satisfies StepNodeData,
          zIndex: 10,
        });
      });
    });

    // Steps without a stage
    workflow.steps
      .filter(s => !s.stageId || !workflow.stages.find(st => st.id === s.stageId))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .forEach((step, idx) => {
        newNodes.push({
          id: step.id,
          type: 'step',
          position: { x: orderedStages.length * (STAGE_WIDTH + STAGE_GAP) + 40, y: idx * 80 },
          data: {
            label: step.name,
            stageColor: '4',
            isValid: step.isValid,
            onRename: handleRenameStep,
            onDelete: handleDeleteStep,
            onSettings: handleSettings,
          } satisfies StepNodeData,
          zIndex: 10,
        });
      });

    // "Add stage" stub — always last
    const stubX = stageX(orderedStages.length);
    newNodes.push({
      id: '__add_stage__',
      type: 'addStage',
      position: { x: stubX, y: 0 },
      data: { onAdd: handleAddStageInline },
      style: { width: STAGE_WIDTH, height: 140 },
      draggable: false,
      selectable: false,
      zIndex: 0,
    });

    // Edges
    workflow.edges.forEach(e => {
      newEdges.push({
        id: e.id,
        source: e.sourceStepId,
        target: e.targetStepId,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { stroke: 'hsl(var(--primary) / 0.6)', strokeWidth: 1.5 },
        type: 'smoothstep',
        deletable: true,
      });
    });

    setNodes(newNodes);
    setEdges(newEdges);
  }, [workflow, handleRenameStep, handleDeleteStep, handleSettings, handleRenameStage, handleDeleteStage, handleAddStepToStage, handleAddStageInline, setNodes, setEdges]);

  // Fix zoom to 1 on initial load
  useEffect(() => {
    if (nodes.length > 0) {
      setViewport({ x: 0, y: 0, zoom: FIXED_ZOOM }, { duration: 0 });
    }
  }, [nodes.length === 0, setViewport]); // only when first populated

  // ── Sync drag highlight → stage node data ────────────────────────────────────

  useEffect(() => {
    if (!workflow) return;
    const orderedStages = [...workflow.stages].sort((a, b) => a.sortOrder - b.sortOrder);

    setNodes(nds => nds.map(n => {
      // Update stage node data + height
      if (n.type === 'stage') {
        const stageId = n.id.replace('stage-', '');
        const isTarget = dragHighlight?.stageId === stageId;
        const currentActive = (n.data as StageGroupData).activeSlotIndex;
        const nextActive = isTarget ? (dragHighlight?.slotIndex ?? null) : null;

        // If target stage, we need an extra slot for the gap
        const stageSteps = workflow.steps.filter(s => s.stageId === stageId && s.id !== dragHighlight?.draggedStepId);
        const extraSlot = isTarget ? 1 : 0;
        const newHeight = stageHeight(stageSteps.length + extraSlot);

        if (currentActive === nextActive && n.style?.height === newHeight) return n;
        return { ...n, data: { ...n.data, activeSlotIndex: nextActive }, style: { ...n.style, height: newHeight } };
      }

      // Shift step nodes to make room for dragged step
      if (n.type === 'step' && dragHighlight) {
        if (n.id === dragHighlight.draggedStepId) return n; // dragged step snapped by onNodeDrag

        const step = workflow.steps.find(s => s.id === n.id);
        if (!step) return n;

        const stageIdx = orderedStages.findIndex(s => s.id === step.stageId);
        if (stageIdx < 0) return n;
        const sx = stageX(stageIdx);

        if (step.stageId === dragHighlight.stageId) {
          // Steps in the TARGET stage: insert gap at slotIndex
          const stageSteps = workflow.steps
            .filter(s => s.stageId === step.stageId && s.id !== dragHighlight.draggedStepId)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const myIdx = stageSteps.findIndex(s => s.id === n.id);
          if (myIdx < 0) return n;
          const visualIdx = myIdx >= dragHighlight.slotIndex ? myIdx + 1 : myIdx;
          const newY = slotY(visualIdx);
          if (n.position.x === stepX(sx) && n.position.y === newY) return n;
          return { ...n, position: { x: stepX(sx), y: newY } };
        }

        // Steps in the SOURCE stage (where dragged step was removed): close gap
        const draggedStep = workflow.steps.find(s => s.id === dragHighlight.draggedStepId);
        if (draggedStep && step.stageId === draggedStep.stageId) {
          const stageSteps = workflow.steps
            .filter(s => s.stageId === step.stageId && s.id !== dragHighlight.draggedStepId)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const myIdx = stageSteps.findIndex(s => s.id === n.id);
          if (myIdx < 0) return n;
          const newY = slotY(myIdx);
          if (n.position.x === stepX(sx) && n.position.y === newY) return n;
          return { ...n, position: { x: stepX(sx), y: newY } };
        }
      }

      return n;
    }));
  }, [dragHighlight, setNodes, workflow]);

  // ── Drag handlers ────────────────────────────────────────────────────────────

  const onNodeDrag = useCallback((_: React.MouseEvent, node: Node) => {
    if (node.type !== 'step' || !workflow) return;

    const orderedStages = [...workflow.stages].sort((a, b) => a.sortOrder - b.sortOrder);
    const stepCenterX = node.position.x + 60;

    let newTarget: { stageId: string; slotIndex: number; draggedStepId: string } | null = null;
    let snapX: number | null = null;
    let snapY: number | null = null;

    orderedStages.forEach((stage, idx) => {
      const sx = stageX(idx);
      if (stepCenterX >= sx && stepCenterX < sx + STAGE_WIDTH) {
        const relY = node.position.y - FIRST_SLOT_Y;
        const rawSlot = Math.round(relY / SLOT_HEIGHT);
        const stageSteps = workflow.steps.filter(s => s.stageId === stage.id && s.id !== node.id);
        const maxSlot = stageSteps.length;
        const slotIndex = Math.max(0, Math.min(rawSlot, maxSlot));
        newTarget = { stageId: stage.id, slotIndex, draggedStepId: node.id };
        snapX = stepX(sx);
        snapY = slotY(slotIndex);
      }
    });

    // If outside any stage, find the nearest stage
    if (!newTarget && orderedStages.length > 0) {
      let nearestIdx = 0;
      let minDist = Infinity;
      orderedStages.forEach((_, idx) => {
        const sx = stageX(idx);
        const center = sx + STAGE_WIDTH / 2;
        const dist = Math.abs(stepCenterX - center);
        if (dist < minDist) { minDist = dist; nearestIdx = idx; }
      });
      const stage = orderedStages[nearestIdx];
      const sx = stageX(nearestIdx);
      const relY = node.position.y - FIRST_SLOT_Y;
      const rawSlot = Math.round(relY / SLOT_HEIGHT);
      const stageSteps = workflow.steps.filter(s => s.stageId === stage.id && s.id !== node.id);
      const maxSlot = stageSteps.length;
      const slotIndex = Math.max(0, Math.min(rawSlot, maxSlot));
      newTarget = { stageId: stage.id, slotIndex, draggedStepId: node.id };
      snapX = stepX(sx);
      snapY = slotY(slotIndex);
    }

    // Snap node position to the valid slot
    if (snapX !== null && snapY !== null) {
      setNodes(nds => nds.map(n =>
        n.id === node.id ? { ...n, position: { x: snapX!, y: snapY! } } : n
      ));
    }

    const prev = dragTargetRef.current;
    const changed = !prev && newTarget
      || prev && !newTarget
      || (prev && newTarget && (prev.stageId !== newTarget.stageId || prev.slotIndex !== newTarget.slotIndex));

    if (changed) {
      dragTargetRef.current = newTarget;
      setDragHighlight(newTarget);
    }
  }, [workflow, setNodes]);

  const onNodeDragStop = useCallback(async (_: React.MouseEvent, node: Node) => {
    if (node.type !== 'step') return;

    const target = dragTargetRef.current;
    dragTargetRef.current = null;

    if (target) {
      await moveStepToSlot(node.id, target.stageId, target.slotIndex);
    }
    setDragHighlight(null);
  }, [moveStepToSlot]);

  // ── Connect / delete edges ───────────────────────────────────────────────────

  const onConnect = useCallback(async (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    const ok = await createEdge(connection.source, connection.target);
    if (ok) {
      setEdges(eds => addEdge({
        ...connection,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { stroke: 'hsl(var(--primary) / 0.6)', strokeWidth: 1.5 },
        type: 'smoothstep',
      }, eds));
    }
  }, [createEdge, setEdges]);

  const onEdgesDelete = useCallback((deleted: Edge[]) => {
    deleted.forEach(e => deleteEdge(e.id));
  }, [deleteEdge]);

  // ── Add step ────────────────────────────────────────────────────────────────

  const handleAddStep = async () => {
    if (!newStepName.trim() || !newStepStageId || isAddingStep) return;
    setIsAddingStep(true);
    try {
      const stageSteps = workflow?.steps.filter(s => s.stageId === newStepStageId) ?? [];
      await addStep(newStepStageId, newStepName.trim(), stageSteps.length);
      setNewStepName('');
      setShowAddStep(false);
    } finally {
      setIsAddingStep(false);
    }
  };

  const handleAddStage = async () => {
    if (!newStageName.trim()) return;
    await addStage(newStageName.trim());
    setNewStageName('');
    setShowAddStage(false);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground text-sm">Загрузка…</div>
      </div>
    );
  }

  if (!workflow) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground text-sm">Воркфлоу не найден</div>
      </div>
    );
  }

  const orderedStages = [...workflow.stages].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Top bar */}
      <div className="flex-shrink-0 flex items-center gap-3 px-4 py-2 border-b border-border/50 bg-card/50 backdrop-blur-sm z-20">
        <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={() => navigate(`/?workflow=${workflowId}`)} title="Назад">
          <ArrowLeft className="w-4 h-4" />
          Назад
        </Button>
        {editingName ? (
          <input
            ref={nameInputRef}
            value={nameDraft}
            onChange={e => setNameDraft(e.target.value)}
            onBlur={commitNameEdit}
            onKeyDown={e => {
              if (e.key === 'Enter') commitNameEdit();
              if (e.key === 'Escape') setEditingName(false);
            }}
            className="bg-transparent border-none outline-none text-sm font-medium text-foreground w-48 focus:ring-1 focus:ring-ring/50 rounded px-1"
          />
        ) : (
          <span
            className="text-sm font-medium text-foreground cursor-text hover:text-foreground/80"
            onClick={startNameEdit}
            title="Нажмите для переименования"
          >
            {workflow.name}
          </span>
        )}
        <span className="text-xs text-muted-foreground">— редактор воркфлоу</span>

        <div className="ml-auto" />
      </div>

      {/* Canvas + Step settings with resizable boundary */}
      <ResizablePanelGroup direction="vertical" className="flex-1 min-h-0">
        <ResizablePanel defaultSize={editingStep ? 60 : 100} minSize={30}>
          <div className="h-full relative overflow-auto p-4">
            <div
              style={{
                minWidth: (orderedStages.length + 1) * (STAGE_WIDTH + STAGE_GAP) + 16,
                height: Math.max(
                  ...orderedStages.map(stage => {
                    const count = workflow.steps.filter(s => s.stageId === stage.id).length;
                    return stageHeight(count);
                  }),
                  100
                ) + 16,
                position: 'relative',
              }}
            >
              <ReactFlow
                nodes={nodes}
                edges={[]}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onNodeDrag={onNodeDrag}
                onNodeDragStop={onNodeDragStop}
                onNodeClick={onNodeClick}
                nodeTypes={nodeTypes}
                minZoom={FIXED_ZOOM}
                maxZoom={FIXED_ZOOM}
                zoomOnScroll={false}
                zoomOnPinch={false}
                zoomOnDoubleClick={false}
                panOnScroll={false}
                panOnDrag={false}
                deleteKeyCode={null}
                connectOnClick={false}
                nodesConnectable={false}
                edgesReconnectable={false}
                proOptions={{ hideAttribution: true }}
                className="!overflow-visible bg-canvas"
                style={{ width: '100%', height: '100%' }}
              >
                <Background variant={BackgroundVariant.Dots} gap={20} size={1} className="opacity-30" />
              </ReactFlow>
            </div>
          </div>
        </ResizablePanel>

        {editingStep && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={40} minSize={20} maxSize={70}>
              <StepEditorPanel
                step={editingStep}
                onClose={() => setEditingStep(null)}
                onSave={() => refetch()}
                onDelete={(id) => { setDeletingStepId(id); setEditingStep(null); }}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>

      {/* Add Stage Dialog */}
      <Dialog open={showAddStage} onOpenChange={setShowAddStage}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Новый этап</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <Label>Название этапа</Label>
            <Input
              value={newStageName}
              onChange={e => setNewStageName(e.target.value)}
              placeholder="Например: Анализ"
              onKeyDown={e => e.key === 'Enter' && handleAddStage()}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddStage(false)}>Отмена</Button>
            <Button onClick={handleAddStage} disabled={!newStageName.trim()}>Создать</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Step Dialog */}
      <Dialog open={showAddStep} onOpenChange={setShowAddStep}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Новый шаг</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>Название шага</Label>
              <Input
                value={newStepName}
                onChange={e => setNewStepName(e.target.value)}
                placeholder="Например: Сбор данных"
                className="mt-1"
                onKeyDown={e => e.key === 'Enter' && handleAddStep()}
                autoFocus
              />
            </div>
            <div>
              <Label>Этап</Label>
              <Select value={newStepStageId} onValueChange={setNewStepStageId}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Выберите этап" /></SelectTrigger>
                <SelectContent>
                  {orderedStages.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddStep(false)}>Отмена</Button>
            <Button onClick={handleAddStep} disabled={!newStepName.trim() || !newStepStageId || isAddingStep}>Создать</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Stage */}
      <AlertDialog open={!!deletingStageId} onOpenChange={o => !o && setDeletingStageId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить этап?</AlertDialogTitle>
            <AlertDialogDescription>Этап будет удалён без возможности восстановления.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => { if (deletingStageId) { await deleteStage(deletingStageId); setDeletingStageId(null); } }}
            >Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Step */}
      <AlertDialog open={!!deletingStepId} onOpenChange={o => !o && setDeletingStepId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить шаг?</AlertDialogTitle>
            <AlertDialogDescription>Все связи шага также будут удалены.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => { if (deletingStepId) { await deleteStep(deletingStepId); setDeletingStepId(null); } }}
            >Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Workflow Chat History */}
      <WorkflowChatHistoryDialog
        workflowId={workflowId!}
        open={showChatHistory}
        onOpenChange={setShowChatHistory}
      />
    </div>
  );
}

export default function WorkflowEditorPage() {
  return (
    <ReactFlowProvider>
      <WorkflowEditorInner />
    </ReactFlowProvider>
  );
}
