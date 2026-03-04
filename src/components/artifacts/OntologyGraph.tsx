import { useMemo, useState, useRef, useCallback } from 'react';
import { ZoomIn, ZoomOut, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from '@/components/ui/tooltip';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';

interface OntologyGraphProps {
  ttlContent: string;
  conceptCloud: string[];
}

interface GraphNode {
  id: string;
  label: string;
  description?: string;
  type: 'class' | 'concept';
  x: number;
  y: number;
}

interface GraphEdge {
  from: string;
  to: string;
  label?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Force-directed layout
// ─────────────────────────────────────────────────────────────────────────────
function applyForceLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  width: number,
  height: number,
  iterations = 150
): void {
  if (nodes.length === 0) return;

  const padding = 60;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  // Initialize positions in a circle
  nodes.forEach((node, i) => {
    const angle = (2 * Math.PI * i) / nodes.length;
    const radius = Math.min(width, height) / 3;
    node.x = width / 2 + radius * Math.cos(angle);
    node.y = height / 2 + radius * Math.sin(angle);
  });

  const repulsion = 18000;
  const attraction = 0.012;
  const centerPull = 0.006;

  for (let iter = 0; iter < iterations; iter++) {
    const forces = new Map<string, { fx: number; fy: number }>();
    nodes.forEach((n) => forces.set(n.id, { fx: 0, fy: 0 }));

    // Repulsion between all nodes
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const n1 = nodes[i];
        const n2 = nodes[j];
        const dx = n2.x - n1.x;
        const dy = n2.y - n1.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;

        if (dist < 400) {
          const force = repulsion / (dist * dist);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          forces.get(n1.id)!.fx -= fx;
          forces.get(n1.id)!.fy -= fy;
          forces.get(n2.id)!.fx += fx;
          forces.get(n2.id)!.fy += fy;
        }
      }
    }

    // Attraction along edges
    edges.forEach((edge) => {
      const fromNode = nodeMap.get(edge.from);
      const toNode = nodeMap.get(edge.to);
      if (!fromNode || !toNode) return;

      const dx = toNode.x - fromNode.x;
      const dy = toNode.y - fromNode.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetDist = 180;
      const force = (dist - targetDist) * attraction;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;

      forces.get(fromNode.id)!.fx += fx;
      forces.get(fromNode.id)!.fy += fy;
      forces.get(toNode.id)!.fx -= fx;
      forces.get(toNode.id)!.fy -= fy;
    });

    // Pull towards center
    const centerX = width / 2;
    const centerY = height / 2;
    nodes.forEach((node) => {
      const f = forces.get(node.id)!;
      f.fx += (centerX - node.x) * centerPull;
      f.fy += (centerY - node.y) * centerPull;
    });

    // Apply forces
    const damping = 0.85 * (1 - iter / iterations);
    nodes.forEach((node) => {
      const f = forces.get(node.id)!;
      node.x += f.fx * damping;
      node.y += f.fy * damping;
      node.x = Math.max(padding, Math.min(width - padding, node.x));
      node.y = Math.max(padding, Math.min(height - padding, node.y));
    });

    // Collision resolution — prevent node overlap (min distance = 2 * node radius + gap)
    const minDist = 100;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const n1 = nodes[i];
        const n2 = nodes[j];
        const dx = n2.x - n1.x;
        const dy = n2.y - n1.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
        if (dist < minDist) {
          const overlap = (minDist - dist) / 2;
          const ox = (dx / dist) * overlap;
          const oy = (dy / dist) * overlap;
          n1.x -= ox;
          n1.y -= oy;
          n2.x += ox;
          n2.y += oy;
          n1.x = Math.max(padding, Math.min(width - padding, n1.x));
          n1.y = Math.max(padding, Math.min(height - padding, n1.y));
          n2.x = Math.max(padding, Math.min(width - padding, n2.x));
          n2.y = Math.max(padding, Math.min(height - padding, n2.y));
        }
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TTL Parser
// ─────────────────────────────────────────────────────────────────────────────
function parseTTL(ttl: string): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const nodeMap = new Map<string, GraphNode>();
  const labelMap = new Map<string, string>();
  const descriptionMap = new Map<string, string>();

  const systemTypes = new Set([
    'string', 'integer', 'boolean', 'decimal', 'float', 'double', 'date',
    'dateTime', 'time', 'duration', 'anyURI', 'Class', 'Property',
    'ObjectProperty', 'DatatypeProperty', 'Thing', 'Resource', 'Literal',
    'range', 'domain', 'comment', 'label',
  ]);

  const lines = ttl.split('\n');
  let currentSubject = '';
  let isClass = false;
  let isProperty = false;
  let currentDomain = '';
  let currentRange = '';
  let currentPropertyLabel = '';

  const W = '[\\w\\u0400-\\u04FF\\u00C0-\\u024F]'; // word chars + Cyrillic + Latin Extended

  const extractName = (str: string): string | null => {
    const prefixMatch = str.match(new RegExp(`^(${W}*?):(${W}+)`));
    if (prefixMatch) return prefixMatch[2];
    const uriMatch = str.match(/<[^>]*[#/]([^#/>]+)>/);
    if (uriMatch) return uriMatch[1];
    return str.match(new RegExp(`^(${W}+)$`))?.[1] || null;
  };

  const getId = (str: string): string => extractName(str) || str;

  const extractQuoted = (line: string, pred: string): string | null => {
    const patterns = [
      new RegExp(`${pred}\\s+"([^"]+)"`, 'i'),
      new RegExp(`${pred}\\s+'([^']+)'`, 'i'),
      new RegExp(`${pred}\\s+"""([^"]+)"""`, 'i'),
    ];
    for (const p of patterns) {
      const m = line.match(p);
      if (m?.[1]) return m[1].trim();
    }
    return null;
  };

  // First pass: collect all classes
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('#')) continue;

    const isNewSubject = !line.startsWith(' ') && !line.startsWith('\t');
    const subjectMatch = trimmed.match(new RegExp(`^(${W}*:${W}+|<[^>]+>)\\s+`));

    if (isNewSubject && subjectMatch) {
      const id = getId(subjectMatch[1]);
      if (systemTypes.has(id)) continue;

      const isClassDef = /\s+(?:a|rdf:type)\s+(owl:Class|rdfs:Class|skos:Concept|skos:ConceptScheme)/i.test(trimmed);
      if (isClassDef && !nodeMap.has(id)) {
        const node: GraphNode = { id, label: id, type: 'class', x: 0, y: 0 };
        nodeMap.set(id, node);
        nodes.push(node);
      }
    }
  }

  // Second pass: collect labels, descriptions, properties and edges
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('#')) continue;

    // Extract labels and descriptions
    const labelVal = extractQuoted(trimmed, 'rdfs:label') || extractQuoted(trimmed, 'skos:prefLabel');
    if (labelVal && currentSubject) {
      const clean = labelVal.replace(/^O\d+\s*/, '').trim();
      labelMap.set(currentSubject, clean);
      if (nodeMap.has(currentSubject)) nodeMap.get(currentSubject)!.label = clean;
      if (isProperty) currentPropertyLabel = clean;
    }

    const descVal = extractQuoted(trimmed, 'rdfs:comment') || extractQuoted(trimmed, 'skos:definition');
    if (descVal && currentSubject) {
      descriptionMap.set(currentSubject, descVal);
      if (nodeMap.has(currentSubject)) nodeMap.get(currentSubject)!.description = descVal;
    }

    // New subject
    const isNewSubject = !line.startsWith(' ') && !line.startsWith('\t');
    const subjectMatch = trimmed.match(new RegExp(`^(${W}*:${W}+|<[^>]+>)\\s+`));

    if (isNewSubject && subjectMatch) {
      // Before switching to new subject, create edge from previous property if we have domain and range
      if (isProperty && currentDomain && currentRange) {
        if (nodeMap.has(currentDomain) && nodeMap.has(currentRange)) {
          edges.push({ 
            from: currentDomain, 
            to: currentRange, 
            label: currentPropertyLabel || currentSubject 
          });
        }
      }

      const id = getId(subjectMatch[1]);
      if (systemTypes.has(id)) {
        currentSubject = '';
        isClass = false;
        isProperty = false;
        currentDomain = '';
        currentRange = '';
        currentPropertyLabel = '';
        continue;
      }

      currentSubject = id;
      currentDomain = '';
      currentRange = '';
      currentPropertyLabel = '';
      
      isClass = /\s+(?:a|rdf:type)\s+(owl:Class|rdfs:Class|skos:Concept|skos:ConceptScheme)/i.test(trimmed);
      isProperty = /\s+(?:a|rdf:type)\s+(owl:ObjectProperty|owl:DatatypeProperty|rdf:Property)/i.test(trimmed);

      if (isClass && !nodeMap.has(id)) {
        const node: GraphNode = { id, label: id, type: 'class', x: 0, y: 0 };
        nodeMap.set(id, node);
        nodes.push(node);
      }
    }

    // Extract domain and range for properties
    if (isProperty) {
      const domainMatch = trimmed.match(new RegExp(`rdfs:domain\\s+(${W}*:${W}+|<[^>]+>)`, 'i'));
      if (domainMatch) {
        currentDomain = getId(domainMatch[1]);
      }
      
      const rangeMatch = trimmed.match(new RegExp(`rdfs:range\\s+(${W}*:${W}+|<[^>]+>)`, 'i'));
      if (rangeMatch) {
        const rangeId = getId(rangeMatch[1]);
        if (!systemTypes.has(rangeId) && nodeMap.has(rangeId)) {
          currentRange = rangeId;
        }
      }
    }

    // Hierarchy edges
    const WC = `(?:${W}*:${W}+|<[^>]+>)`;
    const hierarchyPatterns = [
      { regex: new RegExp(`rdfs:subClassOf\\s+(${WC})`, 'i'), label: 'подкласс' },
      { regex: new RegExp(`skos:broader\\s+(${WC})`, 'i'), label: 'шире' },
      { regex: new RegExp(`skos:inScheme\\s+(${WC})`, 'i'), label: 'в схеме' },
    ];

    for (const { regex, label } of hierarchyPatterns) {
      const match = trimmed.match(regex);
      if (match && currentSubject && isClass) {
        const targetId = getId(match[1]);
        if (!systemTypes.has(targetId)) {
          edges.push({ from: currentSubject, to: targetId, label });
          if (!nodeMap.has(targetId)) {
            const node: GraphNode = { id: targetId, label: targetId, type: 'class', x: 0, y: 0 };
            nodeMap.set(targetId, node);
            nodes.push(node);
          }
        }
      }
    }

    // Related edges
    const relatedMatch = trimmed.match(new RegExp(`skos:related\\s+(${W}*:${W}+|<[^>]+>)`, 'i'));
    if (relatedMatch && currentSubject && isClass) {
      const relId = getId(relatedMatch[1]);
      if (!systemTypes.has(relId)) {
        edges.push({ from: currentSubject, to: relId, label: 'связан' });
        if (!nodeMap.has(relId)) {
          const node: GraphNode = { id: relId, label: relId, type: 'class', x: 0, y: 0 };
          nodeMap.set(relId, node);
          nodes.push(node);
        }
      }
    }
  }

  // Handle last property
  if (isProperty && currentDomain && currentRange) {
    if (nodeMap.has(currentDomain) && nodeMap.has(currentRange)) {
      edges.push({ 
        from: currentDomain, 
        to: currentRange, 
        label: currentPropertyLabel || currentSubject 
      });
    }
  }

  // Apply labels and descriptions
  labelMap.forEach((label, id) => {
    if (nodeMap.has(id)) nodeMap.get(id)!.label = label;
  });
  descriptionMap.forEach((desc, id) => {
    if (nodeMap.has(id)) nodeMap.get(id)!.description = desc;
  });

  return { nodes, edges };
}

// ─────────────────────────────────────────────────────────────────────────────
// Generate semantic edges for concept cloud
// ─────────────────────────────────────────────────────────────────────────────
function generateConceptEdges(concepts: string[]): GraphEdge[] {
  const edges: GraphEdge[] = [];
  if (concepts.length < 2) return edges;

  const wordMap = new Map<string, number[]>();
  concepts.forEach((concept, idx) => {
    const words = concept.toLowerCase().split(/[\s\-_/]+/);
    words.forEach((word) => {
      if (word.length > 2) {
        if (!wordMap.has(word)) wordMap.set(word, []);
        wordMap.get(word)!.push(idx);
      }
    });
  });

  const added = new Set<string>();
  wordMap.forEach((indices) => {
    if (indices.length >= 2 && indices.length <= 5) {
      for (let i = 0; i < indices.length; i++) {
        for (let j = i + 1; j < indices.length; j++) {
          const key = `${Math.min(indices[i], indices[j])}-${Math.max(indices[i], indices[j])}`;
          if (!added.has(key)) {
            added.add(key);
            edges.push({ from: `c-${indices[i]}`, to: `c-${indices[j]}` });
          }
        }
      }
    }
  });

  // Star pattern fallback
  if (edges.length < concepts.length / 3) {
    const step = Math.max(2, Math.floor(concepts.length / 6));
    for (let i = 0; i < concepts.length; i += step) {
      const next = (i + step) % concepts.length;
      if (next !== i) {
        const key = `${Math.min(i, next)}-${Math.max(i, next)}`;
        if (!added.has(key)) {
          added.add(key);
          edges.push({ from: `c-${i}`, to: `c-${next}` });
        }
      }
    }
  }

  return edges;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
export function OntologyGraph({ ttlContent, conceptCloud }: OntologyGraphProps) {
  const WIDTH = 900;
  const HEIGHT = 600;

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const { nodes, edges } = useMemo(() => {
    if (!ttlContent) {
      // Create from concept cloud
      const conceptNodes: GraphNode[] = conceptCloud.map((concept, i) => ({
        id: `c-${i}`,
        label: concept,
        type: 'concept' as const,
        x: 0,
        y: 0,
      }));
      const conceptEdges = generateConceptEdges(conceptCloud);
      applyForceLayout(conceptNodes, conceptEdges, WIDTH, HEIGHT);
      return { nodes: conceptNodes, edges: conceptEdges };
    }

    const parsed = parseTTL(ttlContent);
    applyForceLayout(parsed.nodes, parsed.edges, WIDTH, HEIGHT);
    return parsed;
  }, [ttlContent, conceptCloud]);

  // Connected nodes for highlighting
  const connectedNodes = useMemo(() => {
    if (!hoveredNode) return new Set<string>();
    const connected = new Set<string>([hoveredNode]);
    edges.forEach((e) => {
      if (e.from === hoveredNode) connected.add(e.to);
      if (e.to === hoveredNode) connected.add(e.from);
    });
    return connected;
  }, [hoveredNode, edges]);

  // Handlers
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button === 0) {
        setIsDragging(true);
        setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      }
    },
    [pan]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (isDragging) {
        setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
      }
    },
    [isDragging, dragStart]
  );

  const handleMouseUp = useCallback(() => setIsDragging(false), []);

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      const newZoom = Math.max(0.3, Math.min(3, zoom * delta));

      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        const ratio = newZoom / zoom;
        setPan({ x: cx - (cx - pan.x) * ratio, y: cy - (cy - pan.y) * ratio });
      }

      setZoom(newZoom);
    },
    [zoom, pan]
  );

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
        Нет данных для отображения графа
      </div>
    );
  }

  const containerClasses = isFullscreen
    ? 'fixed inset-0 z-50 bg-background'
    : 'w-full h-[400px] bg-muted/30 rounded-lg overflow-hidden relative';

  return (
    <TooltipProvider delayDuration={200}>
      <div ref={containerRef} className={containerClasses}>
        {/* Toolbar */}
        <div className="absolute top-2 left-2 z-10 flex items-center gap-1 bg-background/90 backdrop-blur-sm rounded-lg p-1 border shadow-sm">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.min(3, z * 1.2))}
              >
                <ZoomIn className="w-4 h-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Приблизить</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.max(0.3, z * 0.8))}
              >
                <ZoomOut className="w-4 h-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Отдалить</TooltipContent>
          </Tooltip>

          <div className="w-px h-4 bg-border mx-1" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={resetView}>
                <RotateCcw className="w-4 h-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Сбросить вид</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setIsFullscreen((f) => !f)}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{isFullscreen ? 'Свернуть' : 'На весь экран'}</TooltipContent>
          </Tooltip>
        </div>

        {/* Zoom indicator */}
        <div className="absolute bottom-2 left-2 z-10 bg-background/90 backdrop-blur-sm rounded px-2 py-1 text-xs text-muted-foreground border">
          {Math.round(zoom * 100)}%
        </div>

        {/* SVG Canvas */}
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="font-sans cursor-grab active:cursor-grabbing select-none"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          style={{ touchAction: 'none' }}
        >
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Arrow markers */}
            <defs>
              <marker
                id="arrow"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" className="fill-gray-400" />
              </marker>
              <marker
                id="arrow-blue"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" className="fill-blue-500" />
              </marker>
            </defs>

            {/* Edges */}
            {edges.map((edge, idx) => {
              const fromNode = nodes.find((n) => n.id === edge.from);
              const toNode = nodes.find((n) => n.id === edge.to);
              if (!fromNode || !toNode) return null;

              const dx = toNode.x - fromNode.x;
              const dy = toNode.y - fromNode.y;
              const len = Math.sqrt(dx * dx + dy * dy) || 1;
              const r = 46; // Match larger node radius

              const x1 = fromNode.x + (dx / len) * r;
              const y1 = fromNode.y + (dy / len) * r;
              const x2 = toNode.x - (dx / len) * r;
              const y2 = toNode.y - (dy / len) * r;

              // Curve
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              const curve = len > 150 ? 20 : 10;
              const px = (-dy / len) * curve;
              const py = (dx / len) * curve;

              const isHighlighted =
                connectedNodes.size > 0 &&
                connectedNodes.has(edge.from) &&
                connectedNodes.has(edge.to);

              return (
                <g key={`edge-${idx}`}>
                  <path
                    d={`M ${x1} ${y1} Q ${mx + px} ${my + py} ${x2} ${y2}`}
                    className={`fill-none transition-all duration-150 ${
                      isHighlighted ? 'stroke-blue-500' : 'stroke-gray-400'
                    }`}
                    strokeWidth={isHighlighted ? 2.5 : 1.5}
                    markerEnd={isHighlighted ? 'url(#arrow-blue)' : 'url(#arrow)'}
                  />
                  {edge.label && (
                    <text
                      x={mx + px}
                      y={my + py - 5}
                      textAnchor="middle"
                      className={`text-[10px] fill-muted-foreground pointer-events-none transition-opacity ${
                        isHighlighted ? 'opacity-100' : 'opacity-50'
                      }`}
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {nodes.map((node) => {
              const isHighlighted = connectedNodes.size === 0 || connectedNodes.has(node.id);
              const isHovered = hoveredNode === node.id;

              // Truncate label for display - larger limit for bigger nodes
              const maxLen = 28;
              const displayLabel =
                node.label.length > maxLen ? node.label.slice(0, maxLen - 1) + '…' : node.label;

              const nodeRadius = isHovered ? 48 : 44;

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  onMouseEnter={() => setHoveredNode(node.id)}
                  onMouseLeave={() => setHoveredNode(null)}
                  className="cursor-pointer"
                >
                  {/* Node circle */}
                  <circle
                    r={nodeRadius}
                    className={`transition-all duration-150 ${
                      isHovered
                        ? 'fill-blue-500 stroke-blue-600'
                        : isHighlighted && connectedNodes.size > 0
                        ? 'fill-blue-400 stroke-blue-500'
                        : 'fill-gray-100 stroke-gray-400'
                    }`}
                    strokeWidth={isHovered ? 3 : 2}
                  />

                  {/* Node label */}
                  <text
                    textAnchor="middle"
                    dy="0.35em"
                    className={`text-[13px] font-medium pointer-events-none transition-colors ${
                      isHovered || (isHighlighted && connectedNodes.size > 0)
                        ? 'fill-white'
                        : 'fill-gray-700'
                    }`}
                  >
                    {displayLabel}
                  </text>

                  {/* Tooltip trigger - invisible overlay for HoverCard */}
                  {node.description && (
                    <foreignObject x={-60} y={-60} width={120} height={120} className="pointer-events-none">
                      <HoverCard openDelay={300}>
                        <HoverCardTrigger asChild>
                          <div 
                            className="w-full h-full pointer-events-auto"
                            onMouseEnter={() => setHoveredNode(node.id)}
                            onMouseLeave={() => setHoveredNode(null)}
                          />
                        </HoverCardTrigger>
                        <HoverCardContent
                          side="top"
                          align="center"
                          className="w-72 p-3"
                          sideOffset={10}
                        >
                          <div className="space-y-2">
                            <h4 className="font-semibold text-sm">{node.label}</h4>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {node.description}
                            </p>
                          </div>
                        </HoverCardContent>
                      </HoverCard>
                    </foreignObject>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </TooltipProvider>
  );
}
