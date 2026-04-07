import { useState, useEffect } from 'react';
import { api, ApiError } from '../lib/api-client';
import { setAuth } from '../stores/auth';
import { resetRecovery } from '../lib/auth-recovery';
import { clearAuthCache } from '../lib/auth-state';

interface AuthFormProps {
  mode: 'login' | 'register';
}

/** Check URL params for session-expired redirect */
function useExpiredBanner(): [boolean, () => void] {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('expired') === 'true') {
      setShow(true);
      // Clean up URL param without reload
      params.delete('expired');
      const clean = params.toString();
      const newUrl = window.location.pathname + (clean ? '?' + clean : '');
      window.history.replaceState({}, '', newUrl);
    }
  }, []);
  return [show, () => setShow(false)];
}

// ─── Demo accounts for quick login ──────────────────────────────────────────
const DEMO_ACCOUNTS = [
  { email: 'demo@intellinvest.dev', password: 'DemoUser2026!secure', name: 'Demo User', icon: 'smart_toy', desc: 'Existing data & conversations', color: 'var(--color-primary)' },
  { email: 'alice@demo.intellinvest.dev', password: 'AliceDemo2026!', name: 'Alice Chen', icon: 'trending_up', desc: 'Growth investor · New user', color: 'var(--color-accent)' },
  { email: 'bob@demo.intellinvest.dev', password: 'BobDemo2026!', name: 'Bob Martinez', icon: 'shield', desc: 'Conservative saver · New user', color: 'var(--color-secondary)' },
  { email: 'charlie@demo.intellinvest.dev', password: 'CharlieDemo2026!', name: 'Charlie Wang', icon: 'speed', desc: 'Day trader · New user', color: 'var(--color-warning)' },
  { email: 'diana@demo.intellinvest.dev', password: 'DianaDemo2026!', name: 'Diana Kim', icon: 'eco', desc: 'ESG investor · New user', color: 'var(--color-accent)' },
  { email: 'evan@demo.intellinvest.dev', password: 'EvanDemo2026!', name: 'Evan Taylor', icon: 'savings', desc: 'Retirement planner · New user', color: 'var(--color-purple)' },
];

export default function AuthForm({ mode }: AuthFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingAccount, setLoadingAccount] = useState<string | null>(null);

  const isRegister = mode === 'register';
  const [showExpired, dismissExpired] = useExpiredBanner();

  function redirectAfterAuth() {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('redirect') ?? '/dashboard';
    const decoded = decodeURIComponent(raw);
    const safePath = /^\/[^/]/.test(decoded) ? decoded : '/dashboard';
    window.location.href = safePath;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isRegister) {
        const { user } = await api.auth.register(email, password, displayName);
        resetRecovery();
        clearAuthCache();
        setAuth(user);
      } else {
        const { user } = await api.auth.login(email, password);
        resetRecovery();
        clearAuthCache();
        setAuth(user);
      }
      redirectAfterAuth();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(isRegister ? 'Registration failed' : 'Login failed');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(account: typeof DEMO_ACCOUNTS[0]) {
    setError(null);
    setLoadingAccount(account.email);
    try {
      const { user } = await api.auth.login(account.email, account.password);
      resetRecovery();
      clearAuthCache();
      setAuth(user);
      redirectAfterAuth();
    } catch {
      setError(`Failed to login as ${account.name}`);
      setLoadingAccount(null);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[var(--color-surface-alt)] px-4 py-12">
      {/* Back to portal */}
      <a
        href="/"
        className="absolute top-5 left-5 flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:bg-[var(--color-surface)] transition-colors"
      >
        <span className="material-symbols-outlined text-lg">arrow_back</span>
        <span className="hidden sm:inline">Back</span>
      </a>

      <div className="w-full max-w-5xl flex flex-col lg:flex-row gap-8 lg:gap-12 items-start">

        {/* Left: Login form */}
        <div className="w-full lg:w-[420px] shrink-0">
          <div className="text-center lg:text-left mb-8">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] shadow-lg shadow-[var(--color-primary)]/20 mb-4">
              <span className="material-symbols-outlined text-2xl text-white">auto_awesome</span>
            </div>
            <h1 className="text-2xl font-bold text-[var(--color-heading)] tracking-tight">
              {isRegister ? 'Create your account' : 'Welcome to IntelliInvest'}
            </h1>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">
              {isRegister
                ? 'Start your AI-powered investment journey'
                : 'AI-powered investment advisory platform'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {showExpired && (
              <div role="status" className="rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/5 p-3 text-sm text-[var(--color-warning)] flex items-center gap-2">
                <span className="material-symbols-outlined text-sm">timer_off</span>
                <span className="flex-1">Session expired — please log in again</span>
                <button
                  type="button"
                  onClick={dismissExpired}
                  className="p-0.5 rounded hover:bg-[var(--color-warning)]/10 transition-colors"
                  aria-label="Dismiss"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>
            )}
            {error && (
              <div id="auth-form-error" role="alert" className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-3 text-sm text-[var(--color-danger)] flex items-center gap-2">
                <span className="material-symbols-outlined text-sm">error</span>
                {error}
              </div>
            )}

            {isRegister && (
              <div>
                <label htmlFor="display_name" className="mb-1.5 block text-sm font-medium text-[var(--color-text)]">
                  Display Name
                </label>
                <input
                  id="display_name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  aria-describedby={error ? 'auth-form-error' : undefined}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text)] outline-none transition-all focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
                  placeholder="John Doe"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[var(--color-text)]">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby={error ? 'auth-form-error' : undefined}
                className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text)] outline-none transition-all focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[var(--color-text)]">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={error ? 'auth-form-error' : undefined}
                className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-text)] outline-none transition-all focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
                placeholder={isRegister ? 'At least 12 characters' : 'Enter your password'}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center rounded-xl bg-[var(--color-primary)] px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 hover:shadow-lg hover:shadow-[var(--color-primary)]/25 disabled:opacity-50 active:scale-[0.98]"
            >
              {loading ? (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              ) : isRegister ? (
                'Create Account'
              ) : (
                'Sign In'
              )}
            </button>
          </form>

          <p className="text-center text-sm text-[var(--color-text-muted)] mt-6">
            {isRegister ? (
              <>
                Already have an account?{' '}
                <a href="/login" className="font-medium text-[var(--color-primary)] hover:underline">Sign in</a>
              </>
            ) : (
              <>
                Don&apos;t have an account?{' '}
                <a href="/register" className="font-medium text-[var(--color-primary)] hover:underline">Create one</a>
              </>
            )}
          </p>
        </div>

        {/* Right: Demo account quick login */}
        {!isRegister && (
          <div className="w-full lg:flex-1 lg:border-l lg:border-[var(--color-border)] lg:pl-12">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-[var(--color-heading)]">Quick Demo Login</h2>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">Select a demo account to explore IntelliInvest with different user profiles</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  onClick={() => handleDemoLogin(account)}
                  disabled={!!loadingAccount}
                  className="card-interactive group flex items-center gap-3 p-3.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-left transition-all hover:border-[var(--color-border-hover)]"
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-110"
                    style={{ background: `color-mix(in srgb, ${account.color} 12%, transparent)`, color: account.color }}
                  >
                    {loadingAccount === account.email ? (
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" />
                    ) : (
                      <span className="material-symbols-outlined text-lg">{account.icon}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--color-heading)] truncate">{account.name}</p>
                    <p className="text-[11px] text-[var(--color-text-faint)] truncate">{account.desc}</p>
                  </div>
                  <span className="material-symbols-outlined text-sm text-[var(--color-text-faint)] ml-auto opacity-0 group-hover:opacity-100 transition-opacity">arrow_forward</span>
                </button>
              ))}
            </div>

            <p className="text-[10px] text-[var(--color-text-faint)] mt-4 text-center opacity-60">
              Demo accounts are pre-configured for testing · No real financial data
            </p>
          </div>
        )}

      </div>
    </div>
  );
}
