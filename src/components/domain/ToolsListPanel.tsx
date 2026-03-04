import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ArrowLeft, Wrench, Loader2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DomainToolsManager } from '@/components/domain/DomainToolsManager';

interface ToolsListPanelProps {
  domainId: string;
  domainName: string;
  canEdit: boolean;
  onClose: () => void;
  onBackToDomain?: () => void;
}

export function ToolsListPanel({
  domainId,
  domainName,
  canEdit,
  onClose,
  onBackToDomain,
}: ToolsListPanelProps) {
  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBackToDomain && (
            <Button variant="ghost" size="icon" onClick={onBackToDomain}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
          )}
          <div>
            <p className="text-xs text-muted-foreground">{domainName}</p>
            <div className="flex items-center gap-2">
              <Wrench className="w-5 h-5 text-amber-500" />
              <h2 className="text-lg font-semibold">Инструменты</h2>
            </div>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4">
        <DomainToolsManager domainId={domainId} canEdit={canEdit} />
      </div>
    </div>
  );
}
