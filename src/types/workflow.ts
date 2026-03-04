export interface Account {
  id: string;
  name: string;
  isPartner: boolean;
  partnerStatus: 'pending_profile' | 'active' | null;
  userRole: 'admin' | 'member' | 'viewer' | null;
  domains: Domain[];
}

export interface Domain {
  id: string;
  name: string;
  accountId: string;
  status: 'draft' | 'published';
  projects: Project[];
  artifactRepository: Artifact[];
  ontologies?: Ontology[];
  tools?: DomainTool[];
}

export interface DomainTool {
  id: string;
  domainId: string;
  name: string;
  description: string;
  toolType: string;
  isEnabled: boolean;
}

export interface Project {
  id: string;
  name: string;
  domainId: string;
  isPublished: boolean;
  workflows: Workflow[];
}

export interface Workflow {
  id: string;
  name: string;
  projectId: string;
  stages: Stage[];
  steps: Step[];
  edges: Edge[];
}

export interface Stage {
  id: string;
  name: string;
  color: 1 | 2 | 3 | 4;
  order: number;
}

export interface Step {
  id: string;
  name: string;
  stageId: string;
  position: { x: number; y: number };
  inputArtifacts: Artifact[];
  outputArtifacts: Artifact[];
  agentId: string;
  isValid: boolean;
}

export interface Edge {
  id: string;
  sourceStepId: string;
  targetStepId: string;
}

export interface Artifact {
  id: string;
  name: string;
  description: string;
  domainId: string;
  ontologies: Ontology[];
}

export interface Ontology {
  id: string;
  artifactId: string | null;
  name: string;
  ttlContent: string;
  conceptCloud: string[];
  ontologyType: 'artifact' | 'domain' | 'tool';
  toolTypeId?: string | null;
  generatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface Agent {
  id: string;
  stepId: string;
  systemPrompt: string;
  tools: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
}

export interface ChatSession {
  id: string;
  stepId: string;
  selectedOutputArtifact: Artifact | null;
  uploadedDocument: File | null;
  messages: ChatMessage[];
}
