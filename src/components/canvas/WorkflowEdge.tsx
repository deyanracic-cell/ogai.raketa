import { memo, useMemo } from 'react';
import type { Step, Edge } from '@/types/workflow';
import { Trash2 } from 'lucide-react';

interface WorkflowEdgeProps {
  edge: Edge;
  sourceStep: Step;
  targetStep: Step;
  isHighlighted?: boolean;
  nodeWidth?: number;
  nodeHeight?: number;
  canEdit?: boolean;
  onDelete?: () => void;
}

export const WorkflowEdge = memo(function WorkflowEdge({
  edge,
  sourceStep,
  targetStep,
  isHighlighted = false,
  nodeWidth = 160,
  nodeHeight = 40,
  canEdit = false,
  onDelete,
}: WorkflowEdgeProps) {
  const { path, midX, midY } = useMemo(() => {
    const sourceX = sourceStep.position.x + nodeWidth;
    const sourceY = sourceStep.position.y + nodeHeight / 2;
    const targetX = targetStep.position.x;
    const targetY = targetStep.position.y + nodeHeight / 2;
    const controlOffset = Math.min(40, Math.abs(targetX - sourceX) / 3);
    const p = `M ${sourceX} ${sourceY} C ${sourceX + controlOffset} ${sourceY}, ${targetX - controlOffset} ${targetY}, ${targetX} ${targetY}`;
    const mx = (sourceX + targetX) / 2;
    const my = (sourceY + targetY) / 2;
    return { path: p, midX: mx, midY: my };
  }, [sourceStep, targetStep, nodeWidth, nodeHeight]);

  return (
    <g className="group/edge">
      {/* Wider invisible hit area */}
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth="12"
        className="pointer-events-auto"
      />

      {/* Glow effect */}
      {isHighlighted && (
        <path
          d={path}
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.3"
          className="blur-sm"
        />
      )}

      {/* Main edge */}
      <path
        d={path}
        fill="none"
        stroke={isHighlighted ? "hsl(var(--edge-active))" : "hsl(var(--edge))"}
        strokeWidth="1.5"
        strokeLinecap="round"
        className="transition-colors duration-200"
      />

      {/* Delete button at midpoint */}
      {canEdit && onDelete && (
        <foreignObject
          x={midX - 10}
          y={midY - 10}
          width={20}
          height={20}
          className="pointer-events-auto opacity-0 group-hover/edge:opacity-100 transition-opacity"
        >
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="w-5 h-5 rounded-full bg-destructive/90 text-destructive-foreground flex items-center justify-center shadow-sm hover:bg-destructive"
            title="Удалить связь"
          >
            <Trash2 className="w-2.5 h-2.5" />
          </button>
        </foreignObject>
      )}
    </g>
  );
});
