import { useMemo } from 'react';
import { motion } from 'framer-motion';
import type { Artifact } from '@/types/workflow';

interface ConceptCloudProps {
  artifacts: Artifact[];
  selectedArtifact: Artifact | null;
}

export function ConceptCloud({ artifacts, selectedArtifact }: ConceptCloudProps) {
  const conceptCloud = useMemo(() => {
    if (selectedArtifact?.ontologies && selectedArtifact.ontologies.length > 0) {
      // Get concepts from all ontologies of selected artifact
      const allConcepts = new Set<string>();
      selectedArtifact.ontologies.forEach(onto => {
        onto.conceptCloud.forEach(c => allConcepts.add(c));
      });
      return Array.from(allConcepts);
    }
    
    // Union of all concept clouds from all artifacts
    const allConcepts = new Set<string>();
    artifacts.forEach(artifact => {
      artifact.ontologies?.forEach(onto => {
        onto.conceptCloud.forEach(concept => {
          allConcepts.add(concept);
        });
      });
    });
    return Array.from(allConcepts);
  }, [artifacts, selectedArtifact]);

  if (conceptCloud.length === 0) {
    return null;
  }

  return (
    <div className="p-3 border-b border-border">
      <p className="text-xs text-muted-foreground mb-2">Облако понятий</p>
      <div className="flex flex-wrap gap-1.5">
        {conceptCloud.map((concept, index) => (
          <motion.span
            key={concept}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.05 }}
            className="concept-tag"
          >
            {concept}
          </motion.span>
        ))}
      </div>
    </div>
  );
}
