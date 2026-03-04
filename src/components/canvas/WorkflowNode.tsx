import { memo } from 'react';
import { cn } from '@/lib/utils';
import type { Step, Stage } from '@/types/workflow';
import { motion } from 'framer-motion';
import { Settings, Trash2 } from 'lucide-react';

interface WorkflowNodeProps {
  step: Step;
  stage: Stage;
  isSelected: boolean;
  isAdmin?: boolean;
  isEdgeSource?: boolean;
  edgeMode?: boolean;
  onClick: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

const stageBorders = {
  1: 'border-blue-500/40 hover:border-blue-500/70',
  2: 'border-sky-500/40 hover:border-sky-500/70',
  3: 'border-teal-500/40 hover:border-teal-500/70',
  4: 'border-slate-500/40 hover:border-slate-500/70',
};

const stageBackgrounds = {
  1: 'bg-blue-500/10',
  2: 'bg-sky-500/10',
  3: 'bg-teal-500/10',
  4: 'bg-slate-500/10',
};

export const WorkflowNode = memo(function WorkflowNode({
  step,
  stage,
  isSelected,
  isAdmin,
  isEdgeSource = false,
  edgeMode = false,
  onClick,
  onEdit,
  onDelete,
}: WorkflowNodeProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={{ scale: edgeMode ? 1.05 : 1.03 }}
      whileTap={{ scale: 0.98 }}
      className={cn(
        "px-2 rounded-md cursor-pointer transition-all duration-200 relative group",
        "border backdrop-blur-sm text-center",
        "w-[120px] h-[36px] flex items-center justify-center overflow-hidden",
        step.isValid ? stageBackgrounds[stage.color] : 'bg-muted',
        step.isValid ? stageBorders[stage.color] : 'border-muted-foreground/30 hover:border-muted-foreground/50',
        isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background shadow-glow",
        isEdgeSource && "ring-2 ring-primary ring-offset-1 ring-offset-background",
        edgeMode && !isEdgeSource && "hover:ring-2 hover:ring-primary/60 hover:ring-offset-1",
      )}
      onClick={onClick}
    >
      <span className={cn("text-xs font-medium line-clamp-2 leading-tight", step.isValid ? "text-foreground" : "text-muted-foreground")}>
        {step.name}
      </span>

      {/* Admin buttons — settings & delete */}
      {isAdmin && !edgeMode && (
        <>
          {onEdit && (
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(); }}
              className="absolute -top-2 -right-2 z-50 w-6 h-6 rounded-full bg-secondary/80 text-muted-foreground/60 border border-border flex items-center justify-center shadow-sm hover:bg-primary hover:text-primary-foreground hover:scale-110 cursor-pointer transition-all opacity-0 group-hover:opacity-100"
              title="Редактировать шаг"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(); }}
              className="absolute -top-2 -left-2 z-50 w-6 h-6 rounded-full bg-secondary/80 text-muted-foreground/60 border border-border flex items-center justify-center shadow-sm hover:bg-destructive hover:text-destructive-foreground hover:scale-110 cursor-pointer transition-all opacity-0 group-hover:opacity-100"
              title="Удалить шаг"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </>
      )}

    </motion.div>
  );
});
