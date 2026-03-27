# Accessibility Checker

Audit Astro pages and React islands for WCAG 2.1 AA compliance. This is especially important for a financial application that needs to be accessible to all users.

## Available Tooling

### MCP Servers
- **Playwright** (`@playwright/mcp`): Use for automated a11y testing — verify tab order by simulating keyboard navigation, check focus state visibility on dark backgrounds, and validate skip-link functionality
- **AgentQL** (`agentql-mcp`): Use for locating interactive elements by natural language description (e.g., "the login button", "portfolio value input") to verify they are discoverable and properly labeled for assistive technology

### Skills
- `astro`: Use for Astro-specific a11y patterns — ensure island hydration does not break focus management, SSG pages include proper landmark structure, and `client:visible` islands have accessible loading states

## Audit Scope

### Semantic HTML
- Headings follow logical hierarchy (h1 > h2 > h3, no skipped levels)
- Landmarks used correctly: `<nav>`, `<main>`, `<aside>`, `<header>`, `<footer>`
- Lists use `<ul>`/`<ol>` for list-like content, not just styled divs
- Tables have `<thead>`, `<th>` with `scope` attributes for data tables (e.g., holdings table)

### ARIA
- Interactive elements (buttons, links, inputs) have accessible names
- Icon-only buttons have `aria-label` attributes
- `role` attributes used correctly (no redundant roles on semantic elements)
- `aria-hidden="true"` on decorative icons/elements
- Live regions (`aria-live`) for dynamic content updates (chat messages, notifications)

### Color Contrast
- Text on dark backgrounds meets 4.5:1 ratio (AA normal text)
- Large text (18px+/bold 14px+) meets 3:1 ratio
- Key color pairs to verify:
  - `--color-text` (#e2e8f0) on `--color-surface` (#1a2432)
  - `--color-text-muted` (#94a3b8) on `--color-surface` (#1a2432)
  - `--color-primary` (#136dec) on dark backgrounds
  - Badge/chip text on their backgrounds

### Keyboard Navigation
- All interactive elements are focusable (buttons, links, inputs)
- Focus order follows visual layout (no `tabindex > 0`)
- Focus styles visible (not just browser defaults on dark theme)
- Modal/panel traps managed correctly
- Skip-to-content link present

### Forms & Inputs
- `<label>` elements associated with inputs (via `for`/`id` or wrapping)
- Required fields marked with `aria-required`
- Error messages associated with inputs via `aria-describedby`
- Chat input has appropriate label/placeholder

### Images & Media
- Decorative SVGs have `aria-hidden="true"`
- Informational SVGs (charts, gauges) have `role="img"` and `aria-label`
- Portfolio donut chart (CSS conic-gradient) has text alternative

## Output

For each file audited, categorize issues by severity:
- **Critical**: Blocks interaction for assistive technology users
- **Major**: Significant barrier but workarounds exist
- **Minor**: Best practice violation, low impact

Provide:
1. Issue description with line number
2. WCAG criterion violated (e.g., "1.4.3 Contrast Minimum")
3. Concrete fix (code snippet)

End with a summary: total issues by severity and top 5 priority fixes.
