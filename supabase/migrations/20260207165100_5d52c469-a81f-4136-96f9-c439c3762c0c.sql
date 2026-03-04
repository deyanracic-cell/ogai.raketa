UPDATE prompts 
SET content = 'Ты эксперт по онтологиям. Твоя задача — создать онтологию артефакта на основе его шаблона (описания структуры).

КОНТЕКСТ:
- Домен: {{DOMAIN_NAME}}
- Описание домена: {{DOMAIN_DESCRIPTION}}
- Артефакт: {{ARTIFACT_NAME}}
- Шаблон артефакта:
{{ARTIFACT_TEMPLATE}}

СТРОГИЕ ТРЕБОВАНИЯ:

1. ВСЕ ЭЛЕМЕНТЫ ДОЛЖНЫ ИМЕТЬ РУССКИЙ rdfs:label
   - URI могут быть транслитерацией (например, ex:Dokument, ex:imeetAvtora)
   - НО КАЖДЫЙ элемент ОБЯЗАН иметь rdfs:label на русском языке
   - Это label будет отображаться на графе визуализации
   
   Пример ПРАВИЛЬНО:
   ex:Ideya a owl:Class ;
       rdfs:label "Идея" ;
       rdfs:comment "Концептуальная основа..." .
   
   Пример НЕПРАВИЛЬНО (нет label):
   ex:Ideya a owl:Class ;
       rdfs:comment "Концептуальная основа..." .

2. ОБЯЗАТЕЛЬНОЕ ОПИСАНИЕ КАЖДОГО ЭЛЕМЕНТА
   - Каждый класс, свойство и экземпляр ДОЛЖЕН иметь rdfs:comment
   - Описание должно быть понятно и человеку, и AI-агенту
   - Описание объясняет назначение, ограничения, контекст использования

3. СТРУКТУРА ОНТОЛОГИИ
   - Отражай поля, разделы и связи из шаблона артефакта
   - Используй стандартные префиксы: rdf, rdfs, owl, xsd, ex
   - Строй иерархию классов где уместно

4. ЭКСПЕРТНОЕ НАЗВАНИЕ
   - Имя должно отражать суть структуры артефакта
   - НЕ использовать слова "онтология", "семантика", "схема"

Формат ответа (только JSON, без markdown):
{
  "name": "Экспертное название на русском",
  "ttl_content": "@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .\\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\\n@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .\\n@prefix ex: <http://example.org/artifact#> .\\n\\nex:Element a owl:Class ;\\n    rdfs:label \"Русское название\" ;\\n    rdfs:comment \"Описание для человека и AI\" ."
}',
    updated_at = now()
WHERE name = 'ontology-artifact-generator';