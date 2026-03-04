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
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Plus, Wrench, Trash2, Settings2, ChevronDown, ListPlus, FilePlus, Plug, Loader2, CheckCircle2, XCircle, ChevronRight } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { BUILT_IN_TOOLS } from '@/types/tools';
import { Badge } from '@/components/ui/badge';
import { PromptEditorDialog } from '@/components/domain/PromptEditorDialog';
import { useAuth } from '@/hooks/useAuth';

interface ToolConfig {
  url?: string;
  auth_type?: 'none' | 'bearer' | 'api_key';
  auth_config?: Record<string, string>;
  headers?: Record<string, string>;
}

interface DomainTool {
  id: string;
  name: string;
  description: string | null;
  tool_type: string;
  config: ToolConfig;
  is_enabled: boolean;
}

interface McpToolInfo {
  name: string;
  description: string | null;
  inputSchema: any;
}

interface DomainToolsManagerProps {
  domainId: string;
  canEdit: boolean;
}

export function DomainToolsManager({ domainId, canEdit }: DomainToolsManagerProps) {
  const { isAdmin } = useAuth();
  const [tools, setTools] = useState<DomainTool[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isSelectDialogOpen, setIsSelectDialogOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<DomainTool | null>(null);
  const [prePromptOpen, setPrePromptOpen] = useState(false);
  const [postPromptOpen, setPostPromptOpen] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [toolType, setToolType] = useState('mcp');
  const [isEnabled, setIsEnabled] = useState(true);

  // MCP config
  const [mcpUrl, setMcpUrl] = useState('');
  const [authType, setAuthType] = useState<'none' | 'bearer' | 'api_key'>('none');
  const [bearerToken, setBearerToken] = useState('');
  const [apiKeyHeader, setApiKeyHeader] = useState('X-API-Key');
  const [apiKeyValue, setApiKeyValue] = useState('');
  const [customHeaders, setCustomHeaders] = useState('');

  // Test connection state
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    serverInfo?: any;
    tools?: McpToolInfo[];
    error?: string;
  } | null>(null);

  useEffect(() => {
    loadTools();
  }, [domainId]);

  const loadTools = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('domain_tools')
        .select('*')
        .eq('domain_id', domainId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setTools((data || []).map(d => ({
        ...d,
        config: (d.config as ToolConfig) || {},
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
    setMcpUrl('');
    setAuthType('none');
    setBearerToken('');
    setApiKeyHeader('X-API-Key');
    setApiKeyValue('');
    setCustomHeaders('');
    setEditingTool(null);
    setTestResult(null);
  };

  const openCreateDialog = () => {
    resetForm();
    setIsCreateDialogOpen(true);
  };

  const openSelectDialog = () => {
    setIsSelectDialogOpen(true);
  };

  const openEditDialog = (tool: DomainTool) => {
    setEditingTool(tool);
    setName(tool.name);
    setDescription(tool.description || '');
    setToolType(tool.tool_type);
    setIsEnabled(tool.is_enabled);
    setMcpUrl(tool.config?.url || '');
    setAuthType(tool.config?.auth_type || 'none');
    setBearerToken(tool.config?.auth_config?.token || '');
    setApiKeyHeader(tool.config?.auth_config?.header_name || 'X-API-Key');
    setApiKeyValue(tool.config?.auth_config?.key || '');
    setCustomHeaders(
      tool.config?.headers
        ? Object.entries(tool.config.headers).map(([k, v]) => `${k}: ${v}`).join('\n')
        : ''
    );
    setTestResult(null);
    setIsCreateDialogOpen(true);
  };

  const buildConfig = (): ToolConfig => {
    const config: ToolConfig = {};
    if (toolType === 'mcp' || toolType === 'api') {
      config.url = mcpUrl.trim();
      config.auth_type = authType;
      if (authType === 'bearer') {
        config.auth_config = { token: bearerToken };
      } else if (authType === 'api_key') {
        config.auth_config = { header_name: apiKeyHeader, key: apiKeyValue };
      }
      if (customHeaders.trim()) {
        const parsed: Record<string, string> = {};
        customHeaders.split('\n').forEach(line => {
          const idx = line.indexOf(':');
          if (idx > 0) {
            parsed[line.substring(0, idx).trim()] = line.substring(idx + 1).trim();
          }
        });
        if (Object.keys(parsed).length > 0) config.headers = parsed;
      }
    }
    return config;
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Введите название инструмента');
      return;
    }

    const config = buildConfig();

    try {
      if (editingTool) {
        const { error } = await supabase
          .from('domain_tools')
          .update({
            name: name.trim(),
            description: description.trim() || null,
            tool_type: toolType,
            is_enabled: isEnabled,
            config: config as any,
          })
          .eq('id', editingTool.id);

        if (error) throw error;
        toast.success('Инструмент обновлён');
      } else {
        const { error } = await supabase
          .from('domain_tools')
          .insert({
            domain_id: domainId,
            name: name.trim(),
            description: description.trim() || null,
            tool_type: toolType,
            is_enabled: isEnabled,
            config: config as any,
          });

        if (error) throw error;
        toast.success('Инструмент добавлен');
      }

      setIsCreateDialogOpen(false);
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
        .from('domain_tools')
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

  const toggleEnabled = async (tool: DomainTool) => {
    try {
      const { error } = await supabase
        .from('domain_tools')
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
        .from('domain_tools')
        .insert({
          domain_id: domainId,
          name: builtIn.name,
          description: builtIn.description,
          tool_type: builtIn.toolType || 'mcp',
          is_enabled: true,
          config: (builtIn.config && Object.keys(builtIn.config).length > 0 ? builtIn.config : {}) as any,
        });

      if (error) throw error;
      toast.success('Инструмент добавлен');
      setIsSelectDialogOpen(false);
      loadTools();
    } catch (error) {
      console.error('Error adding built-in tool:', error);
      toast.error('Ошибка добавления');
    }
  };

  const handleTestConnection = async () => {
    if (!mcpUrl.trim()) {
      toast.error('Введите URL MCP-сервера');
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    try {
      const authConfig: Record<string, string> = {};
      if (authType === 'bearer') {
        authConfig.token = bearerToken;
      } else if (authType === 'api_key') {
        authConfig.header_name = apiKeyHeader;
        authConfig.key = apiKeyValue;
      }

      const headersObj: Record<string, string> = {};
      if (customHeaders.trim()) {
        customHeaders.split('\n').forEach(line => {
          const idx = line.indexOf(':');
          if (idx > 0) {
            headersObj[line.substring(0, idx).trim()] = line.substring(idx + 1).trim();
          }
        });
      }

      const { data, error } = await supabase.functions.invoke('test-tool-connection', {
        body: {
          url: mcpUrl.trim(),
          auth_type: authType,
          auth_config: Object.keys(authConfig).length > 0 ? authConfig : undefined,
          headers: Object.keys(headersObj).length > 0 ? headersObj : undefined,
        },
      });

      if (error) throw error;
      setTestResult(data);
    } catch (error: any) {
      console.error('Test connection error:', error);
      setTestResult({ success: false, error: error.message });
    } finally {
      setIsTesting(false);
    }
  };

  const availableBuiltInTools = BUILT_IN_TOOLS.filter(
    (bt) => !tools.some((t) => t.name === bt.name)
  );

  const isMcpOrApi = toolType === 'mcp' || toolType === 'api';

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Загрузка...</div>;
  }

  return (
    <>
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Wrench className="w-4 h-4" />
            Инструменты домена
          </CardTitle>
          {canEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline">
                  <Plus className="w-4 h-4 mr-1" />
                  Добавить
                  <ChevronDown className="w-3 h-3 ml-1" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={openSelectDialog}>
                  <ListPlus className="w-4 h-4 mr-2" />
                  Выбрать из списка
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={openCreateDialog}>
                  <FilePlus className="w-4 h-4 mr-2" />
                  Создать новый
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {isAdmin && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost">
                  <Settings2 className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setPrePromptOpen(true)}>
                  Промпт пре-процессинга
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPostPromptOpen(true)}>
                  Промпт пост-процессинга
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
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
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm">{tool.name}</span>
                      {tool.config?.url && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {tool.tool_type.toUpperCase()}
                        </Badge>
                      )}
                    </div>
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
      </CardContent>

      {/* Select from list dialog */}
      <Dialog open={isSelectDialogOpen} onOpenChange={setIsSelectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Выбрать инструмент</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 pt-4 max-h-[400px] overflow-y-auto">
            {availableBuiltInTools.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-4">
                Все доступные инструменты уже добавлены
              </div>
            ) : (
              availableBuiltInTools.map((builtIn) => (
                <div
                  key={builtIn.name}
                  className="flex items-center justify-between p-3 rounded-md border hover:bg-muted/50 cursor-pointer transition-colors"
                  onClick={() => addBuiltInTool(builtIn)}
                >
                  <div>
                    <div className="font-medium text-sm">{builtIn.label}</div>
                    <div className="text-xs text-muted-foreground">{builtIn.description}</div>
                  </div>
                  <Plus className="w-4 h-4 text-muted-foreground" />
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create/Edit dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={(open) => {
        setIsCreateDialogOpen(open);
        if (!open) resetForm();
      }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingTool ? 'Редактировать инструмент' : 'Создать инструмент'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            {/* Basic info */}
            <div className="space-y-2">
              <Label>Название</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="my_mcp_tool"
              />
            </div>
            <div className="space-y-2">
              <Label>Описание</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Описание инструмента"
                rows={2}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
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
              <div className="flex items-end pb-1">
                <div className="flex items-center gap-2">
                  <Switch checked={isEnabled} onCheckedChange={setIsEnabled} />
                  <Label className="text-sm">Включён</Label>
                </div>
              </div>
            </div>

            {/* MCP / API config */}
            {isMcpOrApi && (
              <div className="space-y-4 border-t pt-4">
                <Label className="text-sm font-semibold flex items-center gap-2">
                  <Plug className="w-4 h-4" />
                  Настройки подключения
                </Label>

                <div className="space-y-2">
                  <Label className="text-xs">URL сервера</Label>
                  <Input
                    value={mcpUrl}
                    onChange={(e) => setMcpUrl(e.target.value)}
                    placeholder="https://my-mcp-server.com/mcp"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Авторизация</Label>
                  <Select value={authType} onValueChange={(v) => setAuthType(v as any)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Без авторизации</SelectItem>
                      <SelectItem value="bearer">Bearer Token</SelectItem>
                      <SelectItem value="api_key">API Key</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {authType === 'bearer' && (
                  <div className="space-y-2">
                    <Label className="text-xs">Bearer Token</Label>
                    <Input
                      type="password"
                      value={bearerToken}
                      onChange={(e) => setBearerToken(e.target.value)}
                      placeholder="sk-..."
                    />
                  </div>
                )}

                {authType === 'api_key' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Имя заголовка</Label>
                      <Input
                        value={apiKeyHeader}
                        onChange={(e) => setApiKeyHeader(e.target.value)}
                        placeholder="X-API-Key"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Значение</Label>
                      <Input
                        type="password"
                        value={apiKeyValue}
                        onChange={(e) => setApiKeyValue(e.target.value)}
                        placeholder="key_..."
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <Label className="text-xs">Дополнительные заголовки (key: value, по строке)</Label>
                  <Textarea
                    value={customHeaders}
                    onChange={(e) => setCustomHeaders(e.target.value)}
                    placeholder={"X-Custom: value\nAnother-Header: value2"}
                    rows={2}
                    className="font-mono text-xs"
                  />
                </div>

                {/* Test connection */}
                <div className="space-y-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleTestConnection}
                    disabled={isTesting || !mcpUrl.trim()}
                    className="gap-2"
                  >
                    {isTesting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plug className="w-4 h-4" />
                    )}
                    {isTesting ? 'Подключение...' : 'Тест подключения'}
                  </Button>

                  {testResult && (
                    <div className={`rounded-lg border p-3 space-y-2 ${
                      testResult.success
                        ? 'border-green-500/30 bg-green-500/5'
                        : 'border-destructive/30 bg-destructive/5'
                    }`}>
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {testResult.success ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                            <span className="text-green-600">Подключение успешно</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4 text-destructive" />
                            <span className="text-destructive">Ошибка подключения</span>
                          </>
                        )}
                      </div>

                      {testResult.error && (
                        <p className="text-xs text-destructive font-mono break-all">
                          {testResult.error}
                        </p>
                      )}

                      {testResult.serverInfo && (
                        <p className="text-xs text-muted-foreground">
                          Сервер: {testResult.serverInfo.name} {testResult.serverInfo.version || ''}
                        </p>
                      )}

                      {testResult.tools && testResult.tools.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-muted-foreground">
                            Методы ({testResult.tools.length}):
                          </p>
                          <div className="max-h-[200px] overflow-y-auto space-y-1">
                            {testResult.tools.map((t, i) => (
                              <Accordion key={i} type="single" collapsible>
                                <AccordionItem value={t.name} className="border-0">
                                  <AccordionTrigger className="py-1 px-2 text-xs hover:no-underline hover:bg-muted/50 rounded">
                                    <span className="font-mono">{t.name}</span>
                                  </AccordionTrigger>
                                  <AccordionContent className="px-2 pb-1">
                                    {t.description && (
                                      <p className="text-[11px] text-muted-foreground mb-1">{t.description}</p>
                                    )}
                                    {t.inputSchema && (
                                      <pre className="text-[10px] font-mono bg-muted rounded p-1.5 overflow-x-auto max-h-[120px]">
                                        {JSON.stringify(t.inputSchema, null, 2)}
                                      </pre>
                                    )}
                                  </AccordionContent>
                                </AccordionItem>
                              </Accordion>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="ghost" onClick={() => setIsCreateDialogOpen(false)}>
                Отмена
              </Button>
              <Button onClick={handleSave}>
                {editingTool ? 'Сохранить' : 'Создать'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>

    <PromptEditorDialog
      open={prePromptOpen}
      onOpenChange={setPrePromptOpen}
      promptName="mcp-preprocessor"
    />
    <PromptEditorDialog
      open={postPromptOpen}
      onOpenChange={setPostPromptOpen}
      promptName="mcp-postprocessor"
    />
    </>
  );
}
