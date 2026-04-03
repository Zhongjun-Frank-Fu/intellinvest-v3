/**
 * SSE CORS headers helper.
 *
 * When using `reply.raw.writeHead()` for SSE endpoints, Fastify's @fastify/cors
 * plugin is bypassed. This utility provides the correct CORS headers to include
 * in the raw writeHead call.
 */

const DEV_ORIGINS = ['http://localhost:4321', 'http://localhost:3000'];
const PROD_ORIGINS = [
  'https://intellinvest.dev',
  'https://app.intellinvest.dev',
  'https://intellinvest-web.pages.dev',
];

/** Pattern for CF Pages preview deployments: <hash>.intellinvest-web.pages.dev */
const CF_PAGES_PREVIEW_RE = /^https:\/\/[a-z0-9]+\.intellinvest-web\.pages\.dev$/;

function isAllowed(origin: string, origins: string[]): boolean {
  return origins.includes(origin) || CF_PAGES_PREVIEW_RE.test(origin);
}

export function sseCorsHeaders(requestOrigin: string | undefined): Record<string, string> {
  const allowedOrigins = process.env.NODE_ENV === 'development' ? DEV_ORIGINS : PROD_ORIGINS;
  const corsOrigin = requestOrigin && isAllowed(requestOrigin, allowedOrigins)
    ? requestOrigin
    : allowedOrigins[0]!;
  return {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Credentials': 'true',
  };
}
