import { memo, useState, useRef, useCallback } from 'react';
import { NodeProps } from '@xyflow/react';
import { Trash2, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StageGroupData {
  label: string;
  color: '1' | '2' | '3' | '4';
  stepCount: number;
  activeSlotIndex: number | null;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onAddStep: (stageId: string) => void;
  [key: string]: unknown;
}

const headerColors: Record<string, string> = {
  '1': 'bg-blue-500/15 border-blue-500/30',
  '2': 'bg-sky-500/15 border-sky-500/30',
  '3': 'bg-teal-500/15 border-teal-500/30',
  '4': 'bg-slate-500/15 border-slate-500/30',
};

// Matches WorkflowEditor constants
const SLOT_HEIGHT = 56; // NODE_HEIGHT(36) + NODE_GAP(20)
const STAGE_HEADER_PX = 28; // header height inside node
const SLOT_TOP_OFFSET = 10; // first slot top padding
const NODE_WIDTH = 120;
const NODE_HEIGHT_PX = 36;

export const StageGroup = memo(function StageGroup({ id, data }: NodeProps) {
  const d = data as StageGroupData;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(d.label);
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setDraft(d.label);
    setEditing(true);
    setTimeout(() => { inputRef.current?.select(); inputRef.current?.focus(); }, 0);
  }, [d.label]);

  const commitEdit = useCallback(() => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== d.label) d.onRename(id.replace('stage-', ''), trimmed);
    else setDraft(d.label);
  }, [draft, d, id]);

  const canDelete = d.stepCount === 0;
  const colorClass = headerColors[d.color] ?? headerColors['1'];

  // Total slots shown: existing steps + 1 empty at bottom
  const totalSlots = d.stepCount + 1;

  return (
    <div className="relative group w-full h-full rounded-lg border border-border/40 bg-card/20 backdrop-blur-sm overflow-hidden">
      {/* Placeholder slot backgrounds — rendered behind step nodes */}
      <div
        className="absolute inset-0 flex flex-col items-center pointer-events-none"
        style={{ paddingTop: STAGE_HEADER_PX + SLOT_TOP_OFFSET }}
      >
        {Array.from({ length: totalSlots }).map((_, i) => (
          <div
            key={i}
            style={{ width: NODE_WIDTH, height: SLOT_HEIGHT }}
            className="flex items-center justify-center flex-shrink-0"
          >
            <div
              style={{ width: NODE_WIDTH, height: NODE_HEIGHT_PX }}
              className={cn(
                'rounded-md border border-dashed transition-all duration-150',
                d.activeSlotIndex === i
                  ? 'border-primary/70 bg-primary/10 shadow-[0_0_0_2px_hsl(var(--primary)/0.15)]'
                  : 'border-border/25 bg-transparent',
              )}
            />
          </div>
        ))}
      </div>

      {/* Stage header */}
      <div className={cn('relative z-10 flex items-center justify-between px-2 rounded-t-lg border-b', colorClass)} style={{ height: STAGE_HEADER_PX }}>
        {editing ? (
        <input
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={e => {
              if (e.key === 'Enter') commitEdit();
              if (e.key === 'Escape') { setEditing(false); setDraft(d.label); }
            }}
            className="bg-background border border-input outline-none text-xs font-semibold text-foreground w-full rounded px-1.5 py-0.5 shadow-sm"
            autoFocus
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
            onFocus={e => e.target.select()}
          />
        ) : (
          <span
            className="text-xs font-semibold text-foreground/80 cursor-text select-none truncate"
            onMouseDown={e => e.stopPropagation()}
            onClick={startEdit}
            onDoubleClick={startEdit}
            title="Нажмите для переименования"
          >
            {d.label}
          </span>
        )}

        <div className="flex items-center gap-1 ml-2">
          <button
            type="button"
            onMouseDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); d.onAddStep(id.replace('stage-', '')); }}
            className="w-5 h-5 rounded flex items-center justify-center text-muted-foreground/40 hover:text-primary hover:bg-primary/10 transition-all opacity-0 group-hover:opacity-100"
            title="Добавить шаг"
          >
            <Plus className="w-3 h-3" />
          </button>
          {canDelete ? (
            <button
              type="button"
              onMouseDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); d.onDelete(id.replace('stage-', '')); }}
              className="w-5 h-5 rounded flex items-center justify-center text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-all opacity-0 group-hover:opacity-100"
              title="Удалить пустой этап"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          ) : (
            <span className="text-[10px] text-muted-foreground/40 tabular-nums">{d.stepCount}</span>
          )}
        </div>
      </div>
    </div>
  );
});
