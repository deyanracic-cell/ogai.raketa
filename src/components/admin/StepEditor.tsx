import { useState, useEffect } from 'react';
import type { Step } from '@/types/workflow';
import { Button } from '@/components/ui/button';
import { TestPreprocessingDialog } from '@/components/admin/TestPreprocessingDialog';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Save, X, FileText, Brain, Wrench, Sparkles, Settings, BookOpen, Link2, Unlink, PlayCircle, Plug, PlugZap, ChevronDown, Trash2 } from 'lucide-react';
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
import { PromptEditorDialog } from '@/components/domain/PromptEditorDialog';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';

interface StepEditorProps {
  step: Step;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave?: () => void;
}

/** Same props but rendered as a bottom panel (no Dialog wrapper) */
export interface StepEditorPanelProps {
  step: Step | null;
  onClose: () => void;
  onSave?: () => void;
  onDelete?: (id: string) => void;
}

interface DomainArtifact {
  id: string;
  name: string;
}

interface DomainOntology {
  id: string;
  name: string;
  ontology_type: string;
}

interface DomainToolItem {
  id: string;
  name: string;
  description: string | null;
  is_enabled: boolean;
  config?: any;
  tool_type?: string;
}

interface AgentData {
  id: string;
  system_prompt: string | null;
  tools: string[];
  prompt_id: string | null;
}

interface StepArtifactToolData {
  id?: string;
  artifact_id: string;
  domain_tool_id: string;
  direction: 'input' | 'output';
}

// ─── Shared state hook ───────────────────────────────────────────────────────

function useStepEditorState(stepId: string | undefined, trigger: boolean) {
  const { isAdmin } = useAuth();
  const [domainId, setDomainId] = useState<string | null>(null);
  const [agent, setAgent] = useState<AgentData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [domainArtifacts, setDomainArtifacts] = useState<DomainArtifact[]>([]);
  const [domainOntologies, setDomainOntologies] = useState<DomainOntology[]>([]);
  const [domainTools, setDomainTools] = useState<DomainToolItem[]>([]);

  const [selectedInputArtifactIds, setSelectedInputArtifactIds] = useState<Set<string>>(new Set());
  const [selectedOutputArtifactId, setSelectedOutputArtifactId] = useState<string | null>(null);
  const [selectedOntologyIds, setSelectedOntologyIds] = useState<Set<string>>(new Set());
  const [selectedToolNames, setSelectedToolNames] = useState<Set<string>>(new Set());
  const [selectedStepToolIds, setSelectedStepToolIds] = useState<Set<string>>(new Set());
  const [stepArtifactTools, setStepArtifactTools] = useState<StepArtifactToolData[]>([]);
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);

  useEffect(() => {
    if (!stepId || !trigger) return;
    load(stepId);
  }, [stepId, trigger]);

  const load = async (id: string) => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_step_configuration', { _step_id: id });
      if (error) throw error;
      const result = data as any;
      setDomainId(result.domain_id);
      setDomainArtifacts(result.domain_artifacts || []);
      setDomainOntologies(result.domain_ontologies || []);
      setDomainTools(result.domain_tools || []);
      if (result.agent) {
        setAgent(result.agent);
        setSelectedToolNames(new Set(result.agent.tools || []));
      } else {
        setAgent(null);
        setSelectedToolNames(new Set());
      }
      setSelectedInputArtifactIds(new Set(result.input_artifact_ids || []));
      const outputId = (result.output_artifact_ids || [])[0];
      setSelectedOutputArtifactId(outputId || null);
      setSelectedOntologyIds(new Set(result.ontology_ids || []));
      setSelectedStepToolIds(new Set(result.step_tool_ids || []));
      setStepArtifactTools(result.step_artifact_tools || []);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const save = async (stepId: string, onDone?: () => void) => {
    setIsSaving(true);
    try {
      const satPayload = stepArtifactTools.map(t => ({
        artifact_id: t.artifact_id,
        domain_tool_id: t.domain_tool_id,
        direction: t.direction,
      }));
      const { error } = await supabase.rpc('save_step_configuration', {
        _step_id: stepId,
        _input_artifact_ids: Array.from(selectedInputArtifactIds),
        _output_artifact_id: selectedOutputArtifactId || null,
        _ontology_ids: Array.from(selectedOntologyIds),
        _tool_names: Array.from(selectedToolNames),
        _step_tool_ids: Array.from(selectedStepToolIds),
        _step_artifact_tools: satPayload as any,
      });
      if (error) throw error;
      toast.success('Шаг сохранён');
      onDone?.();
    } catch (e) {
      console.error(e);
      toast.error('Ошибка сохранения');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleInput = (id: string) => setSelectedInputArtifactIds(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
  });
  const toggleOntology = (id: string) => setSelectedOntologyIds(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
  });
  const toggleTool = (name: string) => setSelectedToolNames(prev => {
    const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n;
  });
  const toggleStepTool = (toolId: string) => setSelectedStepToolIds(prev => {
    const n = new Set(prev); n.has(toolId) ? n.delete(toolId) : n.add(toolId); return n;
  });
  const getArtifactTool = (artifactId: string, direction: 'input' | 'output') =>
    stepArtifactTools.find(t => t.artifact_id === artifactId && t.direction === direction);
  const setArtifactTool = (artifactId: string, direction: 'input' | 'output', toolId: string | null) =>
    setStepArtifactTools(prev => {
      const filtered = prev.filter(t => !(t.artifact_id === artifactId && t.direction === direction));
      if (toolId) filtered.push({ artifact_id: artifactId, domain_tool_id: toolId, direction });
      return filtered;
    });

  const mcpTools = domainTools.filter(t => (t.tool_type === 'mcp' || t.tool_type === 'api') && t.config?.url);
  const builtInTools = domainTools.filter(t => t.tool_type === 'mcp' && !t.config?.url);

  return {
    isAdmin, domainId, agent, setAgent,
    isLoading, isSaving, save,
    domainArtifacts, domainOntologies, domainTools,
    selectedInputArtifactIds, selectedOutputArtifactId, setSelectedOutputArtifactId,
    selectedOntologyIds, selectedToolNames, selectedStepToolIds,
    stepArtifactTools,
    promptEditorOpen, setPromptEditorOpen,
    toggleInput, toggleOntology, toggleTool, toggleStepTool,
    getArtifactTool, setArtifactTool,
    mcpTools, builtInTools,
    hasCustomPrompt: !!agent?.system_prompt,
  };
}

// ─── Shared content ───────────────────────────────────────────────────────────

function EditorContent({
  step,
  state,
}: {
  step: Step;
  state: ReturnType<typeof useStepEditorState>;
}) {
  const {
    isAdmin, agent, setAgent, isLoading,
    domainArtifacts, domainOntologies,
    selectedInputArtifactIds, selectedOutputArtifactId, setSelectedOutputArtifactId,
    selectedOntologyIds, selectedToolNames, selectedStepToolIds,
    promptEditorOpen, setPromptEditorOpen,
    toggleInput, toggleOntology, toggleTool, toggleStepTool,
    getArtifactTool, setArtifactTool,
    mcpTools, builtInTools, hasCustomPrompt,
  } = state;

  if (isLoading) {
    return <div className="py-8 text-center text-sm text-muted-foreground">Загрузка...</div>;
  }

  return (
    <>
      <div className="space-y-4">
        {/* TOP: Expert Lenses */}
        <div className="flex justify-center">
          <div className="w-[30%] min-w-[200px]">
            <SelectionSection icon={<Brain className="w-4 h-4 text-amber-500" />} title="Лупы экспертов" emptyText="Нет доменных глоссариев">
              {domainOntologies.map(o => (
                <CheckItem key={o.id} label={o.name} checked={selectedOntologyIds.has(o.id)} onToggle={() => toggleOntology(o.id)} />
              ))}
            </SelectionSection>
          </div>
        </div>

        {/* MIDDLE: Input | Agent | Output */}
        <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-stretch">
          <SelectionSection icon={<FileText className="w-4 h-4 text-blue-500" />} title="Входные документы" emptyText="Нет документов">
            {domainArtifacts.map(a => (
              <ArtifactWithTool
                key={a.id} artifact={a}
                checked={selectedInputArtifactIds.has(a.id)}
                onToggle={() => toggleInput(a.id)}
                direction="input" mcpTools={mcpTools}
                currentTool={getArtifactTool(a.id, 'input')}
                onSetTool={(toolId) => setArtifactTool(a.id, 'input', toolId)}
                showToolAttach={selectedInputArtifactIds.has(a.id)}
                stepId={step.id}
              />
            ))}
          </SelectionSection>

          <div className="flex flex-col items-center justify-center gap-3 px-4 min-w-[180px]">
            <Sparkles className="w-7 h-7 text-primary/60" />
            <p className="text-xs text-muted-foreground text-center leading-relaxed max-w-[160px]">
              Агент преобразовывает документы на входе в документ на выходе через призму луп эксперта используя инструменты
            </p>
            {isAdmin && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setPromptEditorOpen(true)}>
                <Settings className={`w-3.5 h-3.5 ${hasCustomPrompt ? 'text-amber-500' : ''}`} />
                <span className={hasCustomPrompt ? 'text-amber-500 font-medium' : ''}>
                  {hasCustomPrompt ? 'Промпт настроен' : 'Настроить промпт'}
                </span>
              </Button>
            )}
          </div>

          <SelectionSection icon={<FileText className="w-4 h-4 text-green-500" />} title="Выходной документ" emptyText="Нет документов">
            {domainArtifacts.map(a => (
              <ArtifactWithTool
                key={a.id} artifact={a}
                checked={selectedOutputArtifactId === a.id}
                onToggle={() => setSelectedOutputArtifactId(selectedOutputArtifactId === a.id ? null : a.id)}
                isRadio direction="output" mcpTools={mcpTools}
                currentTool={getArtifactTool(a.id, 'output')}
                onSetTool={(toolId) => setArtifactTool(a.id, 'output', toolId)}
                showToolAttach={selectedOutputArtifactId === a.id}
              />
            ))}
          </SelectionSection>
        </div>

        {/* BOTTOM: Tools (admin only) */}
        {isAdmin && (
          <div className="flex justify-center">
            <div className="w-[30%] min-w-[200px]">
              <SelectionSection icon={<Link2 className="w-4 h-4 text-orange-500" />} title="Инструменты" emptyText="Нет инструментов">
                {[...builtInTools, ...mcpTools].map(t => {
                  const isBuiltIn = builtInTools.some(b => b.id === t.id);
                  return (
                    <CheckItem key={t.id} label={t.name}
                      checked={isBuiltIn ? selectedToolNames.has(t.name) : selectedStepToolIds.has(t.id)}
                      onToggle={() => isBuiltIn ? toggleTool(t.name) : toggleStepTool(t.id)}
                    />
                  );
                })}
              </SelectionSection>
            </div>
          </div>
        )}
      </div>

      {agent && (
        <StepPromptEditor
          open={promptEditorOpen}
          onOpenChange={setPromptEditorOpen}
          agent={agent}
          onSaved={(updatedAgent) => setAgent(updatedAgent)}
        />
      )}
    </>
  );
}

// ─── Dialog variant (legacy / used elsewhere) ────────────────────────────────

export function StepEditor({ step, open, onOpenChange, onSave }: StepEditorProps) {
  const state = useStepEditorState(step.id, open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6 pb-2">
          <div className="flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Settings className="w-5 h-5 text-primary" />
              Настройка шага: {step.name}
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                <X className="w-4 h-4 mr-1" />Отмена
              </Button>
              <Button size="sm" onClick={() => state.save(step.id, () => { onSave?.(); onOpenChange(false); })} disabled={state.isSaving}>
                <Save className="w-4 h-4 mr-1" />
                {state.isSaving ? 'Сохранение...' : 'Сохранить'}
              </Button>
            </div>
          </div>
        </DialogHeader>
        <div className="px-6 pb-6">
          <EditorContent step={step} state={state} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Bottom-panel variant (workflow editor) ──────────────────────────────────

export function StepEditorPanel({ step, onClose, onSave, onDelete }: StepEditorPanelProps) {
  const state = useStepEditorState(step?.id, !!step);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!step) return null;

  return (
    <>
      <div className="flex-shrink-0 border-t border-border/50 bg-card/95 backdrop-blur-sm flex flex-col relative h-full">
        {/* Panel header */}
        <div className="flex items-center gap-3 px-4 py-2 border-b border-border/40 flex-shrink-0">
          <Settings className="w-4 h-4 text-primary/70 flex-shrink-0" />
          <span className="text-sm font-medium text-foreground truncate flex-1">{step.name}</span>
          <div className="flex items-center gap-1 ml-auto">
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onClose}>
              <ChevronDown className="w-3.5 h-3.5 mr-1" />
              Скрыть
            </Button>
            <Button size="sm" className="h-7 px-2 text-xs gap-1" onClick={() => state.save(step.id, onSave)} disabled={state.isSaving}>
              <Save className="w-3.5 h-3.5" />
              {state.isSaving ? 'Сохранение...' : 'Сохранить'}
            </Button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <EditorContent step={step} state={state} />
        </div>

        {/* Delete button — fixed bottom right of panel */}
        {onDelete && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="absolute bottom-3 right-3 z-10 w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
            title="Удалить шаг"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Confirm delete */}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить шаг?</AlertDialogTitle>
            <AlertDialogDescription>Все связи шага также будут удалены. Действие необратимо.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { onDelete(step.id); setConfirmDelete(false); onClose(); }}
            >Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ─── Sub-components ──────────────────────────────────────

function SelectionSection({
  icon,
  title,
  emptyText,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  emptyText: string;
  children: React.ReactNode;
}) {
  const childArray = Array.isArray(children) ? children : [children];
  const hasItems = childArray.some(Boolean) && childArray.length > 0;

  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
      <Label className="flex items-center gap-2 text-sm font-medium">
        {icon}
        {title}
      </Label>
      {hasItems ? (
        <div className="space-y-1 max-h-[120px] overflow-y-auto">{children}</div>
      ) : (
        <div className="text-xs text-muted-foreground py-2 text-center">{emptyText}</div>
      )}
    </div>
  );
}

function CheckItem({
  label,
  subtitle,
  checked,
  onToggle,
}: {
  label: string;
  subtitle?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label className="flex items-center gap-2 p-1.5 rounded hover:bg-muted/50 cursor-pointer text-sm">
      <Checkbox checked={checked} onCheckedChange={onToggle} />
      <div>
        <span className="font-mono text-xs">{label}</span>
        {subtitle && <div className="text-[10px] text-muted-foreground">{subtitle}</div>}
      </div>
    </label>
  );
}

function ArtifactWithTool({
  artifact,
  checked,
  onToggle,
  isRadio,
  direction,
  mcpTools,
  currentTool,
  onSetTool,
  showToolAttach,
  stepId,
}: {
  artifact: { id: string; name: string };
  checked: boolean;
  onToggle: () => void;
  isRadio?: boolean;
  direction: 'input' | 'output';
  mcpTools: DomainToolItem[];
  currentTool: StepArtifactToolData | undefined;
  onSetTool: (toolId: string | null) => void;
  showToolAttach: boolean;
  stepId?: string;
}) {
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const boundTool = currentTool ? mcpTools.find(t => t.id === currentTool.domain_tool_id) : null;
  const isConnected = !!boundTool;

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 p-1.5 rounded hover:bg-muted/50 text-sm">
        {isRadio ? (
          <div
            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors cursor-pointer flex-shrink-0 ${
              checked ? 'border-primary bg-primary' : 'border-muted-foreground'
            }`}
            onClick={onToggle}
          >
            {checked && <div className="w-1.5 h-1.5 rounded-full bg-primary-foreground" />}
          </div>
        ) : (
          <Checkbox
            id={`artifact-${artifact.id}`}
            checked={checked}
            onCheckedChange={onToggle}
            className="flex-shrink-0"
          />
        )}

        <span className="font-mono text-xs flex-1 truncate">{artifact.name}</span>

        {showToolAttach && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={`w-5 h-5 flex items-center justify-center rounded transition-colors ${
                      isConnected
                        ? 'text-green-500 hover:text-green-600'
                        : 'text-muted-foreground/40 hover:text-muted-foreground'
                    }`}
                  >
                    <PlugZap className="w-3.5 h-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-2" side="left">
                  <p className="text-xs font-medium text-muted-foreground mb-2">Инструмент ({direction})</p>
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => { onSetTool(null); setPopoverOpen(false); }}
                      className={`w-full text-left px-2 py-1.5 text-xs rounded hover:bg-muted flex items-center gap-2 ${!isConnected ? 'text-primary font-medium' : ''}`}
                    >
                      <Unlink className="w-3 h-3" />
                      Не подключён
                    </button>
                    {mcpTools.map(tool => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => { onSetTool(tool.id); setPopoverOpen(false); }}
                        className={`w-full text-left px-2 py-1.5 text-xs rounded hover:bg-muted flex items-center gap-2 ${
                          boundTool?.id === tool.id ? 'text-primary font-medium' : ''
                        }`}
                      >
                        <Plug className="w-3 h-3" />
                        {tool.name}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </TooltipTrigger>
            <TooltipContent side="left">
              {isConnected ? `Инструмент: ${boundTool?.name}` : 'Подключить инструмент'}
            </TooltipContent>
          </Tooltip>
        )}

        {stepId && direction === 'input' && checked && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/40 hover:text-muted-foreground transition-colors"
                onClick={() => setTestDialogOpen(true)}
              >
                <PlayCircle className="w-3.5 h-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left">Тест предобработки</TooltipContent>
          </Tooltip>
        )}
      </div>

      {testDialogOpen && stepId && (
        <TestPreprocessingDialog
          open={testDialogOpen}
          onOpenChange={setTestDialogOpen}
          stepId={stepId}
          artifactId={artifact.id}
          artifactName={artifact.name}
          toolId=""
          toolName=""
        />
      )}

    </div>
  );
}

// ─── Step Prompt Editor ──────────────────────────────────

function StepPromptEditor({
  open,
  onOpenChange,
  agent,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agent: AgentData;
  onSaved: (agent: AgentData) => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [model, setModel] = useState(agent.prompt_id ? '' : 'gpt-4o-mini');
  const [promptId, setPromptId] = useState<string | null>(agent.prompt_id);
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const [prompts, setPrompts] = useState<{ id: string; name: string; model: string }[]>([]);
  const [systemPrompt, setSystemPrompt] = useState(agent.system_prompt || '');
  const [availableModels] = useState([
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
    { id: 'gpt-4o', name: 'GPT-4o' },
    { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
    { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet' },
  ]);

  useEffect(() => {
    if (open) loadPrompts();
  }, [open]);

  const loadPrompts = async () => {
    const { data } = await supabase.from('prompts').select('id, name, model').order('name');
    setPrompts(data || []);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updateData: any = {};
      if (promptId) {
        updateData.prompt_id = promptId;
        updateData.system_prompt = null;
      } else {
        updateData.prompt_id = null;
        updateData.system_prompt = systemPrompt;
        if (model) updateData.model = model;
      }
      const { error } = await supabase.from('agents').update(updateData).eq('id', agent.id);
      if (error) throw error;
      toast.success('Промпт сохранён');
      onSaved({ ...agent, ...updateData });
      onOpenChange(false);
    } catch (e) {
      toast.error('Ошибка сохранения промпта');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto p-0">
          <DialogHeader className="px-6 pt-6 pb-2">
            <div className="flex items-center justify-between">
              <DialogTitle className="flex items-center gap-2">
                <Brain className="w-5 h-5 text-primary" />
                Настройка промпта агента
              </DialogTitle>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                  <X className="w-4 h-4 mr-1" />Отмена
                </Button>
                <Button size="sm" onClick={handleSave} disabled={isSaving}>
                  <Save className="w-4 h-4 mr-1" />
                  {isSaving ? 'Сохранение...' : 'Сохранить'}
                </Button>
              </div>
            </div>
          </DialogHeader>

          <div className="px-6 pb-6 space-y-4">
            <div>
              <Label className="text-sm font-medium flex items-center gap-2 mb-2">
                <BookOpen className="w-4 h-4 text-blue-500" />
                Шаблон промпта
              </Label>
              <Select value={promptId || '__custom__'} onValueChange={(v) => {
                if (v === '__custom__') setPromptId(null);
                else setPromptId(v);
              }}>
                <SelectTrigger>
                  <SelectValue placeholder="Выберите шаблон или настройте вручную" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__custom__">Настройка вручную</SelectItem>
                  {prompts.map(p => (
                    <SelectItem key={p.id} value={p.id}>{p.name} ({p.model})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {!promptId && (
              <>
                <div>
                  <Label className="text-sm font-medium mb-2 block">Модель</Label>
                  <Select value={model} onValueChange={setModel}>
                    <SelectTrigger><SelectValue placeholder="Выберите модель" /></SelectTrigger>
                    <SelectContent>
                      {availableModels.map(m => (
                        <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label className="text-sm font-medium flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-orange-500" />
                      Системный промпт
                    </Label>
                    <Button variant="ghost" size="sm" onClick={() => setPromptEditorOpen(true)} className="h-7 text-xs gap-1">
                      <Settings className="w-3.5 h-3.5" />
                      Настройка
                    </Button>
                  </div>
                  <textarea
                    className="w-full min-h-[120px] text-xs font-mono bg-muted/50 rounded-lg p-3 border border-border resize-y outline-none focus:ring-1 focus:ring-primary"
                    value={systemPrompt}
                    onChange={e => setSystemPrompt(e.target.value)}
                    placeholder="Вы — AI-ассистент, помогающий..."
                  />
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {!promptId && (
        <PromptEditorDialog
          open={promptEditorOpen}
          onOpenChange={(open) => {
            if (!open) setPromptEditorOpen(false);
          }}
          promptName={systemPrompt}
        />
      )}

    </>
  );
}
