import type { Account, Workflow, Stage, Step, Edge, Artifact, Ontology } from '@/types/workflow';

// Mock Ontologies
const mockOntologies: Record<string, Ontology[]> = {
  'artifact-1': [{
    id: 'onto-1',
    artifactId: 'artifact-1',
    name: 'Основная онтология',
    ttlContent: '@prefix og: <http://og.ai/ontology#> .\nog:RequirementsDocument a og:DocumentType .',
    conceptCloud: ['требования', 'функциональность', 'система', 'пользователь', 'интерфейс', 'API'],
    ontologyType: 'artifact',
    generatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  }],
  'artifact-2': [{
    id: 'onto-2',
    artifactId: 'artifact-2',
    name: 'Основная онтология',
    ttlContent: '@prefix og: <http://og.ai/ontology#> .\nog:TechnicalSpec a og:DocumentType .',
    conceptCloud: ['архитектура', 'компоненты', 'интеграция', 'база данных', 'сервис'],
    ontologyType: 'artifact',
    generatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  }],
  'artifact-3': [{
    id: 'onto-3',
    artifactId: 'artifact-3',
    name: 'Основная онтология',
    ttlContent: '@prefix og: <http://og.ai/ontology#> .\nog:TestPlan a og:DocumentType .',
    conceptCloud: ['тестирование', 'сценарии', 'валидация', 'качество', 'критерии'],
    ontologyType: 'artifact',
    generatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  }],
  'artifact-4': [{
    id: 'onto-4',
    artifactId: 'artifact-4',
    name: 'Основная онтология',
    ttlContent: '@prefix og: <http://og.ai/ontology#> .\nog:UserGuide a og:DocumentType .',
    conceptCloud: ['руководство', 'инструкция', 'пользователь', 'шаги', 'примеры'],
    ontologyType: 'artifact',
    generatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  }],
};

// Mock Artifacts with Markdown descriptions
export const artifacts: Artifact[] = [
  {
    id: 'artifact-1',
    name: 'Требования к продукту',
    description: `## Структура документа

### Обязательные разделы:
1. **Бизнес-цели** — описание целей проекта
2. **Функциональные требования** — список функций
3. **Нефункциональные требования** — производительность, безопасность

### Формат:
- Каждое требование должно иметь уникальный ID
- Приоритет: \`Высокий\`, \`Средний\`, \`Низкий\`
- Статус: *Новое*, *Утверждено*, *Отклонено*`,
    domainId: 'domain-1',
    ontologies: mockOntologies['artifact-1'],
  },
  {
    id: 'artifact-2',
    name: 'Техническая спецификация',
    description: `## Шаблон технической спецификации

### Содержание:
- **Архитектура системы** — диаграммы и описание
- **API спецификация** — endpoints, форматы данных
- **Модель данных** — схема БД

> ⚠️ Документ должен соответствовать стандарту RFC 2119

\`\`\`
MUST, SHALL, SHOULD, MAY
\`\`\``,
    domainId: 'domain-1',
    ontologies: mockOntologies['artifact-2'],
  },
  {
    id: 'artifact-3',
    name: 'План тестирования',
    description: `## Тест-план

### Разделы:
1. **Scope** — границы тестирования
2. **Test Cases** — таблица тестов
3. **Критерии приёмки**

| Поле | Описание |
|------|----------|
| ID | Уникальный номер |
| Steps | Шаги выполнения |
| Expected | Ожидаемый результат |`,
    domainId: 'domain-1',
    ontologies: mockOntologies['artifact-3'],
  },
  {
    id: 'artifact-4',
    name: 'Руководство пользователя',
    description: '', // Empty - no template icon should show
    domainId: 'domain-1',
    ontologies: mockOntologies['artifact-4'],
  },
];

// Mock Stages
export const stages: Stage[] = [
  { id: 'stage-1', name: 'Анализ', color: 1, order: 1 },
  { id: 'stage-2', name: 'Проектирование', color: 2, order: 2 },
  { id: 'stage-3', name: 'Разработка', color: 3, order: 3 },
  { id: 'stage-4', name: 'Документация', color: 4, order: 4 },
];

// Mock Steps
export const steps: Step[] = [
  {
    id: 'step-1',
    name: 'Сбор требований',
    stageId: 'stage-1',
    position: { x: 100, y: 150 },
    inputArtifacts: [artifacts[0]],
    outputArtifacts: [artifacts[1]],
    agentId: 'agent-1',
    isValid: true,
  },
  {
    id: 'step-2',
    name: 'Анализ требований',
    stageId: 'stage-1',
    position: { x: 100, y: 300 },
    inputArtifacts: [artifacts[0]],
    outputArtifacts: [artifacts[1], artifacts[2]],
    agentId: 'agent-2',
    isValid: true,
  },
  {
    id: 'step-3',
    name: 'Проектирование архитектуры',
    stageId: 'stage-2',
    position: { x: 350, y: 200 },
    inputArtifacts: [artifacts[1]],
    outputArtifacts: [artifacts[2]],
    agentId: 'agent-3',
    isValid: true,
  },
  {
    id: 'step-4',
    name: 'Создание спецификации',
    stageId: 'stage-2',
    position: { x: 350, y: 350 },
    inputArtifacts: [artifacts[1]],
    outputArtifacts: [artifacts[2], artifacts[3]],
    agentId: 'agent-4',
    isValid: true,
  },
  {
    id: 'step-5',
    name: 'Разработка модулей',
    stageId: 'stage-3',
    position: { x: 600, y: 275 },
    inputArtifacts: [artifacts[2]],
    outputArtifacts: [artifacts[3]],
    agentId: 'agent-5',
    isValid: true,
  },
  {
    id: 'step-6',
    name: 'Генерация документации',
    stageId: 'stage-4',
    position: { x: 850, y: 275 },
    inputArtifacts: [artifacts[2]],
    outputArtifacts: [artifacts[3]],
    agentId: 'agent-6',
    isValid: true,
  },
];

// Mock Edges
export const edges: Edge[] = [
  { id: 'edge-1', sourceStepId: 'step-1', targetStepId: 'step-3' },
  { id: 'edge-2', sourceStepId: 'step-2', targetStepId: 'step-3' },
  { id: 'edge-3', sourceStepId: 'step-2', targetStepId: 'step-4' },
  { id: 'edge-4', sourceStepId: 'step-3', targetStepId: 'step-5' },
  { id: 'edge-5', sourceStepId: 'step-4', targetStepId: 'step-5' },
  { id: 'edge-6', sourceStepId: 'step-5', targetStepId: 'step-6' },
];

// Mock Workflow
export const workflow: Workflow = {
  id: 'workflow-1',
  name: 'Product Development Pipeline',
  projectId: 'project-1',
  stages,
  steps,
  edges,
};

// Mock Account hierarchy
export const mockAccount: Account = {
  id: 'account-1',
  name: 'OG Corporation',
  isPartner: false,
  partnerStatus: null,
  userRole: null,
  domains: [
    {
      id: 'domain-1',
      name: 'Engineering',
      accountId: 'account-1',
      status: 'draft' as const,
      artifactRepository: artifacts,
      projects: [
        {
          id: 'project-1',
          name: 'OG.AI Platform',
          domainId: 'domain-1',
          isPublished: false,
          workflows: [workflow],
        },
        {
          id: 'project-2',
          name: 'Mobile App',
          domainId: 'domain-1',
          isPublished: false,
          workflows: [],
        },
      ],
    },
    {
      id: 'domain-2',
      name: 'Marketing',
      accountId: 'account-1',
      status: 'draft' as const,
      artifactRepository: [],
      projects: [
        {
          id: 'project-3',
          name: 'Campaign Q1',
          domainId: 'domain-2',
          isPublished: false,
          workflows: [],
        },
      ],
    },
  ],
};
