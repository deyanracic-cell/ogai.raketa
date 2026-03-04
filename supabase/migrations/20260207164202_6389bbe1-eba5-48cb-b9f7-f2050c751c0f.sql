-- Insert artifact ontology generator prompt
INSERT INTO prompts (name, description, content) VALUES 
('ontology-artifact-generator', 'Промпт для генерации онтологии артефакта на основе его шаблона', 
'Ты эксперт по онтологиям. Твоя задача — создать онтологию артефакта на основе его шаблона (описания структуры).

КОНТЕКСТ:
- Домен: {{DOMAIN_NAME}}
- Описание домена: {{DOMAIN_DESCRIPTION}}
- Артефакт: {{ARTIFACT_NAME}}
- Шаблон артефакта:
{{ARTIFACT_TEMPLATE}}

СТРОГИЕ ТРЕБОВАНИЯ:

1. ВСЕ ЭЛЕМЕНТЫ НА РУССКОМ ЯЗЫКЕ
   - Названия классов, свойств, экземпляров — на русском
   - URI могут быть транслитерацией (например, ex:Dokument, ex:imeetAvtora)

2. ОБЯЗАТЕЛЬНОЕ ОПИСАНИЕ КАЖДОГО ЭЛЕМЕНТА
   - Каждый класс, свойство и экземпляр ДОЛЖЕН иметь rdfs:comment
   - Описание должно быть понятно и человеку, и AI-агенту
   - Описание объясняет назначение, ограничения, контекст использования
   
   Пример:
   ex:Razdel a owl:Class ;
       rdfs:label "Раздел" ;
       rdfs:comment "Структурная единица документа, объединяющая связанный контент. Используется для логической группировки информации. AI-агент должен определять границы раздела по заголовкам и тематической связности." .

3. СТРУКТУРА ОНТОЛОГИИ
   - Отражай поля, разделы и связи из шаблона артефакта
   - Используй стандартные префиксы: rdf, rdfs, owl, xsd, ex
   - Строй иерархию классов где уместно

4. ЭКСПЕРТНОЕ НАЗВАНИЕ
   - Имя должно отражать суть структуры артефакта
   - НЕ использовать слова "онтология", "семантика", "схема"

Формат ответа (только JSON, без markdown):
{
  "name": "Экспертное название",
  "ttl_content": "@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .\\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\\n@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .\\n@prefix ex: <http://example.org/artifact#> .\\n\\n... TTL код с rdfs:comment для каждого элемента ..."
}')
ON CONFLICT (name) DO UPDATE SET 
  content = EXCLUDED.content,
  description = EXCLUDED.description,
  updated_at = now();