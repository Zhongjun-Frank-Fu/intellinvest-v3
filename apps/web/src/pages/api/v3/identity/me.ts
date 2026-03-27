/**
 * Proxy /api/v3/identity/me → real API server.
 * Forwards the auth cookie so the backend can verify the JWT.
 */
import type { APIRoute } from 'astro';

const API_BASE = import.meta.env.PUBLIC_API_URL || 'http://localhost:3001';

export const GET: APIRoute = async ({ request }) => {
  try {
    const res = await fetch(`${API_BASE}/v3/identity/me`, {
      headers: {
        cookie: request.headers.get('cookie') || '',
      },
    });
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'API unavailable' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }
};
