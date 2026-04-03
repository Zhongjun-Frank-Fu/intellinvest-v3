import { chromium } from '../apps/web/node_modules/@playwright/test/index.mjs';
import { mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, 'public/assets/screens');
mkdirSync(OUT, { recursive: true });

const LAN_IP = '192.168.1.85';
const WEB_BASE = `http://${LAN_IP}:4321`;
const API_BASE = `http://${LAN_IP}:3001`;

const pages = [
  { name: '01-landing-hero', url: '/', scroll: 0 },
  { name: '02-landing-features', url: '/', scroll: 800 },
  { name: '03-landing-cta', url: '/', scroll: 1600 },
  { name: '04-login', url: '/login', scroll: 0 },
  { name: '05-dashboard', url: '/dashboard', scroll: 0 },
  { name: '06-strategies', url: '/strategies', scroll: 0 },
  { name: '07-chat', url: '/chat', scroll: 0 },
  { name: '08-portfolio', url: '/portfolio', scroll: 0 },
  { name: '09-market', url: '/market', scroll: 0 },
  { name: '10-reports', url: '/reports', scroll: 0 },
  { name: '11-tasks', url: '/tasks', scroll: 0 },
  { name: '12-goals', url: '/goals', scroll: 0 },
  { name: '13-community', url: '/community', scroll: 0 },
  { name: '14-settings', url: '/settings', scroll: 0 },
];

// Step 1: Login + get /me data + cookie string for proxying
console.log(`Logging in via ${API_BASE}...`);
const loginRes = await fetch(`${API_BASE}/v3/identity/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'demo@intellinvest.dev', password: 'DemoUser2026!secure' }),
});
const setCookieHeaders = loginRes.headers.getSetCookie();
const cookieStr = setCookieHeaders.map(c => c.split(';')[0]).join('; ');

const meRes = await fetch(`${API_BASE}/v3/identity/me`, { headers: { cookie: cookieStr } });
const meBody = await meRes.text();
console.log('Login:', loginRes.ok ? '✓' : '✗', '| /me:', meRes.status);

// Step 2: Launch browser
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1470, height: 900 } });

// Intercept ALL /identity/me requests (both same-origin proxy and cross-origin direct)
// This prevents the auth redirect entirely
await context.route(/\/v3\/identity\/me/, async (route) => {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: meBody,
  });
});

// Proxy all other localhost:3001 API calls → LAN IP, with auth cookie
await context.route(/localhost:3001/, async (route) => {
  const origUrl = route.request().url();
  // Skip /me — already handled above
  if (origUrl.includes('/identity/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: meBody });

  const url = origUrl.replace('localhost:3001', `${LAN_IP}:3001`);
  try {
    const response = await route.fetch({ url, headers: { ...route.request().headers(), cookie: cookieStr } });
    await route.fulfill({ response });
  } catch {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"data":{}}' });
  }
});

// Step 3: Capture all pages
for (const p of pages) {
  const page = await context.newPage();
  console.log(`Capturing ${p.name} → ${p.url} ...`);
  await page.goto(`${WEB_BASE}${p.url}`, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);
  if (p.scroll > 0) {
    await page.evaluate((y) => window.scrollTo(0, y), p.scroll);
    await page.waitForTimeout(500);
  }
  const finalUrl = page.url();
  const redirected = finalUrl.includes('/login') && !p.url.includes('/login');
  await page.screenshot({ path: resolve(OUT, `${p.name}.png`), fullPage: false });
  console.log(`  → ${p.name}.png ${redirected ? '⚠️ REDIRECT' : '✓'} (${finalUrl})`);
  await page.close();
}

await browser.close();
console.log(`\nDone! ${pages.length} screenshots saved to ${OUT}`);
