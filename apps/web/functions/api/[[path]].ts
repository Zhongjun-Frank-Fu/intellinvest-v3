/**
 * Cloudflare Pages Function — API reverse proxy.
 *
 * Proxies all requests from /api/* to the Fly.io API backend.
 * This makes the API same-origin with the web frontend, which:
 * 1. Eliminates third-party cookie blocking on mobile browsers (Safari, Chrome)
 * 2. Removes the need for SameSite=None (which many browsers block)
 * 3. Simplifies CORS (same-origin requests don't need CORS headers)
 *
 * Route: /api/v3/identity/login → https://intellinvest-api.fly.dev/v3/identity/login
 */

interface Env {
  API_ORIGIN: string;
}

const DEFAULT_API_ORIGIN = 'https://intellinvest-api.fly.dev';

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, params, env } = context;
  const apiOrigin = env.API_ORIGIN || DEFAULT_API_ORIGIN;

  // Reconstruct the backend path: /api/v3/foo → /v3/foo
  const path = Array.isArray(params.path) ? params.path.join('/') : params.path || '';
  const url = new URL(request.url);
  const backendUrl = `${apiOrigin}/${path}${url.search}`;

  // Forward the request with all headers and body
  const headers = new Headers(request.headers);

  // Remove host header (will be set by fetch to the backend)
  headers.delete('host');

  // Forward cookies as-is (they are now first-party!)
  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };

  // Only forward body for methods that support it
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
    // @ts-expect-error - duplex is needed for streaming request bodies
    init.duplex = 'half';
  }

  const response = await fetch(backendUrl, init);

  // Forward the response back, preserving status, headers, and body
  const responseHeaders = new Headers(response.headers);

  // Remove CORS headers from backend — not needed for same-origin
  responseHeaders.delete('access-control-allow-origin');
  responseHeaders.delete('access-control-allow-credentials');
  responseHeaders.delete('access-control-allow-methods');
  responseHeaders.delete('access-control-allow-headers');

  // For SSE (streaming) responses, pass through directly
  if (responseHeaders.get('content-type')?.includes('text/event-stream')) {
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
};
