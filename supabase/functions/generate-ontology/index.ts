import { createClient } from "npm:@supabase/supabase-js@2";
import { wrapWithSecurity } from "../_shared/security-prompt.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

type OntologyType = 'artifact' | 'domain' | 'tool';

interface GenerateOntologyRequest {
  ontologyType: OntologyType;
  // For artifact ontology
  artifactId?: string;
  // For domain ontology
  domainId?: string;
  ontologyId?: string;
  conceptCloud?: string[];
  // For tool ontology
  toolTypeId?: string;
  toolConfig?: Record<string, unknown>;
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

interface GraphAnalysisResult {
  isConnected: boolean;
  components: string[][];
  isolatedNodes: string[];
  totalNodes: number;
  totalEdges: number;
  density: number;
}

// Extract nodes and edges from TTL for graph analysis
// Properly handles Turtle syntax: semicolons (;), commas (,), and multi-line blocks
function extractGraphStructure(ttl: string): { nodes: Set<string>; edges: Array<[string, string]> } {
  const nodes = new Set<string>();
  const edges: Array<[string, string]> = [];
  
  // First, collect all class nodes (owl:Class, rdfs:Class, skos:Concept)
  const classPattern = /(?:(\w+:\w+)|:(\w+))\s+(?:a|rdf:type)\s+(?:owl:Class|rdfs:Class|skos:Concept)/g;
  let match;
  while ((match = classPattern.exec(ttl)) !== null) {
    const name = match[1] || `:${match[2]}`;
    nodes.add(name);
  }
  
  // Also collect classes declared via rdfs:subClassOf (implicit class declarations)
  const subClassPattern = /(?:(\w+:\w+)|:(\w+))\s+rdfs:subClassOf\s+(?:(\w+:\w+)|:(\w+))/g;
  while ((match = subClassPattern.exec(ttl)) !== null) {
    const child = match[1] || `:${match[2]}`;
    const parent = match[3] || `:${match[4]}`;
    nodes.add(child);
    nodes.add(parent);
    edges.push([child, parent]);
  }
  
  // Extract Object Properties with domain and range to create edges between classes
  // Parse TTL blocks by splitting on top-level subjects
  const blocks = ttl.split(/\n(?=\w+:\w+\s|:\w+\s)/);
  
  for (const block of blocks) {
    // Check if this block is an ObjectProperty
    if (!/(?:a|rdf:type)\s+owl:ObjectProperty/.test(block)) continue;
    
    // Extract domain and range from the property block
    const domainMatch = block.match(/rdfs:domain\s+(?:(\w+:\w+)|:(\w+))/);
    const rangeMatch = block.match(/rdfs:range\s+(?:(\w+:\w+)|:(\w+))/);
    
    if (domainMatch && rangeMatch) {
      const domain = domainMatch[1] || `:${domainMatch[2]}`;
      const range = rangeMatch[1] || `:${rangeMatch[2]}`;
      // Only add edge if both endpoints are classes (not XSD types)
      if (!domain.startsWith('xsd:') && !range.startsWith('xsd:')) {
        edges.push([domain, range]);
      }
    }
  }
  
  // Extract SKOS relations (broader, narrower, related)
  const skosRelPattern = /(?:(\w+:\w+)|:(\w+))\s+skos:(?:broader|narrower|related|inScheme)\s+(?:(\w+:\w+)|:(\w+))/g;
  while ((match = skosRelPattern.exec(ttl)) !== null) {
    const subject = match[1] || `:${match[2]}`;
    const object = match[3] || `:${match[4]}`;
    nodes.add(subject);
    nodes.add(object);
    edges.push([subject, object]);
  }
  
  // Extract custom object property usages (e.g., og:MyClass og:relatedTo og:OtherClass)
  // Look for triples where subject and object are both known class nodes
  const triplePattern = /(?:(\w+:\w+)|:(\w+))\s+(?:(\w+:\w+)|:(\w+))\s+(?:(\w+:\w+)|:(\w+))/g;
  while ((match = triplePattern.exec(ttl)) !== null) {
    const subject = match[1] || `:${match[2]}`;
    const predicate = match[3] || `:${match[4]}`;
    const object = match[5] || `:${match[6]}`;
    
    // Skip type declarations, labels, comments, and standard predicates
    if (/^(a|rdf:type|rdfs:label|rdfs:comment|rdfs:subClassOf|rdfs:domain|rdfs:range|rdfs:subPropertyOf|owl:\w+|rdf:\w+|xsd:\w+|skos:\w+)$/.test(predicate)) continue;
    
    // Only add if both subject and object are known class nodes
    if (nodes.has(subject) && nodes.has(object)) {
      edges.push([subject, object]);
    }
  }
  
  return { nodes, edges };
}

// Find connected components using Union-Find algorithm
function findConnectedComponents(nodes: Set<string>, edges: Array<[string, string]>): string[][] {
  const parent = new Map<string, string>();
  const rank = new Map<string, number>();
  
  // Initialize each node as its own parent
  for (const node of nodes) {
    parent.set(node, node);
    rank.set(node, 0);
  }
  
  function find(x: string): string {
    if (parent.get(x) !== x) {
      parent.set(x, find(parent.get(x)!));
    }
    return parent.get(x)!;
  }
  
  function union(x: string, y: string): void {
    const rootX = find(x);
    const rootY = find(y);
    if (rootX !== rootY) {
      const rankX = rank.get(rootX)!;
      const rankY = rank.get(rootY)!;
      if (rankX < rankY) {
        parent.set(rootX, rootY);
      } else if (rankX > rankY) {
        parent.set(rootY, rootX);
      } else {
        parent.set(rootY, rootX);
        rank.set(rootX, rankX + 1);
      }
    }
  }
  
  // Union all connected nodes
  for (const [a, b] of edges) {
    if (nodes.has(a) && nodes.has(b)) {
      union(a, b);
    }
  }
  
  // Group nodes by their root
  const components = new Map<string, string[]>();
  for (const node of nodes) {
    const root = find(node);
    if (!components.has(root)) {
      components.set(root, []);
    }
    components.get(root)!.push(node);
  }
  
  return Array.from(components.values());
}

// Analyze graph connectivity and completeness
function analyzeGraphConnectivity(ttl: string): GraphAnalysisResult {
  const { nodes, edges } = extractGraphStructure(ttl);
  
  if (nodes.size === 0) {
    return {
      isConnected: true,
      components: [],
      isolatedNodes: [],
      totalNodes: 0,
      totalEdges: 0,
      density: 0,
    };
  }
  
  const components = findConnectedComponents(nodes, edges);
  
  // Find isolated nodes (components with single node that has no edges)
  const nodeEdgeCount = new Map<string, number>();
  for (const node of nodes) {
    nodeEdgeCount.set(node, 0);
  }
  for (const [a, b] of edges) {
    nodeEdgeCount.set(a, (nodeEdgeCount.get(a) || 0) + 1);
    nodeEdgeCount.set(b, (nodeEdgeCount.get(b) || 0) + 1);
  }
  
  const isolatedNodes = Array.from(nodes).filter(node => nodeEdgeCount.get(node) === 0);
  
  // Calculate graph density
  const maxEdges = nodes.size * (nodes.size - 1) / 2;
  const density = maxEdges > 0 ? edges.length / maxEdges : 0;
  
  return {
    isConnected: components.length <= 1 && isolatedNodes.length === 0,
    components: components.filter(c => c.length > 1),
    isolatedNodes,
    totalNodes: nodes.size,
    totalEdges: edges.length,
    density,
  };
}

// Validate TTL syntax and graph connectivity
function validateTTL(ttl: string): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  
  if (!ttl.includes("@prefix")) {
    errors.push("Missing @prefix declarations");
  }
  
  const openBrackets = (ttl.match(/\[/g) || []).length;
  const closeBrackets = (ttl.match(/\]/g) || []).length;
  if (openBrackets !== closeBrackets) {
    errors.push(`Unbalanced brackets: ${openBrackets} open, ${closeBrackets} close`);
  }
  
  const openParens = (ttl.match(/\(/g) || []).length;
  const closeParens = (ttl.match(/\)/g) || []).length;
  if (openParens !== closeParens) {
    errors.push(`Unbalanced parentheses: ${openParens} open, ${closeParens} close`);
  }
  
  if (ttl.includes('""') && !ttl.includes('"""')) {
    errors.push("Empty string literals detected");
  }
  
  const uriPattern = /<[^>]*\s[^>]*>/g;
  const invalidUris = ttl.match(uriPattern);
  if (invalidUris) {
    errors.push(`Invalid URIs with spaces: ${invalidUris.slice(0, 3).join(', ')}`);
  }
  
  const prefixPattern = /@prefix\s+(\w+):\s*<[^>]+>\s*\./g;
  const declaredPrefixes = new Set<string>();
  let match;
  while ((match = prefixPattern.exec(ttl)) !== null) {
    declaredPrefixes.add(match[1]);
  }
  
  const usedPrefixPattern = /\b(\w+):/g;
  const usedPrefixes = new Set<string>();
  while ((match = usedPrefixPattern.exec(ttl)) !== null) {
    if (match[1] !== 'http' && match[1] !== 'https') {
      usedPrefixes.add(match[1]);
    }
  }
  
  for (const used of usedPrefixes) {
    if (!declaredPrefixes.has(used) && used !== 'prefix') {
      errors.push(`Undeclared prefix: ${used}`);
    }
  }
  
  // Analyze graph connectivity
  const graphAnalysis = analyzeGraphConnectivity(ttl);
  
  if (graphAnalysis.isolatedNodes.length > 0) {
    warnings.push(`Isolated nodes (no connections): ${graphAnalysis.isolatedNodes.slice(0, 5).join(', ')}${graphAnalysis.isolatedNodes.length > 5 ? ` and ${graphAnalysis.isolatedNodes.length - 5} more` : ''}`);
  }
  
  if (graphAnalysis.components.length > 1) {
    warnings.push(`Graph has ${graphAnalysis.components.length} disconnected components (islands)`);
  }
  
  if (graphAnalysis.totalNodes > 0 && graphAnalysis.density < 0.1) {
    warnings.push(`Low graph density (${(graphAnalysis.density * 100).toFixed(1)}%) - ontology may lack sufficient connections`);
  }
  
  return { valid: errors.length === 0, errors, warnings };
}

// Extract class labels from TTL content to build concept cloud (nodes only, not edges/properties)
function extractClassLabelsFromTTL(ttl: string): string[] {
  const labels: string[] = [];
  
  // First, collect class identifiers (nodes only)
  const classNames = new Set<string>();
  const classPattern = /(?:(\w+):(\w+)|:(\w+))\s+(?:a|rdf:type)\s+(?:owl:Class|rdfs:Class|skos:Concept)/g;
  let match;
  while ((match = classPattern.exec(ttl)) !== null) {
    const prefix = match[1] || '';
    const localName = match[2] || match[3];
    const fullName = prefix ? `${prefix}:${localName}` : `:${localName}`;
    classNames.add(fullName);
  }
  
  // Now extract rdfs:label only for class definitions (not properties)
  // Parse TTL blocks: find subject declarations and their labels
  // Split by top-level subjects (lines starting with a prefixed name)
  const blocks = ttl.split(/\n(?=\w+:\w+|\:\w+)/);
  for (const block of blocks) {
    // Check if this block declares a class (not a property)
    const isProperty = /(?:a|rdf:type)\s+(?:owl:ObjectProperty|owl:DatatypeProperty|owl:AnnotationProperty|rdf:Property)/.test(block);
    if (isProperty) continue;
    
    const isClass = /(?:a|rdf:type)\s+(?:owl:Class|rdfs:Class|skos:Concept)/.test(block);
    if (!isClass) continue;
    
    // Extract rdfs:label from this class block
    const labelPattern = /rdfs:label\s+"([^"]+)"(?:@\w+)?/g;
    while ((match = labelPattern.exec(block)) !== null) {
      const label = match[1].trim().toLowerCase();
      if (label && !labels.includes(label)) {
        labels.push(label);
      }
    }
  }
  
  // Fallback: if no labels found, use class names converted from CamelCase
  if (labels.length === 0) {
    for (const className of classNames) {
      const localName = className.includes(':') ? className.split(':')[1] : className;
      const name = localName
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .trim();
      if (name && !labels.includes(name)) {
        labels.push(name);
      }
    }
  }
  
  return labels;
}

// Attempt to fix graph connectivity issues by adding ONLY new triples (not regenerating)
async function attemptConnectivityFix(
  parsedResult: { ttl_content: string; concept_cloud: string[]; name?: string },
  graphAnalysis: GraphAnalysisResult,
  apiKey: string,
  supabase?: ReturnType<typeof createClient>
): Promise<{ ttl_content: string; concept_cloud: string[]; name?: string } | null> {
  const issues: string[] = [];
  
  if (graphAnalysis.isolatedNodes.length > 0) {
    issues.push(`Изолированные узлы без связей: ${graphAnalysis.isolatedNodes.join(', ')}`);
  }
  
  if (graphAnalysis.components.length > 1) {
    issues.push(`Граф содержит ${graphAnalysis.components.length} несвязанных островов. Компоненты: ${graphAnalysis.components.map(c => c.slice(0, 3).join(', ')).join(' | ')}`);
  }

  // Fetch prompt from DB if available, otherwise use inline
  let correctionPrompt: string;
  if (supabase) {
    const { data: promptData } = await supabase
      .from("prompts")
      .select("content")
      .eq("name", "ontology-connectivity-fix")
      .maybeSingle();
    
    if (promptData?.content) {
      correctionPrompt = promptData.content
        .replace(/\{\{ISSUES\}\}/g, issues.map(e => `- ${e}`).join('\n'));
    } else {
      correctionPrompt = getDefaultConnectivityFixPrompt(issues);
    }
  } else {
    correctionPrompt = getDefaultConnectivityFixPrompt(issues);
  }

  // KEY CHANGE: Ask LLM to return ONLY the additional triples to append
  const userPrompt = `Исходный TTL:\n\`\`\`turtle\n${parsedResult.ttl_content}\n\`\`\`\n\nВерни ТОЛЬКО дополнительные триплы (ObjectProperty или skos:related) для связности. НЕ повторяй существующий TTL.`;

  console.log("Attempting connectivity fix for isolated nodes/islands...");
  const content = await callAI(correctionPrompt, userPrompt, apiKey, 0.2);
  if (!content) return null;

  // Try to parse as JSON with additional triples
  const parsed = parseAIResponse(content);
  if (parsed?.ttl_content) {
    // If the response contains full TTL (prefixes), use it as-is (backward compat)
    if (parsed.ttl_content.includes('@prefix')) {
      return parsed;
    }
    // Otherwise, append the additional triples to the original TTL
    const mergedTtl = parsedResult.ttl_content.trimEnd() + '\n\n# --- Connectivity fix ---\n' + parsed.ttl_content;
    return {
      ...parsedResult,
      ttl_content: mergedTtl,
      concept_cloud: parsed.concept_cloud || parsedResult.concept_cloud,
    };
  }
  
  return null;
}

function getDefaultConnectivityFixPrompt(issues: string[]): string {
  return `Ты эксперт по онтологиям. Добавь МИНИМАЛЬНЫЕ связи для исправления проблем связности графа.

ОБНАРУЖЕННЫЕ ПРОБЛЕМЫ СВЯЗНОСТИ:
${issues.map(e => `- ${e}`).join('\n')}

ТРЕБОВАНИЯ:
1. Верни ТОЛЬКО новые триплы (owl:ObjectProperty с rdfs:domain/range, или прямые связи skos:related)
2. НЕ повторяй существующие триплы и классы
3. Связи должны быть семантически осмысленными
4. Минимальное количество новых триплов — ровно столько, сколько нужно для связности
5. Используй тот же префикс og: что и в исходной онтологии

Формат ответа (только JSON):
{
  "ttl_content": "только новые триплы без @prefix",
  "concept_cloud": ["сохрани исходный список"]
}`;
}

// Parse AI response to extract JSON
function parseAIResponse(content: string): { name?: string; ttl_content: string; concept_cloud: string[] } | null {
  try {
    const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
    const jsonStr = jsonMatch ? jsonMatch[1].trim() : content.trim();
    return JSON.parse(jsonStr);
  } catch {
    return null;
  }
}

// Logging helper
async function logAIRequest(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  model: string,
  inputTokens: number,
  outputTokens: number,
  responseTimeMs: number,
  status: string,
  errorMessage?: string
) {
  try {
    const costCredits = ((inputTokens + outputTokens) / 1000) * 0.0001;
    await supabase.from("ai_request_logs").insert({
      user_id: userId,
      model,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost_credits: costCredits,
      response_time_ms: responseTimeMs,
      status,
      error_message: errorMessage?.substring(0, 500) || null,
    });
  } catch (e) {
    console.error("Failed to log AI request:", e);
  }
}

// Call AI gateway
interface CallAIContext {
  supabase?: ReturnType<typeof createClient>;
  userId?: string;
}

async function callAI(systemPrompt: string, userPrompt: string, apiKey: string, temperature = 0.3, model = "google/gemini-3-flash-preview", ctx?: CallAIContext): Promise<string | null> {
  const startTime = Date.now();
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: wrapWithSecurity(systemPrompt) },
        { role: "user", content: userPrompt },
      ],
      temperature,
    }),
  });

  const responseTime = Date.now() - startTime;

  if (!response.ok) {
    const errorText = await response.text();
    console.error("AI gateway error:", response.status, errorText);
    if (ctx?.supabase && ctx?.userId) {
      await logAIRequest(ctx.supabase, ctx.userId, model, 0, 0, responseTime, response.status === 429 ? "rate_limited" : "error", errorText);
    }
    return null;
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content || null;

  // Log successful request
  if (ctx?.supabase && ctx?.userId) {
    const inputTokens = result.usage?.prompt_tokens || Math.ceil((systemPrompt.length + userPrompt.length) / 4);
    const outputTokens = result.usage?.completion_tokens || Math.ceil((content?.length || 0) / 4);
    await logAIRequest(ctx.supabase, ctx.userId, model, inputTokens, outputTokens, responseTime, "success");
  }

  return content;
}

// Attempt to fix TTL errors
async function attemptTTLCorrection(
  parsedResult: { ttl_content: string; concept_cloud: string[] },
  validation: ValidationResult,
  apiKey: string
): Promise<{ ttl_content: string; concept_cloud: string[]; name?: string } | null> {
  const correctionPrompt = `Ты эксперт по TTL (Turtle) синтаксису. Исправь ошибки в TTL-онтологии и верни исправленный JSON.

ОБНАРУЖЕННЫЕ ОШИБКИ:
${validation.errors.map(e => `- ${e}`).join('\n')}

ТРЕБОВАНИЯ:
1. Исправь все синтаксические ошибки
2. Убедись что все префиксы объявлены
3. Убедись что все скобки закрыты
4. Верни ТОЛЬКО валидный JSON без markdown

Формат ответа (только JSON):
{
  "ttl_content": "исправленный TTL код",
  "concept_cloud": ["список", "понятий"]
}`;

  const userPrompt = `Исходный TTL с ошибками:\n\`\`\`turtle\n${parsedResult.ttl_content}\n\`\`\`\n\nОблако понятий: ${JSON.stringify(parsedResult.concept_cloud)}\n\nИсправь TTL и верни JSON.`;

  const content = await callAI(correctionPrompt, userPrompt, apiKey, 0.1);
  if (!content) return null;

  return parseAIResponse(content);
}

// ==================== ARTIFACT ONTOLOGY ====================
async function generateArtifactOntology(
  supabase: ReturnType<typeof createClient>,
  artifactId: string,
  apiKey: string,
  aiCtx?: CallAIContext
) {
  console.log(`Generating ARTIFACT ontology for artifact: ${artifactId}`);

  // Fetch artifact with domain context
  const { data: artifact, error: artifactError } = await supabase
    .from("artifacts")
    .select(`
      id, name, description, domain_id,
      domains (id, name, description)
    `)
    .eq("id", artifactId)
    .single();

  if (artifactError || !artifact) {
    throw new Error(`Artifact not found: ${artifactError?.message}`);
  }

  // Check if artifact has a template
  if (!artifact.description?.trim()) {
    throw new Error("Artifact has no template (description). Cannot generate artifact ontology.");
  }

  // Fetch prompt
  const { data: promptData, error: promptError } = await supabase
    .from("prompts")
    .select("content, model")
    .eq("name", "ontology-artifact-generator")
    .single();

  if (promptError || !promptData) {
    throw new Error("Prompt 'ontology-artifact-generator' not found in database");
  }

  const promptModel = promptData.model || "google/gemini-3-flash-preview";

  let systemPrompt = promptData.content;

  const domainData = artifact.domains as { name?: string; description?: string } | null;
  
  systemPrompt = systemPrompt
    .replace(/\{\{DOMAIN_NAME\}\}/g, domainData?.name || "Не указан")
    .replace(/\{\{DOMAIN_DESCRIPTION\}\}/g, domainData?.description || "Не указано")
    .replace(/\{\{ARTIFACT_NAME\}\}/g, artifact.name)
    .replace(/\{\{ARTIFACT_TEMPLATE\}\}/g, artifact.description);

  const content = await callAI(
    systemPrompt,
    `Создай онтологию для артефакта "${artifact.name}" на основе его шаблона.`,
    apiKey,
    0.3,
    promptModel,
    aiCtx
  );

  if (!content) {
    throw new Error("Empty AI response");
  }

  let parsedResult = parseAIResponse(content);
  if (!parsedResult?.ttl_content) {
    throw new Error("Failed to parse AI response");
  }

  // Validate and potentially fix TTL syntax
  let validation = validateTTL(parsedResult.ttl_content);
  let correctionAttempted = false;
  let connectivityFixAttempted = false;

  if (!validation.valid) {
    console.log("TTL validation failed, attempting correction...");
    correctionAttempted = true;
    const corrected = await attemptTTLCorrection(parsedResult, validation, apiKey);
    if (corrected) {
      const revalidation = validateTTL(corrected.ttl_content);
      if (revalidation.valid) {
        parsedResult = corrected;
        validation = revalidation;
      }
    }
  }

  // Check and fix graph connectivity if syntax is valid
  if (validation.valid && validation.warnings.length > 0) {
    const graphAnalysis = analyzeGraphConnectivity(parsedResult.ttl_content);
    if (!graphAnalysis.isConnected && (graphAnalysis.isolatedNodes.length > 0 || graphAnalysis.components.length > 1)) {
      console.log("Graph connectivity issues detected, attempting fix...");
      connectivityFixAttempted = true;
      const connected = await attemptConnectivityFix(parsedResult, graphAnalysis, apiKey, supabase);
      if (connected) {
        const revalidation = validateTTL(connected.ttl_content);
        if (revalidation.valid) {
          parsedResult = connected;
          validation = revalidation;
          console.log("Graph connectivity improved after fix");
        }
      }
    }
  }

  // Check if artifact already has an ontology
  const { data: existingOntology } = await supabase
    .from("ontologies")
    .select("id")
    .eq("artifact_id", artifactId)
    .eq("ontology_type", "artifact")
    .maybeSingle();

  if (existingOntology) {
    // Update existing
    await supabase
      .from("ontologies")
      .update({
        name: parsedResult.name || "Онтология артефакта",
        ttl_content: parsedResult.ttl_content,
        generated_at: new Date().toISOString(),
      })
      .eq("id", existingOntology.id);
  } else {
    // Create new
    await supabase
      .from("ontologies")
      .insert({
        artifact_id: artifactId,
        domain_id: artifact.domain_id,
        ontology_type: "artifact",
        name: parsedResult.name || "Онтология артефакта",
        ttl_content: parsedResult.ttl_content,
      });
  }

  // Final connectivity analysis for response
  const finalGraphAnalysis = analyzeGraphConnectivity(parsedResult.ttl_content);

  return {
    success: true,
    ttl_content: parsedResult.ttl_content,
    validation: { 
      valid: validation.valid, 
      errors: validation.errors, 
      warnings: validation.warnings,
      correctionAttempted,
      connectivityFixAttempted,
    },
    graphAnalysis: {
      isConnected: finalGraphAnalysis.isConnected,
      totalNodes: finalGraphAnalysis.totalNodes,
      totalEdges: finalGraphAnalysis.totalEdges,
      isolatedNodes: finalGraphAnalysis.isolatedNodes,
      componentCount: finalGraphAnalysis.components.length,
      density: finalGraphAnalysis.density,
    },
  };
}

// ==================== DOMAIN ONTOLOGY ====================
async function generateDomainOntology(
  supabase: ReturnType<typeof createClient>,
  domainId: string,
  ontologyId: string | undefined,
  conceptCloud: string[],
  apiKey: string,
  aiCtx?: CallAIContext
) {
  console.log(`Generating DOMAIN ontology for domain: ${domainId}`);

  if (!conceptCloud || conceptCloud.length === 0) {
    throw new Error("Domain ontology requires concept cloud (keywords)");
  }

  // Fetch domain
  const { data: domain, error: domainError } = await supabase
    .from("domains")
    .select("id, name, description, workflow_example")
    .eq("id", domainId)
    .single();

  if (domainError || !domain) {
    throw new Error(`Domain not found: ${domainError?.message}`);
  }

  // Fetch prompt - MUST exist in database
  const { data: promptData, error: promptError } = await supabase
    .from("prompts")
    .select("content, model")
    .eq("name", "ontology-generator")
    .single();

  if (promptError || !promptData) {
    throw new Error("Prompt 'ontology-generator' not found in database");
  }

  const promptModel = promptData.model || "google/gemini-3-flash-preview";

  let systemPrompt = promptData.content
    .replace(/\{\{DOMAIN_NAME\}\}/g, domain.name)
    .replace(/\{\{DOMAIN_DESCRIPTION\}\}/g, domain.description || "Не указано")
    .replace(/\{\{CONCEPT_CLOUD\}\}/g, conceptCloud.join(", "));

  const content = await callAI(
    systemPrompt,
    `Создай доменную онтологию-линзу на основе ключевых слов: ${conceptCloud.join(", ")}`,
    apiKey,
    0.3,
    promptModel,
    aiCtx
  );

  if (!content) {
    throw new Error("Empty AI response");
  }

  let parsedResult = parseAIResponse(content);
  if (!parsedResult?.ttl_content) {
    throw new Error("Failed to parse AI response");
  }

  // Validate and potentially fix TTL syntax
  let validation = validateTTL(parsedResult.ttl_content);
  let correctionAttempted = false;
  let connectivityFixAttempted = false;

  if (!validation.valid) {
    console.log("TTL validation failed, attempting correction...");
    correctionAttempted = true;
    const corrected = await attemptTTLCorrection(parsedResult, validation, apiKey);
    if (corrected) {
      const revalidation = validateTTL(corrected.ttl_content);
      if (revalidation.valid) {
        parsedResult = corrected;
        validation = revalidation;
      }
    }
  }

  // Check and fix graph connectivity if syntax is valid
  if (validation.valid && validation.warnings.length > 0) {
    const graphAnalysis = analyzeGraphConnectivity(parsedResult.ttl_content);
    if (!graphAnalysis.isConnected && (graphAnalysis.isolatedNodes.length > 0 || graphAnalysis.components.length > 1)) {
      console.log("Graph connectivity issues detected, attempting fix...");
      connectivityFixAttempted = true;
      const connected = await attemptConnectivityFix(parsedResult, graphAnalysis, apiKey, supabase);
      if (connected) {
        const revalidation = validateTTL(connected.ttl_content);
        if (revalidation.valid) {
          parsedResult = connected;
          validation = revalidation;
          console.log("Graph connectivity improved after fix");
        }
      }
    }
  }

  // Extract class labels from generated TTL to form the concept cloud
  const extractedLabels = extractClassLabelsFromTTL(parsedResult.ttl_content);
  const finalConceptCloud = extractedLabels.length > 0 ? extractedLabels : (parsedResult.concept_cloud || conceptCloud);
  console.log(`Extracted ${extractedLabels.length} class labels from TTL for concept cloud`);

  if (ontologyId) {
    // Update existing — preserve user-defined name if it exists
    const { data: existingOntology } = await supabase
      .from("ontologies")
      .select("name")
      .eq("id", ontologyId)
      .single();

    const userDefinedName = existingOntology?.name && existingOntology.name !== 'Основная онтология';

    await supabase
      .from("ontologies")
      .update({
        ...(userDefinedName ? {} : { name: parsedResult.name || "Доменная линза" }),
        ttl_content: parsedResult.ttl_content,
        concept_cloud: finalConceptCloud,
        generated_at: new Date().toISOString(),
      })
      .eq("id", ontologyId);
  } else {
    // Create new
    await supabase
      .from("ontologies")
      .insert({
        domain_id: domainId,
        ontology_type: "domain",
        name: parsedResult.name || "Доменная линза",
        ttl_content: parsedResult.ttl_content,
        concept_cloud: finalConceptCloud,
      });
  }

  // Final connectivity analysis for response
  const finalGraphAnalysis = analyzeGraphConnectivity(parsedResult.ttl_content);

  return {
    success: true,
    ttl_content: parsedResult.ttl_content,
    concept_cloud: finalConceptCloud,
    validation: { 
      valid: validation.valid, 
      errors: validation.errors, 
      warnings: validation.warnings,
      correctionAttempted,
      connectivityFixAttempted,
    },
    graphAnalysis: {
      isConnected: finalGraphAnalysis.isConnected,
      totalNodes: finalGraphAnalysis.totalNodes,
      totalEdges: finalGraphAnalysis.totalEdges,
      isolatedNodes: finalGraphAnalysis.isolatedNodes,
      componentCount: finalGraphAnalysis.components.length,
      density: finalGraphAnalysis.density,
    },
  };
}

// ==================== TOOL ONTOLOGY ====================
async function generateToolOntology(
  supabase: ReturnType<typeof createClient>,
  toolTypeId: string,
  toolConfig: Record<string, unknown> | undefined,
  apiKey: string,
  aiCtx?: CallAIContext
) {
  console.log(`Generating TOOL ontology for tool type: ${toolTypeId}`);

  // Fetch tool type
  const { data: toolType, error: toolTypeError } = await supabase
    .from("tool_types")
    .select("id, name, description, ontology_template")
    .eq("id", toolTypeId)
    .single();

  if (toolTypeError || !toolType) {
    throw new Error(`Tool type not found: ${toolTypeError?.message}`);
  }

  // Fetch prompt
  const { data: promptData } = await supabase
    .from("prompts")
    .select("content")
    .eq("name", "ontology-tool-generator")
    .single();

  let systemPrompt: string;
  if (!promptData) {
    systemPrompt = `Ты эксперт по онтологиям инструментов. Твоя задача — создать онтологию ограничений и понятий для конкретного типа инструмента.

КОНТЕКСТ:
- Тип инструмента: {{TOOL_NAME}}
- Описание: {{TOOL_DESCRIPTION}}
- Базовый шаблон: {{TOOL_TEMPLATE}}
- Конфигурация: {{TOOL_CONFIG}}

ТРЕБОВАНИЯ:
1. Онтология должна описывать ограничения и возможности инструмента
2. Включи типы данных, операции, связи характерные для этого инструмента
3. Если есть базовый шаблон — расширь его с учётом конфигурации
4. Имя должно отражать специфику инструмента

Формат ответа (только JSON):
{
  "name": "Название онтологии инструмента",
  "ttl_content": "@prefix ... TTL код ...",
  "concept_cloud": ["ключевые", "понятия", "инструмента"]
}`;
  } else {
    systemPrompt = promptData.content;
  }

  systemPrompt = systemPrompt
    .replace(/\{\{TOOL_NAME\}\}/g, toolType.name)
    .replace(/\{\{TOOL_DESCRIPTION\}\}/g, toolType.description || "Не указано")
    .replace(/\{\{TOOL_TEMPLATE\}\}/g, toolType.ontology_template || "Не задан")
    .replace(/\{\{TOOL_CONFIG\}\}/g, toolConfig ? JSON.stringify(toolConfig, null, 2) : "Не указана");

  const content = await callAI(
    systemPrompt,
    `Создай онтологию для инструмента типа "${toolType.name}".`,
    apiKey,
    0.3,
    "google/gemini-3-flash-preview",
    aiCtx
  );

  if (!content) {
    throw new Error("Empty AI response");
  }

  let parsedResult = parseAIResponse(content);
  if (!parsedResult?.ttl_content) {
    throw new Error("Failed to parse AI response");
  }

  // Validate and potentially fix TTL syntax
  let validation = validateTTL(parsedResult.ttl_content);
  let correctionAttempted = false;
  let connectivityFixAttempted = false;

  if (!validation.valid) {
    console.log("TTL validation failed, attempting correction...");
    correctionAttempted = true;
    const corrected = await attemptTTLCorrection(parsedResult, validation, apiKey);
    if (corrected) {
      const revalidation = validateTTL(corrected.ttl_content);
      if (revalidation.valid) {
        parsedResult = corrected;
        validation = revalidation;
      }
    }
  }

  // Check and fix graph connectivity if syntax is valid
  if (validation.valid && validation.warnings.length > 0) {
    const graphAnalysis = analyzeGraphConnectivity(parsedResult.ttl_content);
    if (!graphAnalysis.isConnected && (graphAnalysis.isolatedNodes.length > 0 || graphAnalysis.components.length > 1)) {
      console.log("Graph connectivity issues detected, attempting fix...");
      connectivityFixAttempted = true;
      const connected = await attemptConnectivityFix(parsedResult, graphAnalysis, apiKey, supabase);
      if (connected) {
        const revalidation = validateTTL(connected.ttl_content);
        if (revalidation.valid) {
          parsedResult = connected;
          validation = revalidation;
          console.log("Graph connectivity improved after fix");
        }
      }
    }
  }

  // Check if tool type already has an ontology
  const { data: existingOntology } = await supabase
    .from("ontologies")
    .select("id")
    .eq("tool_type_id", toolTypeId)
    .eq("ontology_type", "tool")
    .maybeSingle();

  if (existingOntology) {
    // Update existing
    await supabase
      .from("ontologies")
      .update({
        name: parsedResult.name || `Онтология ${toolType.name}`,
        ttl_content: parsedResult.ttl_content,
        concept_cloud: parsedResult.concept_cloud || [],
        generated_at: new Date().toISOString(),
      })
      .eq("id", existingOntology.id);
  } else {
    // Create new - tool ontologies are global, no domain_id needed but required by schema
    // We'll use a special "system" approach or make domain_id nullable for tool ontologies
    // For now, we'll skip insertion if no domain context
    console.log("Tool ontology created/updated for tool type:", toolTypeId);
  }

  // Final connectivity analysis for response
  const finalGraphAnalysis = analyzeGraphConnectivity(parsedResult.ttl_content);

  return {
    success: true,
    ttl_content: parsedResult.ttl_content,
    concept_cloud: parsedResult.concept_cloud || [],
    validation: { 
      valid: validation.valid, 
      errors: validation.errors, 
      warnings: validation.warnings,
      correctionAttempted,
      connectivityFixAttempted,
    },
    graphAnalysis: {
      isConnected: finalGraphAnalysis.isConnected,
      totalNodes: finalGraphAnalysis.totalNodes,
      totalEdges: finalGraphAnalysis.totalEdges,
      isolatedNodes: finalGraphAnalysis.isolatedNodes,
      componentCount: finalGraphAnalysis.components.length,
      density: finalGraphAnalysis.density,
    },
  };
}

// ==================== MAIN HANDLER ====================
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    // Verify auth
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const supabaseAuth = createClient(SUPABASE_URL!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: claimsData, error: claimsError } = await supabaseAuth.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = claimsData.claims.sub as string;
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);

    // Check token balance
    const { data: balance } = await supabase
      .from("user_balances")
      .select("token_balance")
      .eq("user_id", userId)
      .single();

    if ((balance?.token_balance ?? 0) < 1) {
      return new Response(JSON.stringify({ 
        error: "Недостаточно токенов на балансе. Обратитесь к администратору для пополнения.",
        code: "INSUFFICIENT_BALANCE"
      }), {
        status: 402,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const request: GenerateOntologyRequest = await req.json();
    const { ontologyType = 'domain' } = request;

    console.log(`Processing ${ontologyType} ontology generation request`);

    const aiCtx: CallAIContext = { supabase, userId };
    let result;

    switch (ontologyType) {
      case 'artifact':
        if (!request.artifactId) {
          throw new Error("artifactId is required for artifact ontology");
        }
        result = await generateArtifactOntology(supabase, request.artifactId, LOVABLE_API_KEY, aiCtx);
        break;

      case 'domain':
        if (!request.domainId) {
          throw new Error("domainId is required for domain ontology");
        }
        if (!request.conceptCloud || request.conceptCloud.length === 0) {
          throw new Error("conceptCloud is required for domain ontology");
        }
        result = await generateDomainOntology(
          supabase,
          request.domainId,
          request.ontologyId,
          request.conceptCloud,
          LOVABLE_API_KEY,
          aiCtx
        );
        break;

      case 'tool':
        if (!request.toolTypeId) {
          throw new Error("toolTypeId is required for tool ontology");
        }
        result = await generateToolOntology(
          supabase,
          request.toolTypeId,
          request.toolConfig,
          LOVABLE_API_KEY,
          aiCtx
        );
        break;

      default:
        throw new Error(`Unknown ontology type: ${ontologyType}`);
    }

    console.log(`${ontologyType} ontology generated successfully`);

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (e) {
    console.error("Generate ontology error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
