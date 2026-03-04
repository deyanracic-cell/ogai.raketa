import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

/**
 * Auto-activates referral code from user metadata on first login.
 * Calls the activate-referral edge function if referral_code is present.
 */
export function useReferralActivation() {
  const activated = useRef(false);

  useEffect(() => {
    const activate = async () => {
      if (activated.current) return;

      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return;

      const referralCode = session.user.user_metadata?.referral_code;
      if (!referralCode) return;

      activated.current = true;

      try {
        const { data, error } = await supabase.functions.invoke('activate-referral', {
          body: { referral_code: referralCode },
        });

        if (error) {
          console.error('Referral activation error:', error);
          return;
        }

        if (data?.subscribed > 0 || data?.copied_projects > 0) {
          const parts = [];
          if (data.subscribed > 0) parts.push(`${data.subscribed} ${data.subscribed === 1 ? 'область знаний' : 'областей знаний'}`);
          if (data.copied_projects > 0) parts.push(`${data.copied_projects} ${data.copied_projects === 1 ? 'проект' : 'проектов'}`);
          toast.success(`Подключено от партнёра: ${parts.join(', ')}`);
        }
      } catch (err) {
        console.error('Referral activation failed:', err);
      }
    };

    activate();
  }, []);
}
