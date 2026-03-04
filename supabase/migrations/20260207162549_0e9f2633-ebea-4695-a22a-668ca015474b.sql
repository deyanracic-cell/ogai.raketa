-- Фаза 1: Реструктуризация онтологий

-- 1. Создаём enum для типов онтологий
CREATE TYPE public.ontology_type AS ENUM ('artifact', 'domain', 'tool');

-- 2. Создаём глобальный каталог типов инструментов
CREATE TABLE public.tool_types (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  ontology_template TEXT, -- базовая TTL-схема для типа
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- RLS для tool_types (глобальный каталог - только админы редактируют, все читают)
ALTER TABLE public.tool_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view tool types"
  ON public.tool_types FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage tool types"
  ON public.tool_types FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Триггер для updated_at
CREATE TRIGGER update_tool_types_updated_at
  BEFORE UPDATE ON public.tool_types
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Модифицируем таблицу ontologies
-- Добавляем тип онтологии
ALTER TABLE public.ontologies 
  ADD COLUMN ontology_type public.ontology_type NOT NULL DEFAULT 'domain';

-- Добавляем связь с типом инструмента (для type='tool')
ALTER TABLE public.ontologies 
  ADD COLUMN tool_type_id UUID REFERENCES public.tool_types(id) ON DELETE SET NULL;

-- Делаем artifact_id nullable (для доменных и инструментальных онтологий)
ALTER TABLE public.ontologies 
  ALTER COLUMN artifact_id DROP NOT NULL;

-- 4. Создаём таблицу связи шагов с доменными онтологиями (линзами)
CREATE TABLE public.step_domain_ontologies (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  step_id UUID NOT NULL REFERENCES public.steps(id) ON DELETE CASCADE,
  ontology_id UUID NOT NULL REFERENCES public.ontologies(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(step_id, ontology_id)
);

-- RLS для step_domain_ontologies
ALTER TABLE public.step_domain_ontologies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Account members can view step ontologies"
  ON public.step_domain_ontologies FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_domain_ontologies.step_id
    AND is_account_member(auth.uid(), d.account_id)
  ));

CREATE POLICY "Account members can manage step ontologies"
  ON public.step_domain_ontologies FOR ALL
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_domain_ontologies.step_id
    AND is_account_member(auth.uid(), d.account_id)
  ));

-- 5. Миграция данных: все существующие онтологии → type='domain'
-- (уже установлено как default, но убедимся)
UPDATE public.ontologies SET ontology_type = 'domain' WHERE ontology_type IS NULL;

-- 6. Индексы для производительности
CREATE INDEX idx_ontologies_type ON public.ontologies(ontology_type);
CREATE INDEX idx_ontologies_tool_type ON public.ontologies(tool_type_id) WHERE tool_type_id IS NOT NULL;
CREATE INDEX idx_step_domain_ontologies_step ON public.step_domain_ontologies(step_id);
CREATE INDEX idx_step_domain_ontologies_ontology ON public.step_domain_ontologies(ontology_id);

-- 7. Добавляем базовые типы инструментов
INSERT INTO public.tool_types (name, description, ontology_template) VALUES
  ('PostgreSQL', 'Реляционная база данных', NULL),
  ('REST API', 'RESTful веб-сервис', NULL),
  ('GraphQL', 'GraphQL API', NULL),
  ('S3 Storage', 'Объектное хранилище', NULL),
  ('Redis', 'Кэш и брокер сообщений', NULL);