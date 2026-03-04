import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Network, Mail, Lock, AlertCircle, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { z } from 'zod';

const emailSchema = z.string().email({ message: 'Введите корректный email' });
const passwordSchema = z.string().min(6, { message: 'Пароль должен содержать минимум 6 символов' });

export default function Auth() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const refCode = searchParams.get('ref');
  
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'login' | 'signup'>(refCode ? 'signup' : 'login');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState('');
  
  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  
  // Signup form
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistType, setWaitlistType] = useState('');
  const [waitlistComment, setWaitlistComment] = useState('');
  const [waitlistError, setWaitlistError] = useState('');
  const [waitlistSubmitted, setWaitlistSubmitted] = useState(false);

  // Check if already authenticated
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        navigate('/');
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        navigate('/');
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    // Validate
    try {
      emailSchema.parse(loginEmail);
      passwordSchema.parse(loginPassword);
    } catch (err) {
      if (err instanceof z.ZodError) {
        setLoginError(err.errors[0].message);
        return;
      }
    }

    setIsLoading(true);
    
    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword,
    });

    setIsLoading(false);

    if (error) {
      if (error.message.includes('Invalid login credentials')) {
        setLoginError('Неверный email или пароль');
      } else if (error.message.includes('Email not confirmed')) {
        setLoginError('Email не подтверждён. Проверьте почту.');
      } else {
        setLoginError(error.message);
      }
      return;
    }

  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');

    try {
      emailSchema.parse(resetEmail);
    } catch (err) {
      if (err instanceof z.ZodError) {
        setResetError(err.errors[0].message);
        return;
      }
    }

    setIsLoading(true);

    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    setIsLoading(false);

    if (error) {
      setResetError(error.message);
      return;
    }

    toast({
      title: 'Письмо отправлено',
      description: 'Проверьте почту для сброса пароля',
    });
    setShowResetPassword(false);
    setResetEmail('');
  };

  const handleWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaitlistError('');

    try {
      emailSchema.parse(waitlistEmail);
    } catch (err) {
      if (err instanceof z.ZodError) {
        setWaitlistError(err.errors[0].message);
        return;
      }
    }

    if (!waitlistType) {
      setWaitlistError('Выберите тип регистрации');
      return;
    }

    setIsLoading(true);

    const { error } = await supabase.from('waitlist').insert({
      email: waitlistEmail.trim(),
      registration_type: waitlistType,
      comment: waitlistComment.trim() || null,
    });

    setIsLoading(false);

    if (error) {
      setWaitlistError(error.message);
      return;
    }

    // Notify admins (fire-and-forget)
    supabase.functions.invoke('notify-waitlist', {
      body: {
        email: waitlistEmail.trim(),
        registration_type: waitlistType,
        comment: waitlistComment.trim() || null,
      },
    }).catch(() => {});

    setWaitlistSubmitted(true);
  };

  if (showResetPassword) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />
        </div>

        <Card className="w-full max-w-md relative z-10 shadow-xl border-border/50">
          <CardHeader className="text-center pb-2">
            <div className="flex justify-center mb-4">
              <div className="flex items-center gap-3">
                <Network className="w-10 h-10 text-primary" strokeWidth={2.2} />
                <span className="text-2xl font-semibold text-primary">OG.AI</span>
              </div>
            </div>
            <CardTitle className="text-2xl font-bold">Сброс пароля</CardTitle>
            <CardDescription>Введите email для получения ссылки на сброс пароля</CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="reset-email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="reset-email"
                    type="email"
                    placeholder="your@email.com"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="pl-10"
                    disabled={isLoading}
                  />
                </div>
              </div>

              {resetError && (
                <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{resetError}</span>
                </div>
              )}

              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Отправка...
                  </>
                ) : (
                  'Отправить ссылку'
                )}
              </Button>

              <button
                type="button"
                onClick={() => { setShowResetPassword(false); setResetError(''); }}
                className="w-full text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Вернуться к входу
              </button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      {/* Background effects */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />
      </div>

      <Card className="w-full max-w-md relative z-10 shadow-xl border-border/50">
        <CardHeader className="text-center pb-2">
          <div className="flex justify-center mb-4">
            <div className="flex items-center gap-3">
              <Network className="w-10 h-10 text-primary" strokeWidth={2.2} />
              <span className="text-2xl font-semibold text-primary">OG.AI</span>
            </div>
          </div>
          <CardDescription>
            {refCode ? (
              <>Регистрация по приглашению партнёра <span className="font-medium text-primary">{refCode}</span></>
            ) : (
              'AI-Ассистент эксперта который понимает'
            )}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'login' | 'signup')}>
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="login">Вход</TabsTrigger>
              <TabsTrigger value="signup">Wait list</TabsTrigger>
            </TabsList>

            <TabsContent value="login" className="space-y-4">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="your@email.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="pl-10"
                      disabled={isLoading}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="login-password">Пароль</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="login-password"
                      type="password"
                      placeholder="••••••••"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="pl-10"
                      disabled={isLoading}
                    />
                  </div>
                </div>

                {loginError && (
                  <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{loginError}</span>
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Вход...
                    </>
                  ) : (
                    'Войти'
                  )}
                </Button>

                <button
                  type="button"
                  onClick={() => { setShowResetPassword(true); setResetEmail(loginEmail); }}
                  className="w-full text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Забыли пароль?
                </button>
              </form>
            </TabsContent>

            <TabsContent value="signup" className="space-y-4">
              {waitlistSubmitted ? (
                <div className="text-center py-6 space-y-2">
                  <div className="text-2xl">✅</div>
                  <p className="font-medium text-foreground">Заявка отправлена!</p>
                  <p className="text-sm text-muted-foreground">Мы свяжемся с вами, когда откроем доступ.</p>
                </div>
              ) : (
                <form onSubmit={handleWaitlist} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="waitlist-email">Email *</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="waitlist-email"
                        type="email"
                        placeholder="your@email.com"
                        value={waitlistEmail}
                        onChange={(e) => setWaitlistEmail(e.target.value)}
                        className="pl-10"
                        disabled={isLoading}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Регистрация как *</Label>
                    <Select value={waitlistType} onValueChange={setWaitlistType} disabled={isLoading}>
                      <SelectTrigger>
                        <SelectValue placeholder="Выберите тип" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="legal_partner">Юрлицо (Партнёр)</SelectItem>
                        <SelectItem value="legal_user">Юрлицо (Пользователь)</SelectItem>
                        <SelectItem value="individual">Физлицо</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="waitlist-comment">Комментарий</Label>
                    <Textarea
                      id="waitlist-comment"
                      placeholder="Расскажите о себе или вашей компании..."
                      value={waitlistComment}
                      onChange={(e) => setWaitlistComment(e.target.value)}
                      rows={3}
                      maxLength={500}
                      disabled={isLoading}
                    />
                  </div>

                  {waitlistError && (
                    <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{waitlistError}</span>
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={isLoading}>
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Отправка...
                      </>
                    ) : (
                      'Записаться в Wait list'
                    )}
                  </Button>
                </form>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
