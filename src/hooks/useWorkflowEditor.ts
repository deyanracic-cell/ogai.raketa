import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export interface EditorStage {
  id: string;
  name: string;
  color: '1' | '2' | '3' | '4';
  sortOrder: number;
}

export interface EditorStep {
  id: string;
  name: string;
  stageId: string | null;
  positionX: number;
  positionY: number;
  sortOrder: number;
  isValid: boolean;
}

export interface EditorEdge {
  id: string;
  sourceStepId: string;
  targetStepId: string;
}

export interface EditorWorkflow {
  id: string;
  name: string;
  projectId: string;
  stages: EditorStage[];
  steps: EditorStep[];
  edges: EditorEdge[];
}

export function useWorkflowEditor(workflowId: string) {
  const qc = useQueryClient();

  const { data: workflow, isLoading } = useQuery({
    queryKey: ['editor-workflow', workflowId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_workflow_editor_data', {
        _workflow_id: workflowId,
      });
      if (error) throw error;
      const d = data as any;
      if (!d?.workflow) return null;
      return {
        id: d.workflow.id,
        name: d.workflow.name,
        projectId: d.workflow.project_id,
        stages: (d.stages || []).map((s: any) => ({
          id: s.id,
          name: s.name,
          color: s.color as '1' | '2' | '3' | '4',
          sortOrder: s.sort_order,
        })),
        steps: (d.steps || []).map((s: any) => ({
          id: s.id,
          name: s.name,
          stageId: s.stage_id,
          positionX: s.position_x,
          positionY: s.position_y,
          sortOrder: s.sort_order ?? 0,
          isValid: s.is_valid,
        })),
        edges: (d.edges || []).map((e: any) => ({
          id: e.id,
          sourceStepId: e.source_step_id,
          targetStepId: e.target_step_id,
        })),
      } as EditorWorkflow;
    },
    enabled: !!workflowId,
  });

  const refetch = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['editor-workflow', workflowId] });
  }, [qc, workflowId]);

  // ── Steps ──────────────────────────────────────────────────────────────────

  const addStep = useCallback(async (stageId: string, name: string, sortOrder: number) => {
    const { error } = await supabase.rpc('add_step_to_stage', {
      _workflow_id: workflowId,
      _stage_id: stageId,
      _name: name,
      _sort_order: sortOrder,
    });
    if (error) { toast.error(error.message); return; }
    toast.success('Шаг добавлен');
    refetch();
  }, [workflowId, refetch]);


  const renameStep = useCallback(async (stepId: string, name: string) => {
    const { error } = await supabase.from('steps').update({ name }).eq('id', stepId);
    if (error) { toast.error(error.message); return; }
    refetch();
  }, [refetch]);

  /**
   * Move a step to a specific slot in a (possibly different) stage.
   * Uses batch RPC to reorder all affected steps atomically.
   */
  const moveStepToSlot = useCallback(async (
    stepId: string,
    targetStageId: string,
    targetSlotIndex: number,
  ) => {
    if (!workflow) return;

    const step = workflow.steps.find(s => s.id === stepId);
    if (!step) return;

    const sourceStageId = step.stageId;

    // Steps currently in target stage (excluding the moving step)
    const targetSiblings = workflow.steps
      .filter(s => s.stageId === targetStageId && s.id !== stepId)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const clamped = Math.max(0, Math.min(targetSlotIndex, targetSiblings.length));

    // New order for target stage
    const newTargetOrder = [
      ...targetSiblings.slice(0, clamped).map(s => s.id),
      stepId,
      ...targetSiblings.slice(clamped).map(s => s.id),
    ];

    const updates: Array<{ id: string; stage_id: string; sort_order: number }> = [];

    newTargetOrder.forEach((id, i) => {
      updates.push({ id, stage_id: targetStageId, sort_order: i });
    });

    // If moved between stages, renumber source stage
    if (sourceStageId && sourceStageId !== targetStageId) {
      workflow.steps
        .filter(s => s.stageId === sourceStageId && s.id !== stepId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .forEach((s, i) => {
          updates.push({ id: s.id, stage_id: sourceStageId, sort_order: i });
        });
    }

    // Single atomic RPC call instead of O(n) parallel updates
    const { error } = await supabase.rpc('reorder_steps', {
      _updates: updates as any,
    });
    if (error) { toast.error(error.message); return; }

    refetch();
  }, [workflow, refetch]);

  const deleteStep = useCallback(async (stepId: string) => {
    const { error } = await supabase.rpc('delete_step', { _step_id: stepId });
    if (error) { toast.error(error.message); return; }
    toast.success('Шаг удалён');
    refetch();
  }, [refetch]);

  // ── Stages ─────────────────────────────────────────────────────────────────

  const addStage = useCallback(async (name: string) => {
    const sortOrder = (workflow?.stages.length ?? 0);
    const colors = ['1', '2', '3', '4'] as const;
    const { error } = await supabase.from('stages').insert({
      workflow_id: workflowId,
      name,
      sort_order: sortOrder,
      color: colors[sortOrder % 4],
    });
    if (error) { toast.error(error.message); return; }
    toast.success('Этап добавлен');
    refetch();
  }, [workflowId, workflow, refetch]);

  const renameStage = useCallback(async (stageId: string, name: string) => {
    const { error } = await supabase.from('stages').update({ name }).eq('id', stageId);
    if (error) { toast.error(error.message); return; }
    refetch();
  }, [refetch]);

  const renameWorkflow = useCallback(async (name: string) => {
    const { error } = await supabase.from('workflows').update({ name }).eq('id', workflowId);
    if (error) { toast.error(error.message); return; }
    refetch();
    qc.invalidateQueries({ queryKey: ['workspace-data-rpc'] });
  }, [workflowId, refetch, qc]);

  const deleteStage = useCallback(async (stageId: string) => {
    const { error } = await supabase.from('stages').delete().eq('id', stageId);
    if (error) { toast.error(error.message); return; }
    toast.success('Этап удалён');
    refetch();
  }, [refetch]);

  // ── Edges ──────────────────────────────────────────────────────────────────

  const addEdge = useCallback(async (sourceStepId: string, targetStepId: string): Promise<boolean> => {
    if (sourceStepId === targetStepId) return false;
    const edges = workflow?.edges ?? [];
    const visited = new Set<string>();
    const stack = [targetStepId];
    while (stack.length) {
      const node = stack.pop()!;
      if (node === sourceStepId) { toast.error('Нельзя создать цикл в воркфлоу'); return false; }
      if (visited.has(node)) continue;
      visited.add(node);
      edges.filter(e => e.sourceStepId === node).forEach(e => stack.push(e.targetStepId));
    }
    const exists = edges.find(e => e.sourceStepId === sourceStepId && e.targetStepId === targetStepId);
    if (exists) { toast.error('Связь уже существует'); return false; }
    const { error } = await supabase.from('edges').insert({
      workflow_id: workflowId,
      source_step_id: sourceStepId,
      target_step_id: targetStepId,
    });
    if (error) { toast.error(error.message); return false; }
    toast.success('Связь создана');
    refetch();
    return true;
  }, [workflowId, workflow, refetch]);

  const deleteEdge = useCallback(async (edgeId: string) => {
    const { error } = await supabase.from('edges').delete().eq('id', edgeId);
    if (error) { toast.error(error.message); return; }
    toast.success('Связь удалена');
    refetch();
  }, [refetch]);

  return {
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
    addEdge,
    deleteEdge,
  };
}
