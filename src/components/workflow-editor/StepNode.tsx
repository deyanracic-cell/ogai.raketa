import { memo, useState, useRef, useCallback } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { Settings, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StepNodeData {
  label: string;
  stageColor: '1' | '2' | '3' | '4';
  isValid: boolean;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onSettings: (id: string) => void;
  [key: string]: unknown;
}

const stageBg: Record<string, string> = {
  '1': 'bg-blue-500/10 border-blue-500/40 hover:border-blue-500/70',
  '2': 'bg-sky-500/10 border-sky-500/40 hover:border-sky-500/70',
  '3': 'bg-teal-500/10 border-teal-500/40 hover:border-teal-500/70',
  '4': 'bg-slate-500/10 border-slate-500/40 hover:border-slate-500/70',
};

export const StepNode = memo(function StepNode({ id, data, selected }: NodeProps) {
  const d = data as StepNodeData;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(d.label);
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setDraft(d.label);
    setEditing(true);
    setTimeout(() => inputRef.current?.select(), 0);
  }, [d.label]);

  const commitEdit = useCallback(() => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== d.label) d.onRename(id, trimmed);
    else setDraft(d.label);
  }, [draft, d, id]);

  const colorClass = d.isValid ? (stageBg[d.stageColor] ?? stageBg['1']) : 'bg-muted border-muted-foreground/30 hover:border-muted-foreground/50';

  return (
    <div
      className={cn(
        'relative group rounded-md border backdrop-blur-sm text-center transition-all duration-150 overflow-hidden',
        'w-[120px] h-[36px] px-2 shadow-sm flex items-center justify-center',
        colorClass,
        selected && 'ring-2 ring-primary ring-offset-1 ring-offset-background',
      )}
    >
      {/* Handles hidden — connections are read-only */}
      <Handle type="target" position={Position.Left} className="!opacity-0 !pointer-events-none !w-1 !h-1" />
      <Handle type="source" position={Position.Right} className="!opacity-0 !pointer-events-none !w-1 !h-1" />

      {/* Label / inline edit */}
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
          className="w-full bg-transparent border-none outline-none text-xs font-medium text-center text-foreground"
          autoFocus
          onClick={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
        />
      ) : (
        <span
          className={cn("text-xs font-medium line-clamp-2 leading-tight block", d.isValid ? "text-foreground" : "text-muted-foreground")}
          onDoubleClick={startEdit}
        >
          {d.label}
        </span>
      )}

      {/* Action buttons */}
      {!editing && (
        <>
          <button
            type="button"
            onMouseDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); d.onSettings(id); }}
            className="absolute -top-1.5 -right-1.5 z-50 w-5 h-5 rounded-full bg-secondary/80 text-muted-foreground/60 border border-border flex items-center justify-center shadow-sm hover:bg-primary hover:text-primary-foreground transition-all opacity-0 group-hover:opacity-100"
            title="Настройки шага"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
});
