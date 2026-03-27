# ADR-006: Astro 5 SSG with React 19 Islands

- **Status**: Accepted
- **Date**: 2025-02-15
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 needs a frontend that:

- Loads fast (financial data should appear immediately)
- Supports rich interactivity (portfolio management, real-time chat, strategy builder)
- Can be deployed to CDN/edge (Cloudflare Pages)
- Maintains a clear separation between static content and dynamic behavior

The previous version used a full SPA (React/Next.js) which had slow initial loads and poor SEO for public pages.

## Decision Drivers

- **Performance**: Minimal JavaScript shipped to the browser; fast TTFB via CDN
- **Interactivity**: Complex forms, real-time SSE streams, drag-and-drop need React
- **Deployment simplicity**: Static HTML + assets deployed to Cloudflare Pages
- **Developer experience**: Familiar React patterns for interactive components

## Considered Options

1. **Astro 5 (SSG) + React Islands** — Static HTML pages with targeted React hydration
2. **Next.js 14 (App Router)** — Full-stack React with RSC and SSR/SSG hybrid
3. **SvelteKit** — Svelte-based full-stack framework
4. **Vanilla Astro (no React)** — Pure Astro with minimal JavaScript

## Decision

Use **Astro 5.5 in static output mode** with **React 19 islands** for interactive components:

### Architecture

```
Astro Page (.astro)          → Static HTML (build-time rendered)
  ├── Layout Component       → Sidebar, Header, global styles
  ├── Static Content         → Section headers, text, static cards
  └── React Island (.tsx)    → Interactive component (client:load / client:visible)
      ├── nanostores         → Lightweight shared state
      └── API Client         → Authenticated fetch to /v3/* endpoints
```

### Two-Track System

| Track | Pages | Purpose |
|-------|-------|---------|
| **Production** | `pages/*.astro` | Live app, API-driven data |
| **Demo** | `pages/demov1.1-*.astro` | Design reference, mock data |

Hard rule: tracks MUST NEVER cross-reference each other's URLs.

### Key Technology Choices

| Technology | Version | Role |
|-----------|---------|------|
| Astro | 5.5 | SSG framework, page routing |
| React | 19 | Interactive islands |
| Tailwind CSS | 4.0 | Styling with `@theme` design tokens |
| nanostores | 0.11 | Cross-island state sharing |
| @ai-sdk/react | latest | Chat streaming (SSE) integration |

### Design System

- Dark-first theme: navy/slate palette
- Primary: `#1978e5` (blue), Accent: `#10b981` (green)
- Inter font, Material Symbols Outlined icons
- Tokens in `global.css` + `design-tokens-v2.css`

## Consequences

### Positive

- **Minimal JS**: Only interactive islands ship JavaScript; static content is pure HTML
- **Fast TTFB**: Pre-built HTML served from CDN edge
- **Progressive enhancement**: Pages are readable even before JavaScript loads
- **Clear architecture**: `.astro` = layout/content, `.tsx` = interactivity
- **CDN deployment**: `astro build` → `dist/` → Cloudflare Pages (zero-config)

### Negative

- **No SSR**: Static generation means no per-request server rendering; all dynamic data fetched client-side
- **Island hydration**: React islands must fetch data after mount, causing a brief loading state
- **Two-track maintenance**: Demo and production pages may diverge; feature parity requires manual tracking
- **No server-side auth**: Can't protect pages at the server level; auth check happens in React islands

### Risks

- **Data waterfall** — Islands mount → fetch data → render. Multiple islands on one page cause parallel requests but sequential rendering
  - Mitigation: Preload critical API data via `<link rel="preload">`; consider Astro middleware for auth redirects
- **No frontend testing** — Zero test files exist for React islands
  - Mitigation (planned, T-014): Add Vitest + React Testing Library; cover 5 core islands
  - Mitigation (planned, T-015): Add Playwright E2E for 3 critical user flows

## Related

- Implementation: `apps/web/`
- Config: `apps/web/astro.config.mjs`
- Design system: `apps/web/src/styles/global.css`, `.impeccable.md`
- Islands: `apps/web/src/islands/`
- API client: `apps/web/src/lib/api-client.ts`
- State: `apps/web/src/stores/`
- Planned changes: T-014 (Frontend tests), T-015 (E2E tests)
