import { FolderKanban, FileText, Code, Workflow, ScanSearch } from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface Artifact {
  name: string;
  description: string;
  template?: string;
  conceptCloud?: string[];
}

interface DomainOntology {
  name: string;
  description: string;
  conceptCloud?: string[];
}

export interface DomainStructure {
  domain: {
    name: string;
    description?: string;
  };
  artifacts: Artifact[];
  domainOntologies?: DomainOntology[];
  workflowExample?: string;
}

interface DomainStructurePreviewProps {
  structure: DomainStructure;
}

export function DomainStructurePreview({ structure }: DomainStructurePreviewProps) {
  return (
    <div className="space-y-4">
      {/* Domain Header */}
      <Card className="border-primary/30 bg-primary/5">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <FolderKanban className="w-5 h-5 text-primary" />
            {structure.domain.name}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-3">
          {structure.domain.description ? (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Описание:</p>
              <p className="text-sm text-foreground">{structure.domain.description}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground italic">Описание будет сгенерировано</p>
          )}
          
          {structure.workflowExample && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1">
                <Workflow className="w-3 h-3" />
                Пример рабочего процесса:
              </p>
              <p className="text-sm text-foreground bg-muted/50 p-2 rounded-md italic">
                "{structure.workflowExample}"
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Documents with Templates */}
      {structure.artifacts && structure.artifacts.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium flex items-center gap-2">
            <FileText className="w-4 h-4" />
            Документы ({structure.artifacts.length})
          </h4>
          
          <Accordion type="multiple" className="space-y-1">
            {structure.artifacts.map((artifact, idx) => (
              <AccordionItem 
                key={idx} 
                value={`artifact-${idx}`}
                className="border rounded-lg overflow-hidden"
              >
                <AccordionTrigger className="px-3 py-2 hover:no-underline hover:bg-muted/50">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium text-sm">{artifact.name}</span>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-3 pb-3">
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">{artifact.description}</p>
                    
                    {artifact.conceptCloud && artifact.conceptCloud.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-xs text-muted-foreground font-medium">
                          Ключевые понятия:
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {artifact.conceptCloud.slice(0, 10).map((concept, i) => (
                            <span key={i} className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                              {concept}
                            </span>
                          ))}
                          {artifact.conceptCloud.length > 10 && (
                            <span className="text-xs text-muted-foreground">
                              +{artifact.conceptCloud.length - 10}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    
                    {artifact.template && (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Code className="w-3 h-3" />
                          Шаблон
                        </div>
                        <pre className="text-xs bg-muted p-2 rounded-md overflow-x-auto whitespace-pre-wrap">
                          {artifact.template}
                        </pre>
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      )}

      {/* Expert Lenses */}
      {structure.domainOntologies && structure.domainOntologies.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium flex items-center gap-2">
            <ScanSearch className="w-4 h-4" />
            Лупы экспертов ({structure.domainOntologies.length})
          </h4>
          
          <Accordion type="multiple" className="space-y-1">
            {structure.domainOntologies.map((lens, idx) => (
              <AccordionItem 
                key={idx} 
                value={`lens-${idx}`}
                className="border rounded-lg overflow-hidden"
              >
                <AccordionTrigger className="px-3 py-2 hover:no-underline hover:bg-muted/50">
                  <div className="flex items-center gap-2">
                    <ScanSearch className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium text-sm">{lens.name}</span>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-3 pb-3">
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">{lens.description}</p>
                    
                    {lens.conceptCloud && lens.conceptCloud.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-xs text-muted-foreground font-medium">
                          Ключевые понятия:
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {lens.conceptCloud.slice(0, 10).map((concept, i) => (
                            <span key={i} className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                              {concept}
                            </span>
                          ))}
                          {lens.conceptCloud.length > 10 && (
                            <span className="text-xs text-muted-foreground">
                              +{lens.conceptCloud.length - 10}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      )}
    </div>
  );
}

export function tryParseDomainStructure(content: string): DomainStructure | null {
  try {
    // Try to extract JSON from markdown code blocks
    let jsonContent = content;
    const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      jsonContent = jsonMatch[1];
    } else {
      // Try to find raw JSON
      const jsonStartIdx = content.indexOf('{');
      const jsonEndIdx = content.lastIndexOf('}');
      if (jsonStartIdx !== -1 && jsonEndIdx !== -1) {
        jsonContent = content.substring(jsonStartIdx, jsonEndIdx + 1);
      }
    }
    
    const parsed = JSON.parse(jsonContent);
    
    // Validate structure
    if (parsed.domain && parsed.domain.name && Array.isArray(parsed.artifacts)) {
      return parsed as DomainStructure;
    }
    
    return null;
  } catch {
    return null;
  }
}
