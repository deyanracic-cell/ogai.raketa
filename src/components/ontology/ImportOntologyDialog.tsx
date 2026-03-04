import { useState, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, Network, FileText, Split, Layers } from 'lucide-react';

interface DetectedOntology {
  id: string;
  name: string;
  description: string;
  concepts: string[];
  ttlFragment: string;
}

interface ImportOntologyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  domainId: string;
  domainName: string;
  fileContent: string;
  fileName: string;
  totalFiles?: number;
  currentFileIndex?: number;
  onImported?: () => void;
}

// Parse TTL content to detect ontologies/schemes
function parseOntologies(content: string): DetectedOntology[] {
  const ontologies: DetectedOntology[] = [];
  
  // Find all ConceptScheme or Lens definitions
  const schemeRegex = /:(\w+)\s+a\s+(?::Lens,\s*)?skos:ConceptScheme\s*;[^.]*skos:prefLabel\s+"([^"]+)"@ru\s*;[^.]*(?:skos:definition\s+"([^"]+)"@ru)?/g;
  
  let match;
  while ((match = schemeRegex.exec(content)) !== null) {
    const [, id, name, description] = match;
    
    // Find concepts for this scheme
    const conceptRegex = new RegExp(`:([\\w]+)\\s+a\\s+skos:Concept[^;]*;[^;]*skos:prefLabel\\s+"([^"]+)"@ru[^;]*;[^;]*skos:inScheme\\s+:${id}`, 'g');
    const concepts: string[] = [];
    let conceptMatch;
    while ((conceptMatch = conceptRegex.exec(content)) !== null) {
      concepts.push(conceptMatch[2]);
    }
    
    // Alternative pattern for concepts on single line
    const altConceptRegex = new RegExp(`:([\\w]+)\\s+a\\s+skos:Concept\\s*;\\s*skos:prefLabel\\s+"([^"]+)"@ru\\s*;[^.]*skos:inScheme\\s+:${id}`, 'g');
    while ((conceptMatch = altConceptRegex.exec(content)) !== null) {
      if (!concepts.includes(conceptMatch[2])) {
        concepts.push(conceptMatch[2]);
      }
    }
    
    ontologies.push({
      id,
      name: name.replace(/^O\d+\s*/, ''), // Remove O1, O2 prefix for display
      description: description || '',
      concepts,
      ttlFragment: '', // Will be populated if split is chosen
    });
  }
  
  return ontologies;
}

// Extract TTL fragment for a specific ontology
function extractOntologyFragment(content: string, ontologyId: string, prefixes: string): string {
  const lines = content.split('\n');
  const fragmentLines: string[] = [prefixes];
  
  // Add the scheme definition
  const schemeStart = content.indexOf(`:${ontologyId} a`);
  if (schemeStart !== -1) {
    const schemeEnd = content.indexOf('.', schemeStart) + 1;
    fragmentLines.push(content.substring(schemeStart, schemeEnd));
  }
  
  // Add all concepts belonging to this scheme
  const conceptRegex = new RegExp(`^:[\\w]+[^.]*skos:inScheme\\s+:${ontologyId}[^.]*\\.`, 'gm');
  let match;
  while ((match = conceptRegex.exec(content)) !== null) {
    fragmentLines.push(match[0]);
  }
  
  // Add hasLensConcept relation if exists
  const relationRegex = new RegExp(`:${ontologyId}\\s+:hasLensConcept[^.]*\\.`, 'g');
  while ((match = relationRegex.exec(content)) !== null) {
    fragmentLines.push(match[0]);
  }
  
  return fragmentLines.join('\n\n');
}

// Extract prefixes from TTL content
function extractPrefixes(content: string): string {
  const prefixLines: string[] = [];
  const lines = content.split('\n');
  
  for (const line of lines) {
    if (line.trim().startsWith('@prefix')) {
      prefixLines.push(line);
    }
  }
  
  return prefixLines.join('\n');
}

export function ImportOntologyDialog({
  open,
  onOpenChange,
  domainId,
  domainName,
  fileContent,
  fileName,
  totalFiles = 1,
  currentFileIndex = 0,
  onImported,
}: ImportOntologyDialogProps) {
  const queryClient = useQueryClient();
  const [importMode, setImportMode] = useState<'single' | 'split'>('single');

  const detectedOntologies = useMemo(() => {
    return parseOntologies(fileContent);
  }, [fileContent]);

  const hasMultipleOntologies = detectedOntologies.length > 1;
  const prefixes = useMemo(() => extractPrefixes(fileContent), [fileContent]);

  // Extract ALL concepts/classes from TTL content for concept cloud
  const allConceptLabels = useMemo(() => {
    const labels: string[] = [];
    
    // Pattern for skos:prefLabel (Russian)
    const prefLabelRuRegex = /skos:prefLabel\s+"([^"]+)"@ru/g;
    let match;
    while ((match = prefLabelRuRegex.exec(fileContent)) !== null) {
      const label = match[1].replace(/^O\d+\s*/, '').trim();
      if (label && !labels.includes(label)) {
        labels.push(label);
      }
    }
    
    // Pattern for skos:prefLabel (any language or no language tag)
    const prefLabelRegex = /skos:prefLabel\s+"([^"]+)"(?:@\w+)?/g;
    while ((match = prefLabelRegex.exec(fileContent)) !== null) {
      const label = match[1].replace(/^O\d+\s*/, '').trim();
      if (label && !labels.includes(label)) {
        labels.push(label);
      }
    }
    
    // Pattern for rdfs:label
    const rdfsLabelRegex = /rdfs:label\s+"([^"]+)"(?:@\w+)?/g;
    while ((match = rdfsLabelRegex.exec(fileContent)) !== null) {
      const label = match[1].trim();
      if (label && !labels.includes(label)) {
        labels.push(label);
      }
    }
    
    return labels;
  }, [fileContent]);

  const importMutation = useMutation({
    mutationFn: async () => {
      if (importMode === 'single' || detectedOntologies.length <= 1) {
        // Import as single ontology with full TTL content
        const ontologyName = fileName.replace(/\.(ttl|turtle|owl|rdf)$/i, '');
        
        const { error } = await supabase
          .from('ontologies')
          .insert({
            domain_id: domainId,
            name: ontologyName,
            ontology_type: 'domain',
            ttl_content: fileContent, // Save full TTL content
            concept_cloud: allConceptLabels, // All extracted labels as concept cloud
          });

        if (error) throw error;
        return { count: 1 };
      } else {
        // Split into multiple ontologies
        const insertPromises = detectedOntologies.map(async (ont) => {
          const fragment = extractOntologyFragment(fileContent, ont.id, prefixes);
          
          const { error } = await supabase
            .from('ontologies')
            .insert({
              domain_id: domainId,
              name: ont.name,
              ontology_type: 'domain',
              ttl_content: fragment,
              concept_cloud: ont.concepts,
            });

          if (error) throw error;
        });

        await Promise.all(insertPromises);
        return { count: detectedOntologies.length };
      }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['domain-ontologies', domainId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
      
      if (result.count === 1) {
        toast.success('Глоссарий импортирован');
      } else {
        toast.success(`Создано ${result.count} глоссариев`);
      }
      
      onOpenChange(false);
      onImported?.();
    },
    onError: (error) => {
      toast.error('Ошибка импорта: ' + (error as Error).message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            Импорт глоссария
            {totalFiles > 1 && (
              <Badge variant="outline" className="ml-2">
                {currentFileIndex + 1} / {totalFiles}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Анализ файла «{fileName}» для домена «{domainName}»
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Analysis result */}
          <div className="rounded-lg border border-border bg-muted/30 p-4">
            <div className="flex items-center gap-3 mb-3">
              <Network className="w-5 h-5 text-primary" />
              <div>
                <p className="font-medium">
                  Обнаружено глоссариев: <Badge variant="secondary">{detectedOntologies.length || 1}</Badge>
                </p>
                {detectedOntologies.length > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Всего понятий: {detectedOntologies.reduce((sum, o) => sum + o.concepts.length, 0)}
                  </p>
                )}
              </div>
            </div>

            {detectedOntologies.length > 0 && (
              <ScrollArea className="h-32">
                <div className="space-y-2">
                  {detectedOntologies.map((ont, idx) => (
                    <div key={ont.id} className="flex items-start gap-2 text-sm">
                      <Badge variant="outline" className="shrink-0">{idx + 1}</Badge>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{ont.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {ont.concepts.length} понятий
                          {ont.concepts.length > 0 && `: ${ont.concepts.slice(0, 3).join(', ')}${ont.concepts.length > 3 ? '...' : ''}`}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>

          {/* Import mode selection */}
          {hasMultipleOntologies && (
            <div className="space-y-3">
              <Label className="text-sm font-medium">Способ импорта</Label>
              <RadioGroup value={importMode} onValueChange={(v) => setImportMode(v as 'single' | 'split')}>
                <div className="flex items-start gap-3 p-3 rounded-lg border border-border hover:bg-muted/30 transition-colors">
                  <RadioGroupItem value="single" id="single" className="mt-0.5" />
                  <Label htmlFor="single" className="flex-1 cursor-pointer">
                    <div className="flex items-center gap-2 mb-1">
                      <Layers className="w-4 h-4" />
                      <span className="font-medium">Как один глоссарий</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Весь файл будет загружен как единый глоссарий с общим набором понятий
                    </p>
                  </Label>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-lg border border-border hover:bg-muted/30 transition-colors">
                  <RadioGroupItem value="split" id="split" className="mt-0.5" />
                  <Label htmlFor="split" className="flex-1 cursor-pointer">
                    <div className="flex items-center gap-2 mb-1">
                      <Split className="w-4 h-4" />
                      <span className="font-medium">Разбить на {detectedOntologies.length} отдельных</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Каждая схема станет независимым глоссарием со своим набором понятий
                    </p>
                  </Label>
                </div>
              </RadioGroup>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button onClick={() => importMutation.mutate()} disabled={importMutation.isPending}>
            {importMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {importMode === 'split' && hasMultipleOntologies 
              ? `Создать ${detectedOntologies.length} глоссариев` 
              : 'Импортировать'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
