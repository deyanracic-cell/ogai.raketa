import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Plus, Wrench, Trash2, Settings2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { BUILT_IN_TOOLS } from '@/types/tools';

interface ProjectTool {
  id: string;
  name: string;
  description: string | null;
  tool_type: string;
  config: Record<string, unknown>;
  is_enabled: boolean;
}

interface ProjectToolsManagerProps {
  projectId: string;
  canEdit: boolean;
}

export function ProjectToolsManager({ projectId, canEdit }: ProjectToolsManagerProps) {
  const [tools, setTools] = useState<ProjectTool[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<ProjectTool | null>(null);
  
  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [toolType, setToolType] = useState('mcp');
  const [isEnabled, setIsEnabled] = useState(true);

  useEffect(() => {
    loadTools();
  }, [projectId]);

  const loadTools = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('project_tools')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setTools((data || []).map(d => ({
        ...d,
        config: (d.config as Record<string, unknown>) || {},
      })));
    } catch (error) {
      console.error('Error loading tools:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const resetForm = () => {
    setName('');
    setDescription('');
    setToolType('mcp');
    setIsEnabled(true);
    setEditingTool(null);
  };

  const openAddDialog = () => {
    resetForm();
    setIsDialogOpen(true);
  };

  const openEditDialog = (tool: ProjectTool) => {
    setEditingTool(tool);
    setName(tool.name);
    setDescription(tool.description || '');
    setToolType(tool.tool_type);
    setIsEnabled(tool.is_enabled);
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Введите название инструмента');
      return;
    }

    try {
      if (editingTool) {
        const { error } = await supabase
          .from('project_tools')
          .update({
            name: name.trim(),
            description: description.trim() || null,
            tool_type: toolType,
            is_enabled: isEnabled,
          })
          .eq('id', editingTool.id);

        if (error) throw error;
        toast.success('Инструмент обновлён');
      } else {
        const { error } = await supabase
          .from('project_tools')
          .insert({
            project_id: projectId,
            name: name.trim(),
            description: description.trim() || null,
            tool_type: toolType,
            is_enabled: isEnabled,
          });

        if (error) throw error;
        toast.success('Инструмент добавлен');
      }

      setIsDialogOpen(false);
      resetForm();
      loadTools();
    } catch (error) {
      console.error('Error saving tool:', error);
      toast.error('Ошибка сохранения');
    }
  };

  const handleDelete = async (toolId: string) => {
    try {
      const { error } = await supabase
        .from('project_tools')
        .delete()
        .eq('id', toolId);

      if (error) throw error;
      toast.success('Инструмент удалён');
      loadTools();
    } catch (error) {
      console.error('Error deleting tool:', error);
      toast.error('Ошибка удаления');
    }
  };

  const toggleEnabled = async (tool: ProjectTool) => {
    try {
      const { error } = await supabase
        .from('project_tools')
        .update({ is_enabled: !tool.is_enabled })
        .eq('id', tool.id);

      if (error) throw error;
      loadTools();
    } catch (error) {
      console.error('Error toggling tool:', error);
    }
  };

  const addBuiltInTool = async (builtIn: typeof BUILT_IN_TOOLS[number]) => {
    const exists = tools.some(t => t.name === builtIn.name);
    if (exists) {
      toast.error('Этот инструмент уже добавлен');
      return;
    }

    try {
      const { error } = await supabase
        .from('project_tools')
        .insert({
          project_id: projectId,
          name: builtIn.name,
          description: builtIn.description,
          tool_type: 'mcp',
          is_enabled: true,
        });

      if (error) throw error;
      toast.success('Инструмент добавлен');
      loadTools();
    } catch (error) {
      console.error('Error adding built-in tool:', error);
      toast.error('Ошибка добавления');
    }
  };

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Загрузка...</div>;
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Wrench className="w-4 h-4" />
            Инструменты проекта
          </CardTitle>
          {canEdit && (
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline" onClick={openAddDialog}>
                  <Plus className="w-4 h-4 mr-1" />
                  Добавить
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {editingTool ? 'Редактировать инструмент' : 'Добавить инструмент'}
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                  <div className="space-y-2">
                    <Label>Название</Label>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="web_search, code_interpreter..."
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Описание</Label>
                    <Textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Описание инструмента"
                      rows={3}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Тип</Label>
                    <Select value={toolType} onValueChange={setToolType}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mcp">MCP</SelectItem>
                        <SelectItem value="api">API</SelectItem>
                        <SelectItem value="custom">Кастомный</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between">
                    <Label>Включён</Label>
                    <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="ghost" onClick={() => setIsDialogOpen(false)}>
                      Отмена
                    </Button>
                    <Button onClick={handleSave}>
                      {editingTool ? 'Сохранить' : 'Добавить'}
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {tools.length === 0 ? (
          <div className="text-sm text-muted-foreground text-center py-4">
            Нет добавленных инструментов
          </div>
        ) : (
          <div className="space-y-2">
            {tools.map((tool) => (
              <div
                key={tool.id}
                className="flex items-center justify-between p-2 rounded-md bg-muted/50 group"
              >
                <div className="flex items-center gap-3">
                  <Switch
                    checked={tool.is_enabled}
                    onCheckedChange={() => canEdit && toggleEnabled(tool)}
                    disabled={!canEdit}
                  />
                  <div>
                    <div className="font-mono text-sm">{tool.name}</div>
                    {tool.description && (
                      <div className="text-xs text-muted-foreground">{tool.description}</div>
                    )}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={() => openEditDialog(tool)}
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() => handleDelete(tool.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {canEdit && tools.length < BUILT_IN_TOOLS.length && (
          <div className="pt-2 border-t">
            <div className="text-xs text-muted-foreground mb-2">Быстрое добавление:</div>
            <div className="flex flex-wrap gap-1">
              {BUILT_IN_TOOLS.filter(
                (bt) => !tools.some((t) => t.name === bt.name)
              ).map((builtIn) => (
                <Button
                  key={builtIn.name}
                  size="sm"
                  variant="outline"
                  className="text-xs h-7"
                  onClick={() => addBuiltInTool(builtIn)}
                >
                  + {builtIn.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
