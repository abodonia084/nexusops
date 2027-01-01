import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { motion } from 'motion/react';
import { Lock, Mail, Eye, EyeOff, ArrowRight, AlertTriangle, Server, Shield } from 'lucide-react';
import { User } from '../types';
import { useAuthStore } from '../store/useAuthStore';

interface LoginPageProps {
  onLoginSuccess: (user: User) => void;
}

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username or email is required.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const login = useAuthStore((state) => state.login);
  const clearSession = useAuthStore((state) => state.clearSession);

  useEffect(() => {
    const { user, accessToken } = useAuthStore.getState();
    if (!user && accessToken) {
      clearSession();
    }
  }, [clearSession]);

  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<LoginFormValues>({
    defaultValues: { username: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setError(null);
    const parsed = loginSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid credentials.');
      return;
    }

    try {
      const user = await login(parsed.data.username, parsed.data.password);
      onLoginSuccess(user);
    } catch {
      setError('Sign-in failed. Check your credentials and try again.');
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-slate-950 p-4 sm:p-8">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage: 'radial-gradient(circle, #6366f1 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-indigo-600/10 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/50 shadow-2xl backdrop-blur-md lg:grid-cols-2"
      >
        <div className="hidden flex-col justify-between border-r border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 p-10 lg:flex">
          <div className="space-y-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-lg shadow-indigo-600/20">
                <Server className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-base font-semibold text-white">NexusOps</h1>
                <p className="text-xs text-slate-400">Infrastructure & deployment platform</p>
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-100">
                Operate your environments from one console.
              </h2>
              <p className="text-sm leading-relaxed text-slate-400">
                Manage servers, deployments, secrets, monitoring, and audit trails with role-based access
                controls across DEV, SIT, UAT, and PROD.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Shield className="h-4 w-4 text-indigo-400" />
            <span>Enterprise authentication with encrypted sessions</span>
          </div>
        </div>

        <div className="flex flex-col justify-center p-8 sm:p-10">
          <div className="mx-auto w-full max-w-md space-y-6">
            <div className="space-y-2 lg:hidden">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600">
                  <Server className="h-4 w-4 text-white" />
                </div>
                <span className="text-sm font-semibold text-white">NexusOps</span>
              </div>
            </div>

            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-slate-100">Sign in</h2>
              <p className="text-sm text-slate-400">Use your organization account to continue.</p>
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2.5 rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 text-sm text-rose-300"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Email or username
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    {...register('username')}
                    placeholder="you@company.com"
                    autoComplete="username"
                    disabled={isSubmitting}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2.5 pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    {...register('password')}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    disabled={isSubmitting}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2.5 pl-10 pr-11 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 transition hover:text-slate-300"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="group mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </button>
            </form>

            <p className="text-center text-xs text-slate-500">
              Access is provisioned by your platform administrator.
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
