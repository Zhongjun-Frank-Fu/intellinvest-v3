/**
 * Static JS endpoint for i18n translations.
 * Built once at SSG time → loaded as <script src> and cached by the browser.
 * Replaces the per-page inline <script> that bloated every HTML by ~60KB.
 */
import type { APIRoute } from 'astro';
import { translations } from '../../lib/i18n';

export const GET: APIRoute = () => {
  const js = `window.__I18N_DICT__=${JSON.stringify(translations)};`;
  return new Response(js, {
    headers: {
      'Content-Type': 'application/javascript',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
