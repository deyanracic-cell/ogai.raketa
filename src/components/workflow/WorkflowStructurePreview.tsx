import { Workflow as WorkflowIcon, Layers, Play, FileText, Eye, PlusCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';

export interface WorkflowStructure {
  workflow: {
    name: string;
    description?: string;
  };
  newArtifacts?: Array<{
    name: string;
    description?: string;
  }>;
  stages: Array<{
    name: string;
    color: 1 | 2 | 3 | 4;
    steps: Array<{
      name: string;
      inputArtifacts?: string[];
      outputArtifact?: string;
      expertLenses?: string[];
    }>;
  }>;
}

interface WorkflowStructurePreviewProps {
  structure: WorkflowStructure;
  /** When provided, enables checkboxes for new artifacts */
  excludedNewArtifacts?: Set<string>;
  onToggleNewArtifact?: (name: string) => void;
}

const STAGE_COLORS: Record<number, string> = {
  1: 'bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30',
  2: 'bg-green-500/20 text-green-700 dark:text-green-300 border-green-500/30',
  3: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30',
  4: 'bg-purple-500/20 text-purple-700 dark:text-purple-300 border-purple-500/30',
};

export function WorkflowStructurePreview({ structure, excludedNewArtifacts, onToggleNewArtifact }: WorkflowStructurePreviewProps) {
  const totalSteps = structure.stages.reduce((sum, stage) => sum + stage.steps.length, 0);
  const interactive = !!onToggleNewArtifact;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground mb-3">
        Предлагаю следующую структуру рабочего процесса:
      </p>
      
      {/* Workflow Card */}
      <Card className="border-primary/30 bg-primary/5">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <WorkflowIcon className="w-4 h-4 text-primary" />
            {structure.workflow.name}
          </CardTitle>
          {structure.workflow.description && (
            <CardDescription className="text-xs">
              {structure.workflow.description}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Layers className="w-3 h-3" />
              {structure.stages.length} этапов
            </span>
            <span className="flex items-center gap-1">
              <Play className="w-3 h-3" />
              {totalSteps} шагов
            </span>
          </div>
        </CardContent>
      </Card>

      {/* New Artifacts with optional checkboxes */}
      {structure.newArtifacts && structure.newArtifacts.length > 0 && (
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardHeader className="py-2 px-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <PlusCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              Новые шаблоны ({structure.newArtifacts.length})
            </CardTitle>
            {interactive && (
              <p className="text-[10px] text-muted-foreground">Снимите отметку, чтобы не создавать шаблон</p>
            )}
          </CardHeader>
          <CardContent className="py-2 px-3 pt-0">
            <div className="space-y-1">
              {structure.newArtifacts.map((art, idx) => {
                const isExcluded = excludedNewArtifacts?.has(art.name) ?? false;
                return (
                  <div key={idx} className="flex items-start gap-2 text-xs">
                    {interactive ? (
                      <Checkbox
                        checked={!isExcluded}
                        onCheckedChange={() => onToggleNewArtifact?.(art.name)}
                        className="mt-0.5"
                      />
                    ) : (
                      <FileText className="w-3 h-3 text-emerald-600 dark:text-emerald-400 mt-0.5 flex-shrink-0" />
                    )}
                    <div className={isExcluded ? 'line-through text-muted-foreground' : ''}>
                      <span className="font-medium">{art.name}</span>
                      {art.description && (
                        <span className="text-muted-foreground ml-1">— {art.description}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Stages */}
      <div className="space-y-2">
        {structure.stages.map((stage, stageIdx) => (
          <Card key={stageIdx} className={`border ${STAGE_COLORS[stage.color] || STAGE_COLORS[1]}`}>
            <CardHeader className="py-2 px-3">
              <CardTitle className="text-sm flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Layers className="w-3 h-3" />
                  {stage.name}
                </span>
                <Badge variant="outline" className="text-xs">
                  {stage.steps.length} шагов
                </Badge>
              </CardTitle>
            </CardHeader>
            {stage.steps.length > 0 && (
              <CardContent className="py-2 px-3 pt-0">
                <div className="space-y-2">
                  {stage.steps.map((step, stepIdx) => (
                    <div key={stepIdx} className="bg-background/50 rounded p-2 space-y-1">
                      <div className="font-medium text-xs">{step.name}</div>
                      {step.inputArtifacts && step.inputArtifacts.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          <span className="text-[10px] text-muted-foreground">Вход:</span>
                          {step.inputArtifacts.map((a, i) => (
                            <Badge key={i} variant="outline" className="text-[10px] font-normal h-4 px-1">
                              {a}
                            </Badge>
                          ))}
                        </div>
                      )}
                      {step.outputArtifact && (
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-muted-foreground">Выход:</span>
                          <Badge variant="secondary" className="text-[10px] font-normal h-4 px-1">
                            {step.outputArtifact}
                          </Badge>
                        </div>
                      )}
                      {step.expertLenses && step.expertLenses.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          <span className="text-[10px] text-muted-foreground">Лупы:</span>
                          {step.expertLenses.map((l, i) => (
                            <Badge key={i} variant="outline" className="text-[10px] font-normal h-4 px-1 border-violet-500/30 text-violet-700 dark:text-violet-300">
                              <Eye className="w-2 h-2 mr-0.5" />
                              {l}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

// Helper function to parse workflow structure from assistant message
export function tryParseWorkflowStructure(content: string): WorkflowStructure | null {
  try {
    const jsonMatch = content.match(/```json\s*([\s\S]*?)```/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[1]);
      if (isValidWorkflowStructure(parsed)) {
        return parsed;
      }
    }

    const objectMatch = content.match(/\{[\s\S]*"workflow"[\s\S]*"stages"[\s\S]*\}/);
    if (objectMatch) {
      const parsed = JSON.parse(objectMatch[0]);
      if (isValidWorkflowStructure(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    // Parsing failed
  }
  return null;
}

function isValidWorkflowStructure(obj: unknown): obj is WorkflowStructure {
  if (!obj || typeof obj !== 'object') return false;
  const data = obj as Record<string, unknown>;
  
  if (!data.workflow || typeof data.workflow !== 'object') return false;
  const workflow = data.workflow as Record<string, unknown>;
  if (typeof workflow.name !== 'string') return false;
  
  if (!Array.isArray(data.stages)) return false;
  
  for (const stage of data.stages) {
    if (!stage || typeof stage !== 'object') return false;
    if (typeof stage.name !== 'string') return false;
    if (!Array.isArray(stage.steps)) return false;
  }
  
  return true;
}
