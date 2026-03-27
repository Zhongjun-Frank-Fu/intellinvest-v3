/**
 * Client-side auth guard. Call from protected pages to redirect unauthenticated users.
 * Usage in Astro page: <script>import { guardAuth } from '../lib/auth-guard'; guardAuth();</script>
 */

const PUBLIC_PAGES = ['/login', '/register', '/onboarding', '/'];
const API_BASE =
  (typeof window !== 'undefined' && (window as any).__PUBLIC_API_URL) ||
  'http://localhost:3001/v3';

export async function guardAuth(): Promise<void> {
  if (typeof window === 'undefined') return;

  const path = window.location.pathname;

  // Skip guard on public pages
  if (PUBLIC_PAGES.some((p) => path === p || path === p + '/')) return;

  try {
    const res = await fetch(`${API_BASE}/identity/me`, {
      credentials: 'include',
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      // Authenticated — if on login/register, redirect to dashboard
      if (path === '/login' || path === '/register') {
        window.location.replace('/dashboard');
      }
      return;
    }
  } catch {
    // API unavailable — only allow passthrough in local dev (demo mode).
    // In production, network failure must not silently bypass auth.
    const isLocalDev =
      API_BASE.includes('localhost') || API_BASE.includes('127.0.0.1');
    if (isLocalDev) return;

    // Production: redirect to login with network error indicator
    window.location.replace('/login?error=network');
    return;
  }

  // Not authenticated on a protected page — redirect to login
  window.location.replace('/login');
}

/**
 * Redirect authenticated users away from login/register pages.
 */
export async function guardGuest(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    const res = await fetch(`${API_BASE}/identity/me`, {
      credentials: 'include',
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      window.location.replace('/dashboard');
    }
  } catch {
    // API unavailable — stay on page
  }
}
