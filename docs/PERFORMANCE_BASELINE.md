# Performance Baseline — 2026-04-03

## Infrastructure

| Component | Provider | Region |
|-----------|----------|--------|
| Frontend | Cloudflare Pages | Global CDN |
| API | Fly.io | Singapore (sin) |
| Database | Neon PostgreSQL | AWS us-west-2 |

## API Latency (from US-West)

| Endpoint | Method | TTFB (warm) | TTFB (cold) | Notes |
|----------|--------|-------------|-------------|-------|
| `/v3/health` | GET | ~500ms | ~9.7s | Cold = Fly.io auto-suspend wake |
| `/v3/identity/register` | POST | ~247ms | - | Includes DB write |
| `/v3/identity/login` | POST | ~803ms | - | bcrypt hash dominates |

**Target**: P95 < 500ms (non-auth), P99 < 1000ms

## Frontend Performance (Cloudflare Pages)

| Resource | TTFB | Cache |
|----------|------|-------|
| HTML (`/`) | ~137ms | `max-age=0, must-revalidate` |
| JS (`/_astro/*.js`) | ~117ms | `max-age=31536000, immutable` |

## Cold Start

Fly.io `auto_stop_machines = "suspend"` causes ~10s cold starts. This is acceptable for cost optimization at current scale. Options to reduce:

1. Set `min_machines_running = 1` (already configured, may not prevent suspend on free tier)
2. Upgrade to dedicated VM
3. Use health monitor ping to keep alive (every 5-10 min)

## Database

| Metric | Value |
|--------|-------|
| Tables | 57 |
| Connection | Neon pooler (us-west-2) |
| Latency API→DB | ~400ms (cross-region sin→us-west-2) |

**Optimization**: Consider Neon Asia region when available, or add connection pooling with PgBouncer.

## Security Headers

| Header | Frontend | API |
|--------|----------|-----|
| X-Content-Type-Options | nosniff | nosniff |
| X-Frame-Options | DENY | DENY |
| Referrer-Policy | strict-origin-when-cross-origin | strict-origin-when-cross-origin |
| Permissions-Policy | camera=(), microphone=(), geolocation=() | camera=(), microphone=(), geolocation=() |
| HSTS | via Cloudflare | max-age=31536000; includeSubDomains |
| CSP | - | default-src 'none'; frame-ancestors 'none' |
