import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { Save, ShieldCheck, ArrowRight, LogOut } from 'lucide-react';
import { PartnerInstructions } from '@/components/partner/PartnerInstructions';
import { ScrollArea } from '@/components/ui/scroll-area';

interface PartnerProfileFormProps {
  accountId: string;
  onComplete: () => void;
}

export function PartnerProfileForm({ accountId, onComplete }: PartnerProfileFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    legal_name: '',
    inn: '',
    description: '',
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!formData.legal_name.trim() || !formData.inn.trim()) {
        throw new Error('Заполните обязательные поля');
      }

      const referralCode = accountId.slice(0, 8).toUpperCase();

      const { error } = await supabase.from('partner_profiles').insert({
        account_id: accountId,
        legal_name: formData.legal_name.trim(),
        inn: formData.inn.trim(),
        description: formData.description.trim() || null,
        referral_code: referralCode,
      });
      if (error) throw error;

      const { error: updateError } = await supabase
        .from('accounts')
        .update({ partner_status: 'active' as const })
        .eq('id', accountId);
      if (updateError) throw updateError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-data-rpc'] });
      toast.success('Карточка партнёра сохранена');
      onComplete();
    },
    onError: (error) => {
      toast.error('Ошибка: ' + (error as Error).message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  // Step 1: Show instructions first
  if (!showForm) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  Добро пожаловать, партнёр!
                </CardTitle>
                <CardDescription className="mt-1">
                  Ознакомьтесь с инструкцией, затем заполните карточку партнёра
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground hover:text-foreground" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                Выйти
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <ScrollArea className="max-h-[55vh] pr-4">
              <PartnerInstructions compact />
            </ScrollArea>
            <Button className="w-full mt-4" onClick={() => setShowForm(true)}>
              Продолжить к заполнению карточки
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Step 2: Show form
  return (
    <Card className="max-w-lg mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          Карточка партнёра
        </CardTitle>
        <CardDescription>
          Заполните информацию о вашей организации для активации партнёрского статуса
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="legal_name">Название юрлица *</Label>
            <Input
              id="legal_name"
              value={formData.legal_name}
              onChange={(e) => setFormData((p) => ({ ...p, legal_name: e.target.value }))}
              placeholder="ООО «Компания»"
              required
              maxLength={200}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="inn">ИНН *</Label>
            <Input
              id="inn"
              value={formData.inn}
              onChange={(e) => setFormData((p) => ({ ...p, inn: e.target.value.replace(/\D/g, '') }))}
              placeholder="1234567890"
              required
              maxLength={12}
              minLength={10}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="partner_desc">Описание предметной области</Label>
            <Textarea
              id="partner_desc"
              value={formData.description}
              onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
              placeholder="Создание AI агентов в области..."
              rows={3}
              maxLength={1000}
            />
          </div>
          <Button type="submit" className="w-full" disabled={saveMutation.isPending}>
            <Save className="h-4 w-4 mr-2" />
            {saveMutation.isPending ? 'Сохранение...' : 'Сохранить и активировать'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
