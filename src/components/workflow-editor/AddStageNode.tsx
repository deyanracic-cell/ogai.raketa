import { memo, useState, useRef, useCallback } from 'react';
import { NodeProps } from '@xyflow/react';

export interface AddStageNodeData {
  onAdd: (name: string) => void;
  [key: string]: unknown;
}

export const AddStageNode = memo(function AddStageNode({ data }: NodeProps) {
  const d = data as AddStageNodeData;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setDraft('');
    setEditing(true);
    setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const commit = useCallback(() => {
    const trimmed = draft.trim();
    if (trimmed) {
      d.onAdd(trimmed);
    }
    setEditing(false);
    setDraft('');
  }, [draft, d]);

  const cancel = useCallback(() => {
    setEditing(false);
    setDraft('');
  }, []);

  return (
    <div
      className="w-full h-full rounded-xl border border-dashed border-border/40 bg-card/5 hover:border-border/60 hover:bg-card/10 transition-all cursor-pointer group"
      onClick={!editing ? startEdit : undefined}
    >
      {/* Fake header — matches StageGroup header height */}
      <div className="flex items-center px-3 py-1.5 rounded-t-xl border-b border-dashed border-border/30">
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') cancel();
            }}
            placeholder="Название этапа…"
            className="bg-transparent border-none outline-none text-xs font-semibold text-foreground/70 placeholder:text-muted-foreground/40 w-full"
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          />
        ) : (
          <span className="text-xs font-semibold text-muted-foreground/40 select-none group-hover:text-muted-foreground/60 transition-colors">
            + Новый этап
          </span>
        )}
      </div>

      {/* Empty body */}
      {!editing && (
        <div className="flex items-center justify-center h-[calc(100%-40px)]">
          <span className="text-[10px] text-muted-foreground/25 select-none">нажмите для добавления</span>
        </div>
      )}
    </div>
  );
});
