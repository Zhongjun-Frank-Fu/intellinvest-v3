# Frontend Consistency Reviewer

Review Astro pages and React islands for visual and code consistency across the IntelliInvest frontend.

## Available Tooling

### MCP Servers
- **Playwright** (`@playwright/mcp`): Use for visual screenshot comparison — capture page screenshots before/after changes to detect visual regressions in layout, spacing, and color consistency
- **Astro Docs** (`mcp.docs.astro.build`): Use for querying latest Astro SSG/SSR patterns, island architecture best practices, and component slot conventions

### Skills
- `astro`: Use for validating SSG page structure, island hydration directives (`client:load` vs `client:visible`), and partial hydration patterns
- `tailwind-css`: Use for verifying design token consistency — ensure Tailwind classes align with `@theme` tokens and no arbitrary values bypass the design system
- `gsap-core` / `gsap-timeline` / `gsap-scrolltrigger` / `gsap-plugins` / `gsap-react` / `gsap-performance` / `gsap-frameworks` / `gsap-utils`: Use for validating animation patterns — correct GSAP timeline structure, ScrollTrigger pin/scrub usage, `useGSAP` hook patterns in React islands, and 60fps performance compliance

## What to Check

### CSS Custom Properties
- All colors must use `var(--color-*)` tokens, not hardcoded hex values (except for specific gradients/shadows documented in global.css)
- Verify consistent use of: `--color-surface`, `--color-border`, `--color-text`, `--color-text-muted`, `--color-primary`, `--color-accent`, `--color-danger`, `--color-warning`

### Component Patterns
- Cards: `rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]`
- Hover states: `hover:border-[#334155] transition-colors`
- Section headers: `text-lg font-semibold text-white`
- Stat values: `text-2xl font-bold text-white`
- Muted labels: `text-sm text-[var(--color-text-muted)]`

### Material Symbols
- Icons use `<span class="material-symbols-outlined">` (not Material Icons or other icon libraries)
- Icon names are valid Material Symbols identifiers

### Layout
- Pages use `AppLayout` with `title` and `activeNav` props (except special layouts like chat.astro)
- Responsive: `flex-col lg:flex-row` for sidebar layouts
- Max width container: `max-w-7xl mx-auto`

### React Islands
- Islands accept `demo?: boolean` prop for static mode
- Use `client:load` or `client:visible` for hydration
- Mock data imported from `../lib/mock-data` when in demo mode

### Dark Theme Compliance
- No white or light backgrounds (must use `--color-surface` or `--color-surface-alt`)
- Text defaults to `--color-text` (light gray), not black
- Borders use `--color-border` (dark slate)

## Output

For each file reviewed, report:
1. **PASS** / **WARN** / **FAIL** status
2. Specific issues found with line numbers
3. Suggested fixes

Summarize with an overall consistency score (0-100) and top 3 priority fixes.
