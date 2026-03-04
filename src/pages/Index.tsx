import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useWorkspaceData, useWorkflowDetails } from '@/hooks/useWorkspaceData';
import { useCanEditWorkflow } from '@/hooks/useCanEditWorkflow';
import { useReferralActivation } from '@/hooks/useReferralActivation';
import { useAuth } from '@/hooks/useAuth';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, ChevronDown, ChevronUp, Bot } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

// Heavy panels — loaded lazily to improve initial page load time
const Sidebar = lazy(() => import('@/components/layout/Sidebar').then(m => ({ default: m.Sidebar })));
const Canvas = lazy(() => import('@/components/canvas/Canvas').then(m => ({ default: m.Canvas })));
const ChatPanel = lazy(() => import('@/components/chat/ChatPanel').then(m => ({ default: m.ChatPanel })));
const ArtifactPanel = lazy(() => import('@/components/artifacts/ArtifactPanel').then(m => ({ default: m.ArtifactPanel })));
const PartnerProfileForm = lazy(() => import('@/components/admin/PartnerProfileForm').then(m => ({ default: m.PartnerProfileForm })));
const ArtifactsListPanel = lazy(() => import('@/components/artifacts/ArtifactsListPanel').then(m => ({ default: m.ArtifactsListPanel })));
const DomainPanel = lazy(() => import('@/components/domain/DomainPanel').then(m => ({ default: m.DomainPanel })));
const ProjectPanel = lazy(() => import('@/components/project/ProjectPanel').then(m => ({ default: m.ProjectPanel })));
const OntologyPanel = lazy(() => import('@/components/ontology/OntologyPanel').then(m => ({ default: m.OntologyPanel })));
const OntologiesListPanel = lazy(() => import('@/components/ontology/OntologiesListPanel').then(m => ({ default: m.OntologiesListPanel })));
const ToolsListPanel = lazy(() => import('@/components/domain/ToolsListPanel').then(m => ({ default: m.ToolsListPanel })));
const ChatHistoryPanel = lazy(() => import('@/components/chat/ChatHistoryPanel').then(m => ({ default: m.ChatHistoryPanel })));
const AIAssistantPanel = lazy(() => import('@/components/assistant/AIAssistantPanel').then(m => ({ default: m.AIAssistantPanel })));

const PanelFallback = () => <div className="flex-1 flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>;

const Index = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAdmin } = useAuth();
  const { accounts, canCreateDomain, isLoading: loadingWorkspace, isError: workspaceError } = useWorkspaceData();
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  useReferralActivation();

  // If loading takes more than 15s — show reload button to avoid infinite spinner
  useEffect(() => {
    if (!loadingWorkspace) {
      setLoadingTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setLoadingTimedOut(true), 15_000);
    return () => clearTimeout(timer);
  }, [loadingWorkspace]);
  
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(() => searchParams.get('workflow'));
  const [isCanvasCollapsed, setIsCanvasCollapsed] = useState(false);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedArtifactsListDomainId, setSelectedArtifactsListDomainId] = useState<string | null>(null);
  const [selectedOntologyId, setSelectedOntologyId] = useState<string | null>(null);
  const [selectedOntologiesListDomainId, setSelectedOntologiesListDomainId] = useState<string | null>(null);
  const [selectedToolsListDomainId, setSelectedToolsListDomainId] = useState<string | null>(null);
  const [showChatHistory, setShowChatHistory] = useState(false);

  // Clear workflow query param after restoring selection
  useEffect(() => {
    if (searchParams.has('workflow')) {
      searchParams.delete('workflow');
      setSearchParams(searchParams, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  
  // AI Assistant panel state
  const [showAIAssistant, setShowAIAssistant] = useState(false);
  const [aiAssistantPhase, setAiAssistantPhase] = useState<'create-domain' | 'create-workflow' | undefined>();
  const [aiWorkflowContext, setAiWorkflowContext] = useState<{
    projectId: string;
    projectName: string;
    domainId?: string;
    domainName?: string;
  } | null>(null);
  const [aiDomainContext, setAiDomainContext] = useState<{ accountId: string } | null>(null);
  const [hasAutoShown, setHasAutoShown] = useState(false);

  // Use first account for domain lookups (backward compat)
  const currentAccount = accounts[0] || null;

  // Load full workflow details
  const { workflow, isLoadingArtifacts } = useWorkflowDetails(selectedWorkflowId);
  const { canEdit: canEditWorkflow } = useCanEditWorkflow(selectedWorkflowId, accounts);

  const selectedStep = useMemo(() => {
    return workflow?.steps.find(s => s.id === selectedStepId) || null;
  }, [workflow, selectedStepId]);

  // Auto-show AI assistant on first login if no domains
  useEffect(() => {
    if (!loadingWorkspace && accounts.length > 0 && !hasAutoShown) {
      const hasDomains = accounts.some(a => a.domains.length > 0);
      if (!hasDomains) {
        setShowAIAssistant(true);
        setAiAssistantPhase(undefined);
      }
      setHasAutoShown(true);
    }
  }, [loadingWorkspace, accounts, hasAutoShown]);

  const handleOpenAIAssistant = (phase: 'create-domain' | 'create-workflow', context?: {
    accountId?: string;
    projectId?: string;
    projectName?: string;
    domainId?: string;
    domainName?: string;
  }) => {
    setAiAssistantPhase(phase);
    if (phase === 'create-domain') {
      setAiDomainContext({ accountId: context?.accountId || accounts[0]?.id || '' });
      setAiWorkflowContext(null);
    } else {
      setAiWorkflowContext({
        projectId: context?.projectId || 'auto',
        projectName: context?.projectName || 'Авто',
        domainId: context?.domainId,
        domainName: context?.domainName,
      });
      setAiDomainContext(null);
    }
    setShowAIAssistant(true);
  };

  // Auto-collapse canvas when a step is selected (chat starts)
  const handleSelectStep = (stepId: string) => {
    setSelectedStepId(stepId);
    setIsCanvasCollapsed(true);
  };

  const handleWorkflowUpdate = () => {
    queryClient.invalidateQueries({ queryKey: ['workflow-detail', selectedWorkflowId] });
    queryClient.invalidateQueries({ queryKey: ['workflow-stages', selectedWorkflowId] });
    queryClient.invalidateQueries({ queryKey: ['workflow-steps', selectedWorkflowId] });
    queryClient.invalidateQueries({ queryKey: ['workflow-edges', selectedWorkflowId] });
    queryClient.invalidateQueries({ queryKey: ['workflow-step-input-artifacts'] });
    queryClient.invalidateQueries({ queryKey: ['workflow-step-output-artifacts'] });
  };

  const handleSelectWorkflow = (workflowId: string) => {
    setSelectedWorkflowId(workflowId);
    setSelectedStepId(null);
    setSelectedArtifactId(null);
    setSelectedDomainId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedOntologyId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
    setShowChatHistory(false);
  };

  const handleSelectArtifact = (artifactId: string, fromDomainId?: string) => {
    setSelectedArtifactId(artifactId);
    setSelectedStepId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedOntologyId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
    if (fromDomainId) {
      setSelectedDomainId(fromDomainId);
    } else {
      setSelectedDomainId(null);
    }
  };

  const handleSelectOntology = (ontologyId: string, fromDomainId?: string) => {
    setSelectedOntologyId(ontologyId);
    setSelectedArtifactId(null);
    setSelectedStepId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedWorkflowId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
    if (fromDomainId) {
      setSelectedDomainId(fromDomainId);
    }
  };

  const handleSelectOntologiesList = (domainId: string) => {
    setSelectedOntologiesListDomainId(domainId);
    setSelectedOntologyId(null);
    setSelectedArtifactId(null);
    setSelectedWorkflowId(null);
    setSelectedStepId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedToolsListDomainId(null);
    setSelectedDomainId(domainId);
  };

  const handleSelectToolsList = (domainId: string) => {
    setSelectedToolsListDomainId(domainId);
    setSelectedOntologiesListDomainId(null);
    setSelectedOntologyId(null);
    setSelectedArtifactId(null);
    setSelectedWorkflowId(null);
    setSelectedStepId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedDomainId(domainId);
  };

  const handleSelectDomain = (domainId: string) => {
    setSelectedDomainId(domainId);
    setSelectedArtifactId(null);
    setSelectedWorkflowId(null);
    setSelectedStepId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedOntologyId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
  };

  const handleSelectProject = (projectId: string, fromDomainId?: string) => {
    setSelectedProjectId(projectId);
    setSelectedWorkflowId(null);
    setSelectedStepId(null);
    setSelectedArtifactId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedOntologyId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
    setSelectedDomainId(fromDomainId || null);
  };

  const handleSelectArtifactsList = (domainId: string) => {
    setSelectedArtifactsListDomainId(domainId);
    setSelectedArtifactId(null);
    setSelectedWorkflowId(null);
    setSelectedStepId(null);
    setSelectedProjectId(null);
    setSelectedDomainId(domainId);
    setSelectedOntologyId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
  };

  const handleCloseArtifact = () => {
    setSelectedArtifactId(null);
  };

  const handleCloseOntology = () => {
    setSelectedOntologyId(null);
  };

  const handleBackToDomain = () => {
    setSelectedArtifactId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedOntologyId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
  };

  const handleCloseOntologiesList = () => {
    setSelectedOntologiesListDomainId(null);
  };

  const handleCloseToolsList = () => {
    setSelectedToolsListDomainId(null);
  };

  const handleCloseDomain = () => {
    setSelectedDomainId(null);
    setSelectedProjectId(null);
    setSelectedArtifactsListDomainId(null);
    setSelectedOntologyId(null);
    setSelectedOntologiesListDomainId(null);
    setSelectedToolsListDomainId(null);
  };

  const handleCloseProject = () => {
    setSelectedProjectId(null);
  };

  const handleCloseArtifactsList = () => {
    setSelectedArtifactsListDomainId(null);
  };

  // Loading state
  if (loadingWorkspace) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="text-muted-foreground">Загрузка данных...</span>
          {loadingTimedOut && (
            <>
              <span className="text-sm text-muted-foreground">Загрузка занимает слишком долго</span>
              <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                Обновить страницу
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Error state — network or server failure
  if (workspaceError) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="text-4xl">⚠️</div>
          <h2 className="text-lg font-semibold">Не удалось загрузить данные</h2>
          <p className="text-muted-foreground text-sm">
            Проверьте подключение к интернету и попробуйте ещё раз.
          </p>
          <Button onClick={() => window.location.reload()} variant="outline">
            Обновить страницу
          </Button>
        </div>
      </div>
    );
  }

  // Check for pending partner profile (only for account admins, skip for superadmins)
  const pendingPartnerAccount = !isAdmin ? accounts.find(
    a => a.isPartner && a.partnerStatus === 'pending_profile' && a.userRole === 'admin'
  ) : null;

  if (pendingPartnerAccount) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-4">
        <Suspense fallback={<div className="flex h-screen items-center justify-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
          <PartnerProfileForm
            accountId={pendingPartnerAccount.id}
            onComplete={() => {
              queryClient.invalidateQueries({ queryKey: ['workspace-data-rpc'] });
            }}
          />
        </Suspense>
      </div>
    );
  }

  // No account state
  if (!accounts.length) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h2 className="text-lg font-medium mb-2">Нет доступных организаций</h2>
          <p className="text-muted-foreground">
            Создайте организацию в разделе Управление структурой
          </p>
        </div>
      </div>
    );
  }

  // Empty workflow placeholder
  const emptyWorkflow = {
    id: '',
    name: 'Выберите рабочий процесс',
    projectId: '',
    stages: [],
    steps: [],
    edges: [],
  };

  // Determine which panel to show
  const showChatHistoryPanel = showChatHistory;
  const showOntologyPanel = !!selectedOntologyId && !showChatHistoryPanel;
  const showOntologiesListPanel = !!selectedOntologiesListDomainId && !showOntologyPanel && !showChatHistoryPanel;
  const showToolsListPanel = !!selectedToolsListDomainId && !showOntologyPanel && !showOntologiesListPanel && !showChatHistoryPanel;
  const showArtifactPanel = !!selectedArtifactId && !showOntologyPanel && !showOntologiesListPanel && !showToolsListPanel && !showChatHistoryPanel;
  const showArtifactsListPanel = !!selectedArtifactsListDomainId && !showArtifactPanel && !showOntologyPanel && !showOntologiesListPanel && !showToolsListPanel && !showChatHistoryPanel;
  const showProjectPanel = !!selectedProjectId && !showArtifactPanel && !showArtifactsListPanel && !showOntologyPanel && !showOntologiesListPanel && !showToolsListPanel && !showChatHistoryPanel;
  const showDomainPanel = !!selectedDomainId && !showArtifactPanel && !showProjectPanel && !showArtifactsListPanel && !showOntologyPanel && !showOntologiesListPanel && !showToolsListPanel && !showChatHistoryPanel;

  // All domains across all accounts
  const allDomains = accounts.flatMap(a => a.domains);

  // Get domain name for artifacts list panel
  const artifactsListDomain = selectedArtifactsListDomainId 
    ? allDomains.find(d => d.id === selectedArtifactsListDomainId)
    : null;

  // Get domain for ontologies list panel
  const ontologiesListDomain = selectedOntologiesListDomainId 
    ? allDomains.find(d => d.id === selectedOntologiesListDomainId)
    : null;

  // Get domain for tools list panel
  const toolsListDomain = selectedToolsListDomainId 
    ? allDomains.find(d => d.id === selectedToolsListDomainId)
    : null;

  const handleDataRefresh = () => {
    // Invalidate all workspace hierarchy queries to refresh the sidebar tree
    queryClient.invalidateQueries({ queryKey: ['workspace-accounts'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-domains'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-projects'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-member-projects'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-workflows'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-artifacts'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-ontologies'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-domain-tools'] });
    // Also invalidate any detail queries
    queryClient.invalidateQueries({ queryKey: ['domain-detail', selectedDomainId] });
    queryClient.invalidateQueries({ queryKey: ['project-detail', selectedProjectId] });
    queryClient.invalidateQueries({ queryKey: ['domain-artifacts', selectedArtifactsListDomainId] });
  };

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Sidebar — lazy loaded */}
      <Suspense fallback={<div className="w-64 flex-shrink-0 border-r border-border/50 bg-card/30" />}>
        <Sidebar
          accounts={accounts}
          canCreateDomain={canCreateDomain}
          selectedWorkflowId={selectedWorkflowId}
          onSelectWorkflow={handleSelectWorkflow}
          selectedArtifactId={selectedArtifactId}
          onSelectArtifact={handleSelectArtifact}
          selectedDomainId={selectedDomainId}
          onSelectDomain={handleSelectDomain}
          selectedProjectId={selectedProjectId}
          onSelectProject={handleSelectProject}
          selectedArtifactsListDomainId={selectedArtifactsListDomainId}
          onSelectArtifactsList={handleSelectArtifactsList}
          selectedOntologyId={selectedOntologyId}
          onSelectOntology={handleSelectOntology}
          selectedOntologiesListDomainId={selectedOntologiesListDomainId}
          onSelectOntologiesList={handleSelectOntologiesList}
          selectedToolsListDomainId={selectedToolsListDomainId}
          onSelectToolsList={handleSelectToolsList}
          onDataRefresh={handleDataRefresh}
          showChatHistory={showChatHistory}
          onShowChatHistory={() => {
            setShowChatHistory(true);
            setSelectedWorkflowId(null);
            setSelectedStepId(null);
            setSelectedArtifactId(null);
            setSelectedDomainId(null);
            setSelectedProjectId(null);
            setSelectedArtifactsListDomainId(null);
            setSelectedOntologyId(null);
            setSelectedOntologiesListDomainId(null);
            setSelectedToolsListDomainId(null);
          }}
          onOpenAIAssistant={handleOpenAIAssistant}
        />
      </Suspense>

      {/* Main content - vertical layout */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Canvas area (hidden when viewing panels) */}
        {!showArtifactPanel && !showDomainPanel && !showProjectPanel && !showArtifactsListPanel && !showOntologyPanel && !showOntologiesListPanel && !showToolsListPanel && !showChatHistoryPanel && (
          <>
            {/* Collapsed step bar */}
            {isCanvasCollapsed && selectedStepId && workflow ? (
              <div className="flex-shrink-0 border-b border-border bg-secondary/30 px-3 py-1.5 flex items-center gap-1 overflow-x-auto scrollbar-thin">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 flex-shrink-0"
                  onClick={() => setIsCanvasCollapsed(false)}
                  title="Развернуть граф"
                >
                  <ChevronDown className="w-4 h-4" />
                </Button>
                <div className="flex items-center gap-1 flex-1 overflow-x-auto">
                  {[...workflow.steps]
                    .sort((a, b) => {
                      const stageA = workflow.stages.find(s => s.id === a.stageId);
                      const stageB = workflow.stages.find(s => s.id === b.stageId);
                      const orderA = stageA?.order ?? 0;
                      const orderB = stageB?.order ?? 0;
                      if (orderA !== orderB) return orderA - orderB;
                      return a.position.x - b.position.x || a.position.y - b.position.y;
                    })
                    .map(step => (
                    <button
                      key={step.id}
                      onClick={() => setSelectedStepId(step.id)}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors",
                        step.id === selectedStepId
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary/70 text-muted-foreground hover:text-foreground hover:bg-secondary"
                      )}
                    >
                      {step.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : !isCanvasCollapsed ? (
              <div className="h-[35%] min-h-[200px] overflow-hidden relative">
                {selectedStepId && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute top-2 right-2 z-10 h-7 w-7 bg-background/80 backdrop-blur-sm"
                    onClick={() => setIsCanvasCollapsed(true)}
                    title="Свернуть граф"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </Button>
                )}
                <Suspense fallback={<PanelFallback />}>
                  <Canvas
                    workflow={workflow || emptyWorkflow}
                    selectedStepId={selectedStepId}
                    onSelectStep={handleSelectStep}
                     onWorkflowUpdate={handleWorkflowUpdate}
                     canEdit={canEditWorkflow}
                  />
                </Suspense>
              </div>
            ) : (
              <div className="h-[35%] min-h-[200px] overflow-hidden">
                <Suspense fallback={<PanelFallback />}>
                  <Canvas
                    workflow={workflow || emptyWorkflow}
                    selectedStepId={selectedStepId}
                    onSelectStep={handleSelectStep}
                     onWorkflowUpdate={handleWorkflowUpdate}
                     canEdit={canEditWorkflow}
                  />
                </Suspense>
              </div>
            )}
          </>
        )}

        {/* Bottom Panel */}
        <div className={cn(
          "overflow-hidden",
          (showArtifactPanel || showDomainPanel || showProjectPanel || showArtifactsListPanel || showOntologyPanel || showOntologiesListPanel || showToolsListPanel || showChatHistoryPanel) 
            ? "h-full"
            : isCanvasCollapsed && selectedStepId 
              ? "flex-1 border-t border-border" 
              : "h-[65%] border-t border-border"
        )}>
          {showChatHistoryPanel ? (
            <Suspense fallback={<PanelFallback />}>
              <ChatHistoryPanel onClose={() => setShowChatHistory(false)} isAdmin={isAdmin} />
            </Suspense>
          ) : showOntologyPanel ? (
            <Suspense fallback={<PanelFallback />}>
              <OntologyPanel
                ontologyId={selectedOntologyId!}
                domainId={selectedDomainId}
                onClose={handleCloseOntology}
                onBackToDomain={selectedDomainId ? handleBackToDomain : undefined}
              />
            </Suspense>
          ) : showOntologiesListPanel && ontologiesListDomain ? (
            <Suspense fallback={<PanelFallback />}>
              <OntologiesListPanel
                domainId={selectedOntologiesListDomainId!}
                domainName={ontologiesListDomain.name}
                onSelectOntology={(ontologyId) => handleSelectOntology(ontologyId, selectedOntologiesListDomainId!)}
                onClose={handleCloseOntologiesList}
                onBackToDomain={selectedDomainId ? handleBackToDomain : undefined}
              />
            </Suspense>
          ) : showToolsListPanel && toolsListDomain ? (
            <Suspense fallback={<PanelFallback />}>
              <ToolsListPanel
                domainId={selectedToolsListDomainId!}
                domainName={toolsListDomain.name}
                canEdit={isAdmin}
                onClose={handleCloseToolsList}
                onBackToDomain={selectedDomainId ? handleBackToDomain : undefined}
              />
            </Suspense>
          ) : showArtifactPanel ? (
            <Suspense fallback={<PanelFallback />}>
              <ArtifactPanel
                artifactId={selectedArtifactId}
                domainId={selectedDomainId}
                onClose={handleCloseArtifact}
                onBackToDomain={selectedDomainId ? handleBackToDomain : undefined}
              />
            </Suspense>
          ) : showArtifactsListPanel && artifactsListDomain ? (
            <Suspense fallback={<PanelFallback />}>
              <ArtifactsListPanel
                domainId={selectedArtifactsListDomainId}
                domainName={artifactsListDomain.name}
                onSelectArtifact={(artifactId) => handleSelectArtifact(artifactId, selectedArtifactsListDomainId)}
                onClose={handleCloseArtifactsList}
                onBackToDomain={selectedDomainId ? handleBackToDomain : undefined}
              />
            </Suspense>
          ) : showProjectPanel ? (
            <Suspense fallback={<PanelFallback />}>
              <ProjectPanel
                projectId={selectedProjectId}
                domainId={selectedDomainId}
                onSelectWorkflow={handleSelectWorkflow}
                onClose={handleCloseProject}
                onBackToDomain={selectedDomainId ? handleBackToDomain : undefined}
              />
            </Suspense>
          ) : showDomainPanel ? (
            <Suspense fallback={<PanelFallback />}>
              <DomainPanel
                domainId={selectedDomainId}
                onSelectArtifact={handleSelectArtifact}
                onSelectWorkflow={handleSelectWorkflow}
                onSelectProject={handleSelectProject}
                onSelectArtifactsList={handleSelectArtifactsList}
                onSelectOntology={handleSelectOntology}
                onSelectOntologiesList={handleSelectOntologiesList}
                onSelectToolsList={handleSelectToolsList}
                onClose={handleCloseDomain}
              />
            </Suspense>
          ) : (
            <Suspense fallback={<PanelFallback />}>
              <ChatPanel
                key={selectedStep ? `${selectedStep.id}-${selectedStep.inputArtifacts.map(a => a.id).join(',')}-${selectedStep.outputArtifacts.map(a => a.id).join(',')}` : 'no-step'}
                step={selectedStep}
                isLoadingArtifacts={isLoadingArtifacts}
              />
            </Suspense>
          )}
        </div>
      </div>

      {/* AI Assistant Toggle Button */}
      {!showAIAssistant && (
        <Button
          onClick={() => {
            setAiAssistantPhase(undefined);
            setAiWorkflowContext(null);
            setAiDomainContext(null);
            setShowAIAssistant(true);
          }}
          size="icon"
          className="fixed bottom-6 right-6 h-12 w-12 rounded-full shadow-lg z-50"
          title="AI Ассистент"
        >
          <Bot className="w-5 h-5" />
        </Button>
      )}

      {/* AI Assistant Panel */}
      <Suspense fallback={null}>
        <AIAssistantPanel
          open={showAIAssistant}
          onClose={() => setShowAIAssistant(false)}
          accounts={accounts}
          onDataRefresh={handleDataRefresh}
          initialPhase={aiAssistantPhase}
          workflowContext={aiWorkflowContext}
          domainContext={aiDomainContext}
          currentUIContext={{
            selectedDomainId,
            selectedProjectId,
          }}
        />
      </Suspense>
    </div>
  );
};

export default Index;
