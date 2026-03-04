import { useMemo } from 'react';
import { useAuth } from './useAuth';
import type { Account } from '@/types/workflow';

/**
 * Derives canEdit from already-loaded workspace data (no extra DB query).
 * A user can edit if they are a global admin OR an org admin for the workflow's account.
 */
export function useCanEditWorkflow(
  workflowId: string | null,
  accounts: Account[],
) {
  const { isAdmin: isGlobalAdmin } = useAuth();

  const canEdit = useMemo(() => {
    if (isGlobalAdmin) return true;
    if (!workflowId) return false;

    // Walk the hierarchy to find the workflow and check account role
    for (const account of accounts) {
      for (const domain of account.domains) {
        for (const project of domain.projects) {
          const found = project.workflows.some(w => w.id === workflowId);
          if (found) {
            return account.userRole === 'admin';
          }
        }
      }
    }
    return false;
  }, [workflowId, accounts, isGlobalAdmin]);

  return { canEdit };
}
