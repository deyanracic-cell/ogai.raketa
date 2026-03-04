export interface ProjectTool {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  toolType: 'mcp' | 'api' | 'custom';
  config: Record<string, unknown>;
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const BUILT_IN_TOOLS = [
  { name: 'web_search', label: 'Поиск в интернете', description: 'Поиск информации в интернете', toolType: 'mcp' as const, config: {} },
  { name: 'code_interpreter', label: 'Интерпретатор кода', description: 'Выполнение и анализ кода', toolType: 'mcp' as const, config: {} },
  { name: 'file_reader', label: 'Чтение файлов', description: 'Чтение и анализ загруженных документов', toolType: 'mcp' as const, config: {} },
  { name: 'image_analysis', label: 'Анализ изображений', description: 'Распознавание и анализ изображений', toolType: 'mcp' as const, config: {} },
  {
    name: 'wikipedia',
    label: 'Wikipedia',
    description: 'Поиск и извлечение статей из Wikipedia (ru/en)',
    toolType: 'api' as const,
    config: {
      url: 'https://ru.wikipedia.org/w/api.php',
      auth_type: 'none' as const,
      headers: { 'User-Agent': 'OGAI/1.0 (ogai-platform)' },
    },
  },
  {
    name: 'cup_postgres',
    label: 'ЦУП Postgres',
    description: 'Доступ к базам данных PostgreSQL через MCP-протокол',
    toolType: 'mcp' as const,
    config: {},
  },
  {
    name: 'cup_git',
    label: 'ЦУП Git',
    description: 'Работа с Git-репозиториями через MCP-протокол',
    toolType: 'mcp' as const,
    config: {},
  },
] as const;
