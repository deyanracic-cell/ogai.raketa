import { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronRight, BookOpen, BookOpenCheck, Layers, Building2, Workflow as WorkflowIcon, LogOut, Settings, FileBox, Database, FileText, Plus, ScanSearch, Wrench, Cog, Play, Folder, FolderOpen, KeyRound, Coins, User, History, Sun, Moon, Pencil, Network, Link2, Copy, ShieldCheck, Globe, PenLine, Bot } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import type { Account, Domain, Project, Workflow, Artifact, Ontology, DomainTool } from '@/types/workflow';
import { motion, AnimatePresence } from 'framer-motion';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useTheme } from 'next-themes';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import { CreateDomainAssistant } from '@/components/domain/CreateDomainAssistant';
import { CreateDomainOntologyDialog } from '@/components/domain/CreateDomainOntologyDialog';
import { CreateWorkflowAssistant } from '@/components/workflow/CreateWorkflowAssistant';
import { ChangePasswordDialog } from '@/components/auth/ChangePasswordDialog';
import { CreateProjectDialog } from '@/components/project/CreateProjectDialog';
import { PartnerInstructions } from '@/components/partner/PartnerInstructions';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';

type SidebarMode = 'config' | 'work';

interface SidebarProps {
  accounts: Account[];
  canCreateDomain?: boolean;
  selectedWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string) => void;
  selectedArtifactId?: string | null;
  onSelectArtifact?: (artifactId: string) => void;
  selectedDomainId?: string | null;
  onSelectDomain?: (domainId: string) => void;
  selectedProjectId?: string | null;
  onSelectProject?: (projectId: string, fromDomainId?: string) => void;
  selectedArtifactsListDomainId?: string | null;
  onSelectArtifactsList?: (domainId: string) => void;
  selectedOntologyId?: string | null;
  onSelectOntology?: (ontologyId: string, fromDomainId?: string) => void;
  selectedOntologiesListDomainId?: string | null;
  onSelectOntologiesList?: (domainId: string) => void;
  selectedToolsListDomainId?: string | null;
  onSelectToolsList?: (domainId: string) => void;
  onDataRefresh?: () => void;
  showChatHistory?: boolean;
  onShowChatHistory?: () => void;
  onOpenAIAssistant?: (phase: 'create-domain' | 'create-workflow', context?: {
    accountId?: string;
    projectId?: string;
    projectName?: string;
    domainId?: string;
    domainName?: string;
  }) => void;
}

export function Sidebar({ accounts, canCreateDomain = true, selectedWorkflowId, onSelectWorkflow, selectedArtifactId, onSelectArtifact, selectedDomainId, onSelectDomain, selectedProjectId, onSelectProject, selectedArtifactsListDomainId, onSelectArtifactsList, selectedOntologyId, onSelectOntology, selectedOntologiesListDomainId, onSelectOntologiesList, selectedToolsListDomainId, onSelectToolsList, onDataRefresh, showChatHistory, onShowChatHistory, onOpenAIAssistant }: SidebarProps) {
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(() => {
    const saved = localStorage.getItem('sidebar-mode');
    return (saved as SidebarMode) || 'config';
  });
  const [expandedAccounts, setExpandedAccounts] = useState<Set<string>>(() => new Set(accounts.map(a => a.id)));
  const [expandedDomains, setExpandedDomains] = useState<Set<string>>(new Set());
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set());
  const [showDomainAssistant, setShowDomainAssistant] = useState(false);
  const [showWorkflowAssistant, setShowWorkflowAssistant] = useState(false);
  const [selectedAccountForDomain, setSelectedAccountForDomain] = useState<string | null>(null);
  const [selectedProjectForWorkflow, setSelectedProjectForWorkflow] = useState<{
    id: string;
    name: string;
    domainId?: string;
    domainName: string;
  } | null>(null);
  const [selectedAccountForWorkflow, setSelectedAccountForWorkflow] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [showPartnerInstructions, setShowPartnerInstructions] = useState(false);
  const [showManualDomainDialog, setShowManualDomainDialog] = useState(false);
  const [manualDomainName, setManualDomainName] = useState('');
  const [isCreatingManualDomain, setIsCreatingManualDomain] = useState(false);
  const [selectedAccountForProject, setSelectedAccountForProject] = useState<string | null>(null);
  const [selectedDomainForProject, setSelectedDomainForProject] = useState<string | undefined>(undefined);
  
  const showAccountLevel = accounts.length > 1;
  
  // All domains across all accounts
  const allDomains = accounts.flatMap(a => a.domains);

  // Check if user has any real domains (not just project invitations)
  const realAccounts = accounts.filter(a => !a.id.startsWith('__member_') && a.id !== '__subscriptions__');
  const hasRealDomains = realAccounts.some(a => a.domains.length > 0);
  const showConfigMode = hasRealDomains || canCreateDomain;
  
  // Prepare available domains for workflow assistant
  const availableDomainsForWorkflow = allDomains.map(d => ({
    id: d.id,
    name: d.name,
    artifactsCount: d.artifactRepository?.length || 0,
  }));
  const { user, signOut, isAdmin } = useAuth();

  // Determine logo color based on role
  const isActivePartner = accounts.some(a => a.isPartner && a.partnerStatus === 'active');
  const logoColorClass = isAdmin
    ? 'text-[hsl(345,70%,40%)]'       // бордовый для супер-админа
    : isActivePartner
    ? 'text-[hsl(270,60%,60%)]'       // сиреневый для партнёра
    : 'text-primary';                  // стандартный для остальных
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();

  // Fetch user token balance
  const { data: userBalance } = useQuery({
    queryKey: ['user-balance', user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from('user_balances')
        .select('token_balance')
        .eq('user_id', user!.id)
        .single();
      return data?.token_balance ?? 0;
    },
    enabled: !!user?.id,
  });
  
  const toggleAccount = (accountId: string) => {
    setExpandedAccounts(prev => {
      const next = new Set(prev);
      if (next.has(accountId)) {
        next.delete(accountId);
      } else {
        next.add(accountId);
      }
      return next;
    });
  };

  const handleAddWorkflow = (projectId: string, projectName: string, domainId: string, domainName: string) => {
    if (onOpenAIAssistant) {
      onOpenAIAssistant('create-workflow', { projectId, projectName, domainId, domainName });
    } else {
      setSelectedProjectForWorkflow({ id: projectId, name: projectName, domainId, domainName });
      setShowWorkflowAssistant(true);
    }
  };

  // Force work mode if config mode is not available
  useEffect(() => {
    if (!showConfigMode && sidebarMode === 'config') {
      setSidebarMode('work');
    }
  }, [showConfigMode, sidebarMode]);

  // Save sidebar mode to localStorage
  useEffect(() => {
    localStorage.setItem('sidebar-mode', sidebarMode);
  }, [sidebarMode]);

  // Get all projects across all domains for work mode
  const allProjects = allDomains.flatMap(domain => 
    domain.projects.map(project => ({ ...project, domainId: domain.id, domainName: domain.name }))
  );

  const toggleDomain = (domainId: string) => {
    setExpandedDomains(prev => {
      const next = new Set(prev);
      if (next.has(domainId)) {
        next.delete(domainId);
      } else {
        next.add(domainId);
      }
      return next;
    });
  };

  const toggleProject = (projectId: string) => {
    setExpandedProjects(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) {
        next.delete(projectId);
      } else {
        next.add(projectId);
      }
      return next;
    });
  };

  const toggleSection = (sectionKey: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      if (next.has(sectionKey)) {
        next.delete(sectionKey);
      } else {
        next.add(sectionKey);
      }
      return next;
    });
  };

  return (
    <aside className="w-64 h-full bg-sidebar border-r border-sidebar-border flex flex-col">
      {/* Logo */}
      <div className="p-4 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <Network className={cn("w-7 h-7 shrink-0", logoColorClass)} strokeWidth={2.2} />
          <div>
            <h1 className={cn("font-semibold", logoColorClass)}>OG.AI</h1>
            <p className="text-xs text-muted-foreground">Ассистент эксперта</p>
          </div>
        </div>
      </div>

      {/* Mode Toggle */}
      {showConfigMode ? (
      <div className="px-3 py-3 border-b border-sidebar-border">
        <div className="flex items-center justify-between bg-muted rounded-lg p-1">
          <button
            onClick={() => setSidebarMode('config')}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-md text-xs font-medium transition-all",
              sidebarMode === 'config'
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Знания</span>
          </button>
          <button
            onClick={() => setSidebarMode('work')}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-md text-xs font-medium transition-all",
              sidebarMode === 'work'
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <WorkflowIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Проекты</span>
          </button>
        </div>
      </div>
      ) : null}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto scrollbar-thin p-2">
        {/* Config Mode - show domains with Artifacts, Ontologies, Tools only */}
        {sidebarMode === 'config' ? (
          <>
            {accounts
              .filter(a => {
                const hasContent = a.domains.length > 0;
                // Show empty accounts for global admins, partner admins, or any account admin
                return hasContent || isAdmin || a.userRole === 'admin';
              })
              .map((account) => (
              <AccountWrapper
                key={account.id}
                account={account}
                showAccountLevel={showAccountLevel}
                isExpanded={expandedAccounts.has(account.id)}
                onToggle={() => toggleAccount(account.id)}
              >
                {account.domains.map((domain) => (
                  <DomainItemConfig
                    key={domain.id}
                    domain={domain}
                    isExpanded={expandedDomains.has(domain.id)}
                    onToggle={() => toggleDomain(domain.id)}
                    expandedSections={expandedSections}
                    onToggleSection={toggleSection}
                    selectedArtifactId={selectedArtifactId}
                    onSelectArtifact={onSelectArtifact}
                    selectedOntologyId={selectedOntologyId}
                    onSelectOntology={(ontologyId) => onSelectOntology?.(ontologyId, domain.id)}
                    isSelected={selectedDomainId === domain.id}
                    onSelectDomain={() => onSelectDomain?.(domain.id)}
                    isArtifactsListSelected={selectedArtifactsListDomainId === domain.id}
                    onSelectArtifactsList={() => onSelectArtifactsList?.(domain.id)}
                    isOntologiesListSelected={selectedOntologiesListDomainId === domain.id}
                    onSelectOntologiesList={() => onSelectOntologiesList?.(domain.id)}
                    isToolsListSelected={selectedToolsListDomainId === domain.id}
                    onSelectToolsList={() => onSelectToolsList?.(domain.id)}
                  />
                ))}
                
              </AccountWrapper>
            ))}
          </>
        ) : (
          /* Work Mode - show domains with Projects */
          <>
            {accounts
              .filter(a => {
                const isVirtual = a.id.startsWith('__member_') || a.id === '__subscriptions__';
                if (isVirtual) return true;
                // Hide empty personal accounts for non-admin/non-partner users
                const hasContent = a.domains.some(d => d.projects.length > 0);
                return hasContent || isAdmin || a.userRole === 'admin';
              })
              .map((account) => (
                <AccountWrapper
                  key={account.id}
                  account={account}
                  showAccountLevel={showAccountLevel}
                  isExpanded={expandedAccounts.has(account.id)}
                  onToggle={() => toggleAccount(account.id)}
                >
                  {account.id.startsWith('__member_') ? (
                    /* Member projects: skip domain level, show projects directly */
                    account.domains.flatMap(domain =>
                      domain.projects.map(project => (
                        <ProjectItem
                          key={project.id}
                          project={project}
                          isExpanded={expandedProjects.has(project.id)}
                          onToggle={() => toggleProject(project.id)}
                          selectedWorkflowId={selectedWorkflowId}
                          onSelectWorkflow={onSelectWorkflow}
                          isSelected={selectedProjectId === project.id}
                          onSelectProject={() => onSelectProject?.(project.id)}
                        />
                      ))
                    )
                  ) : (
                    account.domains.map((domain) => (
                      <DomainItemWork
                        key={domain.id}
                        domain={domain}
                        isExpanded={expandedDomains.has(domain.id)}
                        onToggle={() => toggleDomain(domain.id)}
                        expandedProjects={expandedProjects}
                        onToggleProject={toggleProject}
                        expandedSections={expandedSections}
                        onToggleSection={toggleSection}
                        selectedWorkflowId={selectedWorkflowId}
                        onSelectWorkflow={onSelectWorkflow}
                        isSelected={selectedDomainId === domain.id}
                        onSelectDomain={() => onSelectDomain?.(domain.id)}
                        selectedProjectId={selectedProjectId}
                        onSelectProject={(projectId) => onSelectProject?.(projectId)}
                        onAddProject={() => {
                          setSelectedAccountForProject(account.id);
                          setSelectedDomainForProject(domain.id);
                          setShowCreateProject(true);
                        }}
                      />
                    ))
                  )}
                  
                </AccountWrapper>
              ))}
          </>
        )}
      </nav>


      {/* Add button */}
      <div className="px-3 pb-2">
        {sidebarMode === 'config' ? (
          canCreateDomain ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors border border-dashed border-border">
                  <Plus className="w-4 h-4" />
                  <span>Добавить</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-56">
                <DropdownMenuLabel>Создать Область Знаний</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => {
                  setSelectedAccountForDomain(accounts[0]?.id || null);
                  setManualDomainName('');
                  setShowManualDomainDialog(true);
                }}>
                  <PenLine className="w-4 h-4 mr-2" />
                  Указать вручную
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => {
                  if (onOpenAIAssistant) {
                    onOpenAIAssistant('create-domain', { accountId: accounts[0]?.id });
                  } else {
                    setSelectedAccountForDomain(accounts[0]?.id || null);
                    setShowDomainAssistant(true);
                  }
                }}>
                  <Bot className="w-4 h-4 mr-2" />
                  С помощью AI агента
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null
        ) : allDomains.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors border border-dashed border-border">
                <Plus className="w-4 h-4" />
                <span>Добавить</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-48">
              <DropdownMenuItem onClick={() => {
                setSelectedAccountForProject(accounts[0]?.id || null);
                setSelectedDomainForProject(undefined);
                setShowCreateProject(true);
              }}>
                <FolderOpen className="w-4 h-4 mr-2" />
                Проект
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => {
                if (onOpenAIAssistant) {
                  const allProjs = accounts.flatMap(a => a.domains.flatMap(d => d.projects.map(p => ({ ...p, domainId: d.id, domainName: d.name }))));
                  const firstProject = allProjs[0];
                  onOpenAIAssistant('create-workflow', {
                    projectId: firstProject?.id || 'auto',
                    projectName: firstProject?.name || 'Авто',
                    domainId: firstProject?.domainId,
                    domainName: firstProject?.domainName || '',
                  });
                } else {
                  const allProjs = accounts.flatMap(a => a.domains.flatMap(d => d.projects.map(p => ({ ...p, domainName: d.name }))));
                  const firstProject = allProjs[0];
                  setSelectedAccountForWorkflow(accounts[0]?.id || null);
                  setSelectedProjectForWorkflow({
                    id: firstProject?.id || 'auto',
                    name: firstProject?.name || 'Авто',
                    domainId: firstProject?.domainId,
                    domainName: firstProject?.domainName || ''
                  });
                  setShowWorkflowAssistant(true);
                }
              }}>
                <WorkflowIcon className="w-4 h-4 mr-2" />
                Рабочий процесс
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      {/* Domain Creation Assistant */}
      <CreateDomainAssistant
        open={showDomainAssistant}
        onOpenChange={setShowDomainAssistant}
        accountId={selectedAccountForDomain || accounts[0]?.id || ''}
        onDomainCreated={() => onDataRefresh?.()}
      />

      {/* Manual Domain Creation Dialog */}
      <Dialog open={showManualDomainDialog} onOpenChange={setShowManualDomainDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Новая область знаний</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            {accounts.length > 1 && (
              <div className="space-y-2">
                <Label>Организация</Label>
                <Select
                  value={selectedAccountForDomain || ''}
                  onValueChange={(value) => setSelectedAccountForDomain(value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Выберите организацию" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              {accounts.length > 1 && <Label>Название</Label>}
              <Input
                placeholder="Название области знаний"
              value={manualDomainName}
              onChange={(e) => setManualDomainName(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === 'Enter' && manualDomainName.trim() && !isCreatingManualDomain) {
                  setIsCreatingManualDomain(true);
                  try {
                    const { error } = await supabase.from('domains').insert({
                      name: manualDomainName.trim(),
                      account_id: selectedAccountForDomain || accounts[0]?.id || '',
                    });
                    if (error) throw error;
                    toast.success('Область знаний создана');
                    setShowManualDomainDialog(false);
                    onDataRefresh?.();
                  } catch (err: any) {
                    toast.error(err.message || 'Ошибка создания');
                  } finally {
                    setIsCreatingManualDomain(false);
                  }
                }
              }}
              autoFocus
            />
            </div>
            <Button
              className="w-full"
              disabled={!manualDomainName.trim() || isCreatingManualDomain}
              onClick={async () => {
                setIsCreatingManualDomain(true);
                try {
                  const { error } = await supabase.from('domains').insert({
                    name: manualDomainName.trim(),
                    account_id: selectedAccountForDomain || accounts[0]?.id || '',
                  });
                  if (error) throw error;
                  toast.success('Область знаний создана');
                  setShowManualDomainDialog(false);
                  onDataRefresh?.();
                } catch (err: any) {
                  toast.error(err.message || 'Ошибка создания');
                } finally {
                  setIsCreatingManualDomain(false);
                }
              }}
            >
              {isCreatingManualDomain ? 'Создаём...' : 'Создать'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Workflow Creation Assistant */}
      {selectedProjectForWorkflow && (
        <CreateWorkflowAssistant
          open={showWorkflowAssistant}
          onOpenChange={(open) => {
            setShowWorkflowAssistant(open);
            if (!open) {
              setSelectedProjectForWorkflow(null);
              setSelectedAccountForWorkflow(null);
            }
          }}
          projectId={selectedProjectForWorkflow.id}
          projectName={selectedProjectForWorkflow.name}
          domainId={selectedProjectForWorkflow.domainId}
          domainName={selectedProjectForWorkflow.domainName}
          availableDomains={!selectedProjectForWorkflow.domainId ? availableDomainsForWorkflow.filter(d => {
            if (!selectedAccountForWorkflow) return true;
            const account = accounts.find(a => a.id === selectedAccountForWorkflow);
            return account?.domains.some(ad => ad.id === d.id) ?? true;
          }) : undefined}
          onWorkflowCreated={() => onDataRefresh?.()}
        />
      )}
      {/* Footer - User */}
      <div className="p-4 border-t border-sidebar-border">
        {user && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="w-full flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-sidebar-accent transition-colors">
                <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                  <span className="text-xs font-medium text-primary">
                    {user.email?.charAt(0).toUpperCase()}
                  </span>
                </div>
                <span className="text-xs text-sidebar-foreground truncate flex-1 text-left">
                  {user.email}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-56">
              {!showAccountLevel && accounts[0] && (
                <>
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Building2 className="w-3.5 h-3.5" />
                      <span className="truncate">{accounts[0].name}</span>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuLabel className="font-normal">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Coins className="w-3.5 h-3.5" />
                  <span>Баланс: <span className="font-medium text-foreground">{(userBalance ?? 0).toLocaleString()}</span> токенов</span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {(() => {
                const partnerAccount = accounts.find(a => a.isPartner && a.partnerStatus === 'active');
                if (!partnerAccount) return null;
                const referralCode = partnerAccount.id.slice(0, 8).toUpperCase();
                const referralLink = `${window.location.origin}/auth?ref=${referralCode}`;
                return (
                  <>
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Партнёрская ссылка</span>
                      </div>
                    </DropdownMenuLabel>
                    <div className="px-2 py-1.5">
                      <div className="flex items-center gap-1.5 bg-muted rounded-md p-1.5">
                        <code className="text-[10px] text-foreground flex-1 truncate">{referralCode}</code>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard.writeText(referralLink);
                            toast.success('Ссылка скопирована');
                          }}
                          className="p-1 rounded hover:bg-background transition-colors shrink-0"
                          title="Копировать ссылку"
                        >
                          <Copy className="w-3 h-3 text-muted-foreground" />
                        </button>
                      </div>
                    </div>
                    <DropdownMenuSeparator />
                  </>
                );
              })()}
              {accounts.some(a => a.isPartner && a.partnerStatus === 'active') && (
                <DropdownMenuItem onClick={() => setShowPartnerInstructions(true)}>
                  <BookOpen className="w-4 h-4 mr-2" />
                  Инструкция для партнёров
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setShowChangePassword(true)}>
                <KeyRound className="w-4 h-4 mr-2" />
                Смена пароля
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/admin')}>
                <Settings className="w-4 h-4 mr-2" />
                Настройки
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="font-normal">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Sun className="w-3.5 h-3.5" />
                  <span>Тема оформления</span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setTheme('light')}>
                <Sun className="w-4 h-4 mr-2" />
                Светлая
                {theme === 'light' && <span className="ml-auto text-xs text-primary">✓</span>}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme('dark')}>
                <Moon className="w-4 h-4 mr-2" />
                Тёмная
                {theme === 'dark' && <span className="ml-auto text-xs text-primary">✓</span>}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut} className="text-destructive focus:text-destructive">
                <LogOut className="w-4 h-4 mr-2" />
                Выйти
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <ChangePasswordDialog open={showChangePassword} onOpenChange={setShowChangePassword} />
      <CreateProjectDialog
        open={showCreateProject}
        onOpenChange={setShowCreateProject}
        domains={allDomains.filter(d => {
          if (!selectedAccountForProject) return true;
          const account = accounts.find(a => a.id === selectedAccountForProject);
          return account?.domains.some(ad => ad.id === d.id) ?? true;
        }).map(d => ({ id: d.id, name: d.name }))}
        defaultDomainId={selectedDomainForProject}
        onProjectCreated={() => onDataRefresh?.()}
      />

      <Dialog open={showPartnerInstructions} onOpenChange={setShowPartnerInstructions}>
        <DialogContent className="max-w-3xl max-h-[85vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              Инструкция для партнёров
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[70vh] pr-4">
            <PartnerInstructions compact />
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

// Account wrapper - shows account-level grouping when multiple accounts
interface AccountWrapperProps {
  account: Account;
  showAccountLevel: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

function AccountWrapper({ account, showAccountLevel, isExpanded, onToggle, children }: AccountWrapperProps) {
  if (!showAccountLevel) {
    return <>{children}</>;
  }

  return (
    <div className="mb-2">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-2 py-2 rounded-lg text-sm text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        )}
        <Building2 className="w-4 h-4 text-primary" />
        <span className="font-semibold text-left truncate flex-1">{account.name}</span>
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="ml-3 pl-2 border-l border-sidebar-border">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


interface DomainItemProps {
  domain: Domain;
  isExpanded: boolean;
  onToggle: () => void;
  expandedProjects: Set<string>;
  onToggleProject: (projectId: string) => void;
  expandedSections: Set<string>;
  onToggleSection: (sectionKey: string) => void;
  selectedWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string) => void;
  selectedArtifactId?: string | null;
  onSelectArtifact?: (artifactId: string) => void;
  isSelected?: boolean;
  onSelectDomain?: () => void;
  selectedProjectId?: string | null;
  onSelectProject?: (projectId: string) => void;
  isArtifactsListSelected?: boolean;
  onSelectArtifactsList?: () => void;
}

function DomainItem({ 
  domain, 
  isExpanded, 
  onToggle, 
  expandedProjects, 
  onToggleProject,
  expandedSections,
  onToggleSection,
  selectedWorkflowId, 
  onSelectWorkflow,
  selectedArtifactId,
  onSelectArtifact,
  isSelected,
  onSelectDomain,
  selectedProjectId,
  onSelectProject,
  isArtifactsListSelected,
  onSelectArtifactsList
}: DomainItemProps) {
  const { isAdmin } = useAuth();
  const totalWorkflows = domain.projects.reduce((sum, p) => sum + p.workflows.length, 0);

  const handleDomainClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.chevron-area')) {
      onToggle();
    } else {
      onSelectDomain?.();
      onToggle();
    }
  };
  
  
  return (
    <div className="mb-1">
      <button
        onClick={handleDomainClick}
        className={cn(
          "w-full flex items-center gap-2 px-2 py-2 rounded-lg text-sm transition-colors duration-150",
          isSelected
            ? "bg-primary/10 text-primary border border-primary/20"
            : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
        )}
      >
        <span className="chevron-area" onClick={(e) => { e.stopPropagation(); onToggle(); }}>
          {isExpanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          )}
        </span>
        {isExpanded ? (
          <BookOpenCheck className={cn("w-4 h-4", isSelected ? "text-primary" : "text-primary")} />
        ) : (
          <BookOpen className={cn("w-4 h-4", isSelected ? "text-primary" : "text-muted-foreground")} />
        )}
        <span className={cn("font-medium text-left truncate flex-1", isSelected && "text-primary")}>{domain.name}</span>
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="ml-4 pl-2 border-l border-sidebar-border">
              {/* Projects Section */}
              <CollapsibleSection
                title="Проекты"
                icon={<FileBox className="w-4 h-4 text-muted-foreground" />}
                count={domain.projects.length}
                isExpanded={expandedSections.has(`projects-${domain.id}`)}
                onToggle={() => onToggleSection(`projects-${domain.id}`)}
              >
                {domain.projects.map((project) => (
                  <ProjectItem
                    key={project.id}
                    project={project}
                    isExpanded={expandedProjects.has(project.id)}
                    onToggle={() => onToggleProject(project.id)}
                    selectedWorkflowId={selectedWorkflowId}
                    onSelectWorkflow={onSelectWorkflow}
                    isSelected={selectedProjectId === project.id}
                    onSelectProject={() => onSelectProject?.(project.id)}
                  />
                ))}
              </CollapsibleSection>

              {/* Documents Section */}
              <CollapsibleSection
                title="Шаблоны"
                icon={<Database className="w-4 h-4 text-accent-foreground" />}
                count={domain.artifactRepository.length}
                isExpanded={expandedSections.has(`artifacts-${domain.id}`)}
                onToggle={() => onToggleSection(`artifacts-${domain.id}`)}
              >
                {domain.artifactRepository.map((artifact) => (
                  <ArtifactItem
                    key={artifact.id}
                    artifact={artifact}
                    isSelected={selectedArtifactId === artifact.id}
                    onSelect={() => onSelectArtifact?.(artifact.id)}
                  />
                ))}
              </CollapsibleSection>

              {/* Expert Lenses Section */}
              <CollapsibleSection
                title="Лупы экспертов"
                icon={<ScanSearch className="w-4 h-4 text-primary" />}
                count={domain.ontologies?.length || 0}
                isExpanded={expandedSections.has(`ontologies-${domain.id}`)}
                onToggle={() => onToggleSection(`ontologies-${domain.id}`)}
                alwaysShow
              >
                {(domain.ontologies || []).map((ontology) => (
                  <OntologyItem
                    key={ontology.id}
                    ontology={ontology}
                  />
                ))}
              </CollapsibleSection>

              {/* Tools Section - super-admin only */}
              {isAdmin && (
                <CollapsibleSection
                  title="Инструменты"
                  icon={<Wrench className="w-4 h-4 text-muted-foreground" />}
                  count={domain.tools?.length || 0}
                  isExpanded={expandedSections.has(`tools-${domain.id}`)}
                  onToggle={() => onToggleSection(`tools-${domain.id}`)}
                >
                  {(domain.tools || []).map((tool) => (
                    <div
                      key={tool.id}
                      className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground rounded-md"
                    >
                      <Wrench className="w-3 h-3 shrink-0" />
                      <span className="truncate">{tool.name}</span>
                    </div>
                  ))}
                </CollapsibleSection>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Domain item for Config mode - only shows Artifacts, Ontologies, Tools
interface DomainItemConfigProps {
  domain: Domain;
  isExpanded: boolean;
  onToggle: () => void;
  expandedSections: Set<string>;
  onToggleSection: (sectionKey: string) => void;
  selectedArtifactId?: string | null;
  onSelectArtifact?: (artifactId: string) => void;
  selectedOntologyId?: string | null;
  onSelectOntology?: (ontologyId: string) => void;
  isSelected?: boolean;
  onSelectDomain?: () => void;
  isArtifactsListSelected?: boolean;
  onSelectArtifactsList?: () => void;
  isOntologiesListSelected?: boolean;
  onSelectOntologiesList?: () => void;
  isToolsListSelected?: boolean;
  onSelectToolsList?: () => void;
}

function DomainItemConfig({ 
  domain, 
  isExpanded, 
  onToggle, 
  expandedSections,
  onToggleSection,
  selectedArtifactId,
  onSelectArtifact,
  selectedOntologyId,
  onSelectOntology,
  isSelected,
  onSelectDomain,
  isArtifactsListSelected,
  onSelectArtifactsList,
  isOntologiesListSelected,
  onSelectOntologiesList,
  isToolsListSelected,
  onSelectToolsList
}: DomainItemConfigProps) {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(domain.name);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const renameMutation = useMutation({
    mutationFn: async (newName: string) => {
      const { error } = await supabase
        .from('domains')
        .update({ name: newName })
        .eq('id', domain.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-domains'] });
      queryClient.invalidateQueries({ queryKey: ['domain-detail', domain.id] });
      toast.success('Область знаний переименована');
      setIsRenaming(false);
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
      setRenameValue(domain.name);
      setIsRenaming(false);
    },
  });

  const handleStartRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRenameValue(domain.name);
    setIsRenaming(true);
    setTimeout(() => renameInputRef.current?.select(), 0);
  };

  const handleRenameSubmit = () => {
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === domain.name) {
      setIsRenaming(false);
      setRenameValue(domain.name);
      return;
    }
    renameMutation.mutate(trimmed);
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleRenameSubmit();
    if (e.key === 'Escape') { setIsRenaming(false); setRenameValue(domain.name); }
  };

  const handleDomainClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.chevron-area')) {
      onToggle();
    } else {
      onSelectDomain?.();
      onToggle();
    }
  };

  return (
    <div className="mb-1">
      <div className="group flex items-center">
        <button
          onClick={handleDomainClick}
          onDoubleClick={handleStartRename}
          className={cn(
            "flex-1 min-w-0 flex items-center gap-2 px-2 py-2 rounded-lg text-sm transition-colors duration-150",
            isSelected
              ? "bg-primary/10 text-primary border border-primary/20"
              : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
          )}
        >
          <span className="chevron-area" onClick={(e) => { e.stopPropagation(); onToggle(); }}>
            {isExpanded ? (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            )}
          </span>
          {isExpanded ? (
            <BookOpenCheck className={cn("w-4 h-4", isSelected ? "text-primary" : "text-primary")} />
          ) : (
            <BookOpen className={cn("w-4 h-4", isSelected ? "text-primary" : "text-muted-foreground")} />
          )}
          {isRenaming ? (
            <input
              ref={renameInputRef}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={handleRenameSubmit}
              onKeyDown={handleRenameKeyDown}
              onClick={(e) => e.stopPropagation()}
              className="flex-1 min-w-0 bg-background border border-input rounded px-1.5 py-0.5 text-sm font-medium outline-none focus:ring-1 focus:ring-ring"
              autoFocus
            />
          ) : (
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className={cn(
                "font-medium text-left truncate",
                isSelected && "text-primary",
                !isSelected && domain.status === 'published' && "text-primary/80"
              )}>{domain.name}</span>
              {domain.status === 'published' && (
                <Globe className="w-3 h-3 text-primary/60 shrink-0" />
              )}
            </div>
          )}
        </button>
        {!isRenaming && (
          <button
            onClick={handleStartRename}
            className="shrink-0 opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-sidebar-accent transition-all text-muted-foreground hover:text-foreground"
            title="Переименовать"
          >
            <Pencil className="w-3 h-3" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="ml-4 pl-2 border-l border-sidebar-border">
              {/* Documents Section - icon toggles tree, title opens list panel */}
              <CollapsibleSection
                title="Шаблоны"
                icon={<Database className="w-4 h-4 text-accent-foreground" />}
                count={domain.artifactRepository.length}
                isExpanded={expandedSections.has(`artifacts-${domain.id}`)}
                onToggle={() => onToggleSection(`artifacts-${domain.id}`)}
                onTitleClick={() => onSelectArtifactsList?.()}
                alwaysShow
              >
                {domain.artifactRepository.map((artifact) => (
                  <ArtifactItem
                    key={artifact.id}
                    artifact={artifact}
                    isSelected={selectedArtifactId === artifact.id}
                    onSelect={() => onSelectArtifact?.(artifact.id)}
                  />
                ))}
              </CollapsibleSection>

              {/* Expert Lenses Section - icon toggles tree, title opens list panel */}
              <CollapsibleSection
                title="Лупы экспертов"
                icon={<ScanSearch className="w-4 h-4 text-primary" />}
                count={domain.ontologies?.length || 0}
                isExpanded={expandedSections.has(`ontologies-${domain.id}`)}
                onToggle={() => onToggleSection(`ontologies-${domain.id}`)}
                onTitleClick={() => onSelectOntologiesList?.()}
                alwaysShow
              >
                {(domain.ontologies || []).map((ontology) => (
                  <OntologyItem
                    key={ontology.id}
                    ontology={ontology}
                    isSelected={selectedOntologyId === ontology.id}
                    onSelect={() => onSelectOntology?.(ontology.id)}
                  />
                ))}
              </CollapsibleSection>

              {/* Tools Section - super-admin only */}
              {isAdmin && (
                <CollapsibleSection
                  title="Инструменты"
                  icon={<Wrench className="w-4 h-4 text-muted-foreground" />}
                  count={domain.tools?.length || 0}
                  isExpanded={expandedSections.has(`tools-${domain.id}`)}
                  onToggle={() => onToggleSection(`tools-${domain.id}`)}
                  onTitleClick={() => onSelectToolsList?.()}
                  alwaysShow
                >
                  {(domain.tools || []).map((tool) => (
                    <div
                      key={tool.id}
                      className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground rounded-md"
                    >
                      <Wrench className="w-3 h-3 shrink-0" />
                      <span className="truncate">{tool.name}</span>
                    </div>
                  ))}
                </CollapsibleSection>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Domain item for Work mode - shows Projects
interface DomainItemWorkProps {
  domain: Domain;
  isExpanded: boolean;
  onToggle: () => void;
  expandedProjects: Set<string>;
  onToggleProject: (projectId: string) => void;
  expandedSections: Set<string>;
  onToggleSection: (sectionKey: string) => void;
  selectedWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string) => void;
  isSelected?: boolean;
  onSelectDomain?: () => void;
  selectedProjectId?: string | null;
  onSelectProject?: (projectId: string) => void;
  onAddProject?: () => void;
}

function DomainItemWork({ 
  domain, 
  isExpanded, 
  onToggle, 
  expandedProjects, 
  onToggleProject,
  expandedSections,
  onToggleSection,
  selectedWorkflowId, 
  onSelectWorkflow,
  isSelected,
  onSelectDomain,
  selectedProjectId,
  onSelectProject,
  onAddProject
}: DomainItemWorkProps) {
  const queryClient = useQueryClient();
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(domain.name);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const renameMutation = useMutation({
    mutationFn: async (newName: string) => {
      const { error } = await supabase
        .from('domains')
        .update({ name: newName })
        .eq('id', domain.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-domains'] });
      queryClient.invalidateQueries({ queryKey: ['domain-detail', domain.id] });
      toast.success('Область знаний переименована');
      setIsRenaming(false);
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
      setRenameValue(domain.name);
      setIsRenaming(false);
    },
  });

  const handleStartRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRenameValue(domain.name);
    setIsRenaming(true);
    setTimeout(() => renameInputRef.current?.select(), 0);
  };

  const handleRenameSubmit = () => {
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === domain.name) {
      setIsRenaming(false);
      setRenameValue(domain.name);
      return;
    }
    renameMutation.mutate(trimmed);
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleRenameSubmit();
    if (e.key === 'Escape') { setIsRenaming(false); setRenameValue(domain.name); }
  };

  const handleDomainClick = () => {
    onToggle();
  };

  return (
    <div className="mb-1">
      <div className="group flex items-center">
        <button
          onClick={handleDomainClick}
          onDoubleClick={handleStartRename}
          className={cn(
            "flex-1 min-w-0 flex items-center gap-2 px-2 py-2 rounded-lg text-sm transition-colors duration-150",
            isSelected
              ? "bg-primary/10 text-primary border border-primary/20"
              : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
          )}
        >
          <span>
            {isExpanded ? (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            )}
          </span>
          {isExpanded ? (
            <BookOpenCheck className={cn("w-4 h-4", isSelected ? "text-primary" : "text-primary")} />
          ) : (
            <BookOpen className={cn("w-4 h-4", isSelected ? "text-primary" : "text-muted-foreground")} />
          )}
          {isRenaming ? (
            <input
              ref={renameInputRef}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={handleRenameSubmit}
              onKeyDown={handleRenameKeyDown}
              onClick={(e) => e.stopPropagation()}
              className="flex-1 min-w-0 bg-background border border-input rounded px-1.5 py-0.5 text-sm font-medium outline-none focus:ring-1 focus:ring-ring"
              autoFocus
            />
          ) : (
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className={cn(
                "font-medium text-left truncate",
                isSelected && "text-primary",
                !isSelected && domain.status === 'published' && "text-primary/80"
              )}>{domain.name}</span>
              {domain.status === 'published' && (
                <Globe className="w-3 h-3 text-primary/60 shrink-0" />
              )}
            </div>
          )}
        </button>
        <div className="flex items-center shrink-0">
          {!isRenaming && (
            <button
              onClick={handleStartRename}
              className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-sidebar-accent transition-all text-muted-foreground hover:text-foreground"
              title="Переименовать"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
          {onAddProject && !isRenaming && (
            <button
              onClick={(e) => { e.stopPropagation(); onAddProject(); }}
              className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-sidebar-accent transition-all text-muted-foreground hover:text-foreground"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="ml-4 pl-2 border-l border-sidebar-border">
              {domain.projects.map((project) => (
                <ProjectItem
                  key={project.id}
                  project={project}
                  isExpanded={expandedProjects.has(project.id)}
                  onToggle={() => onToggleProject(project.id)}
                  selectedWorkflowId={selectedWorkflowId}
                  onSelectWorkflow={onSelectWorkflow}
                  isSelected={selectedProjectId === project.id}
                  onSelectProject={() => onSelectProject?.(project.id)}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Collapsible section component for domain contents
interface CollapsibleSectionProps {
  title: string;
  icon: React.ReactNode;
  count: number;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  alwaysShow?: boolean;
  onAdd?: () => void;
  onTitleClick?: () => void;
}

function CollapsibleSection({ title, icon, count, isExpanded, onToggle, children, alwaysShow, onAdd, onTitleClick }: CollapsibleSectionProps) {
  if (count === 0 && !alwaysShow) return null;
  
  return (
    <div className="mb-0.5">
      <div className="flex items-center">
        <div className="flex-1 flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm transition-colors text-sidebar-foreground hover:bg-sidebar-accent">
          <button
            onClick={onToggle}
            className="flex items-center gap-1 hover:text-foreground"
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3 text-muted-foreground" />
            ) : (
              <ChevronRight className="w-3 h-3 text-muted-foreground" />
            )}
            {icon}
          </button>
          <button
            onClick={onTitleClick || onToggle}
            className={cn(
              "flex-1 text-left hover:text-foreground",
              onTitleClick && "hover:underline"
            )}
          >
            {title}
          </button>
          <span className="text-xs text-muted-foreground">{count}</span>
        </div>
        {onAdd && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAdd();
            }}
            className="p-1 rounded hover:bg-sidebar-accent text-muted-foreground hover:text-foreground transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="overflow-hidden"
          >
            <div className="ml-4 pl-2 border-l border-sidebar-border">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Ontology item component
interface OntologyItemProps {
  ontology: Ontology;
  isSelected?: boolean;
  onSelect?: () => void;
}

function OntologyItem({ ontology, isSelected, onSelect }: OntologyItemProps) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm transition-colors",
        isSelected
          ? "bg-primary/10 text-primary"
          : "text-sidebar-foreground hover:bg-sidebar-accent"
      )}
    >
      <ScanSearch className="w-4 h-4 shrink-0 text-primary" />
      <span className="truncate text-left flex-1">{ontology.name}</span>
    </button>
  );
}

// Tool item component
interface ToolItemProps {
  tool: DomainTool;
}

function ToolItem({ tool }: ToolItemProps) {
  return (
    <div className={cn(
      "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm text-sidebar-foreground",
      !tool.isEnabled && "opacity-50"
    )}>
      <Wrench className="w-4 h-4 shrink-0 text-accent-foreground" />
      <span className="truncate text-left flex-1">{tool.name}</span>
      {!tool.isEnabled && (
        <span className="text-xs text-muted-foreground">выкл</span>
      )}
    </div>
  );
}

interface ArtifactItemProps {
  artifact: Artifact;
  isSelected: boolean;
  onSelect: () => void;
}

function ArtifactItem({ artifact, isSelected, onSelect }: ArtifactItemProps) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm transition-colors duration-150",
        isSelected
          ? "bg-accent/20 text-accent-foreground border border-accent/30"
          : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
      )}
    >
      <FileText className={cn("w-4 h-4 shrink-0", isSelected ? "text-accent-foreground" : "text-muted-foreground")} />
      <span className={cn("truncate text-left flex-1", isSelected && "font-medium")}>{artifact.name}</span>
    </button>
  );
}

interface ProjectItemProps {
  project: Project;
  isExpanded: boolean;
  onToggle: () => void;
  selectedWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string) => void;
  isSelected?: boolean;
  onSelectProject?: () => void;
}

function ProjectItem({ project, isExpanded, onToggle, selectedWorkflowId, onSelectWorkflow, isSelected, onSelectProject }: ProjectItemProps) {
  const handleProjectClick = () => {
    onSelectProject?.();
  };

  return (
    <div className="mb-0.5">
      <button
        onClick={handleProjectClick}
        className={cn(
          "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm transition-colors duration-150",
          isSelected
            ? "bg-secondary/80 text-foreground border border-border"
            : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
        )}
      >
        <span className="chevron-area" onClick={(e) => { e.stopPropagation(); onToggle(); }}>
          {isExpanded ? (
            <ChevronDown className="w-3 h-3 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-3 h-3 text-muted-foreground" />
          )}
        </span>
        {isExpanded ? (
          <FolderOpen className={cn("w-4 h-4 shrink-0", isSelected ? "text-foreground" : "text-muted-foreground")} />
        ) : (
          <Folder className={cn("w-4 h-4 shrink-0", isSelected ? "text-foreground" : "text-muted-foreground")} />
        )}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className={cn(
            "text-left truncate",
            isSelected && "font-medium",
            !isSelected && project.isPublished && "text-primary/80"
          )}>{project.name}</span>
          {project.isPublished && (
            <Globe className="w-3 h-3 text-primary/60 shrink-0" />
          )}
        </div>
      </button>

      <AnimatePresence>
        {isExpanded && project.workflows.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="overflow-hidden"
          >
            <div className="ml-4 pl-2 border-l border-sidebar-border">
              {project.workflows.map((workflow) => (
                <WorkflowItem
                  key={workflow.id}
                  workflow={workflow}
                  isSelected={selectedWorkflowId === workflow.id}
                  onSelect={() => onSelectWorkflow(workflow.id)}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


interface WorkflowItemProps {
  workflow: Workflow;
  isSelected: boolean;
  onSelect: () => void;
}

function WorkflowItem({ workflow, isSelected, onSelect }: WorkflowItemProps) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm transition-colors duration-150",
        isSelected
          ? "bg-primary/10 text-primary border border-primary/20"
          : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
      )}
    >
      <WorkflowIcon className={cn("w-4 h-4 shrink-0", isSelected ? "text-primary" : "text-muted-foreground")} />
      <span className={cn("text-left truncate flex-1", isSelected && "font-medium")}>{workflow.name}</span>
    </button>
  );
}

// Compact mode - Project with workflows only (no domain nesting)
interface CompactProjectItemProps {
  project: Project & { domainId: string };
  domainName: string;
  isExpanded: boolean;
  onToggle: () => void;
  selectedWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string) => void;
  isSelected?: boolean;
  onSelectProject?: () => void;
}

// Compact mode - single workflow item (when project has only 1 workflow)
interface CompactSingleWorkflowItemProps {
  workflow: Workflow;
  domainName: string;
  isSelected: boolean;
  onSelect: () => void;
}

function CompactSingleWorkflowItem({ workflow, domainName, isSelected, onSelect }: CompactSingleWorkflowItemProps) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "w-full flex items-center gap-2 px-2 py-2 rounded-lg text-sm transition-colors duration-150 mb-0.5",
        isSelected
          ? "bg-primary/10 text-primary border border-primary/20"
          : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
      )}
    >
      <WorkflowIcon className={cn("w-4 h-4 shrink-0", isSelected ? "text-primary" : "text-muted-foreground")} />
      <div className="flex flex-col min-w-0 flex-1">
        <span className={cn("text-left truncate", isSelected && "font-medium")}>{workflow.name}</span>
        <span className="text-xs text-muted-foreground text-left truncate">{domainName}</span>
      </div>
    </button>
  );
}

function CompactProjectItem({ 
  project, 
  domainName,
  isExpanded, 
  onToggle, 
  selectedWorkflowId, 
  onSelectWorkflow, 
  isSelected, 
  onSelectProject 
}: CompactProjectItemProps) {
  const handleProjectClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.chevron-area')) {
      onToggle();
    } else {
      onSelectProject?.();
    }
  };

  return (
    <div className="mb-0.5">
      <button
        onClick={handleProjectClick}
        className={cn(
          "w-full flex items-center gap-2 px-2 py-2 rounded-lg text-sm transition-colors duration-150",
          isSelected
            ? "bg-secondary/80 text-foreground border border-border"
            : "text-sidebar-foreground hover:bg-sidebar-accent border border-transparent"
        )}
      >
        <span className="chevron-area" onClick={(e) => { e.stopPropagation(); onToggle(); }}>
          {isExpanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          )}
        </span>
        <FileBox className={cn("w-4 h-4 shrink-0", isSelected ? "text-foreground" : "text-muted-foreground")} />
        <div className="flex flex-col min-w-0 flex-1">
          <span className={cn("text-left truncate", isSelected && "font-medium")}>{project.name}</span>
          <span className="text-xs text-muted-foreground text-left truncate">{domainName}</span>
        </div>
      </button>

      <AnimatePresence>
        {isExpanded && project.workflows.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="overflow-hidden"
          >
            <div className="ml-4 pl-2 border-l border-sidebar-border">
              {project.workflows.map((workflow) => (
                <WorkflowItem
                  key={workflow.id}
                  workflow={workflow}
                  isSelected={selectedWorkflowId === workflow.id}
                  onSelect={() => onSelectWorkflow(workflow.id)}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
