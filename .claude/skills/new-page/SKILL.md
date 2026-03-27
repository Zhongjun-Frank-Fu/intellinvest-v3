---
name: new-page
description: Scaffold a new Astro page with dark theme, AppLayout, and mock data following project conventions
disable-model-invocation: true
---

# New Page Scaffold

Create a new Astro page following the project's dark finance dashboard theme.

## Integrated Tooling

### MCP Servers
- **Astro Docs** (`mcp.docs.astro.build`) — Query latest Astro component, layout, and island patterns when scaffolding pages
- **Anime.js** (`anime-js-mcp-server`) — Fetch animation component examples for page entry/transition effects
- **GSAP Master** (`bruzethegreat-gsap-master-mcp-server`) — Generate GSAP animation code for page-level timelines and scroll-driven effects

### Installed Skills
- **`astro`** — Reference for SSG/SSR/island hydration patterns, partial hydration strategies, and Astro adapter configs
- **`tailwind-css`** — Design token usage, utility class patterns, and responsive layout conventions
- **`gsap-core` / `gsap-timeline` / `gsap-scrolltrigger` / `gsap-performance`** — Page animation patterns: entry sequences, scroll triggers, and 60fps optimization
- **`copywriting`** — Generate placeholder UX copy for empty states, section headers, tooltips, and onboarding text

## Arguments

- `name` (required): Page name in kebab-case, e.g. `watchlist`, `alerts`
- `title` (required): Display title for the page header, e.g. `Watchlist`, `Price Alerts`
- `nav` (optional): Navigation key for Sidebar active state. Defaults to `name`.

## Template

Generate the page at `apps/web/src/pages/{name}.astro` using this structure:

```astro
---
import AppLayout from '../layouts/AppLayout.astro';
// Import any needed islands or mock data
---

<AppLayout title="{title}" activeNav="{nav}">
  <div class="max-w-7xl mx-auto">
    <!-- Page content here -->
  </div>
</AppLayout>
```

## Design Rules

- Use CSS custom properties: `var(--color-surface)`, `var(--color-border)`, `var(--color-text)`, `var(--color-text-muted)`, `var(--color-primary)`, `var(--color-accent)`, etc.
- Use Material Symbols Outlined for icons: `<span class="material-symbols-outlined">icon_name</span>`
- Card pattern: `rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5`
- Hover effects: `hover:border-[#334155] transition-colors`
- Stats use: `text-2xl font-bold text-white` for values, `text-sm text-[var(--color-text-muted)]` for labels
- Section headers: `text-lg font-semibold text-white`
- Add mock data to `apps/web/src/lib/mock-data.ts` if needed

## Checklist

After creating the page:
1. Add a nav item to `apps/web/src/components/Sidebar.astro` if it should appear in navigation
2. Add any new mock data types/values to `mock-data.ts`
3. Run `cd apps/web && pnpm build` to verify the page builds
