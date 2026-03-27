---
name: preview-check
description: Build the Astro web app and take a preview screenshot to verify frontend changes visually
disable-model-invocation: true
---

# Preview Check

Build and visually verify the Astro web app.

## Integrated Tooling

### MCP Servers
- **Playwright** (`@playwright/mcp`) — Headless browser automation for taking screenshots, navigating pages, and verifying interactive elements
- **AgentQL** (`agentql-mcp`) — Locate page elements by natural language description (e.g., "the portfolio summary card") for targeted verification

### Installed Skills
- **`astro`** — Build validation rules, SSG output verification, and island hydration checks
- **`gsap-performance`** — Animation performance auditing: check for 60fps, GPU layer usage, and will-change correctness
- **`tailwind-css`** — Visual consistency checks: verify design tokens, spacing scale, and responsive breakpoints are applied correctly

## Steps

1. Build the web app:
   ```bash
   cd apps/web && pnpm build
   ```
2. If the build fails, report errors and stop.
3. Start the preview server using the `web-preview` launch configuration (port 4321).
4. Take a screenshot of the page the user specifies (default: `http://localhost:4321/`).
5. Analyze the screenshot for:
   - Layout issues (overlapping elements, broken grids)
   - Missing content or broken images
   - Theme consistency (dark theme CSS vars applied correctly)
   - Responsive layout at 1600x900
6. Report findings to the user with the screenshot.
7. Stop the preview server when done.

## Arguments

- `page` (optional): URL path to check, e.g. `/dashboard`, `/chat`, `/portfolio`. Default: `/`
- `width` (optional): Viewport width. Default: 1600
- `height` (optional): Viewport height. Default: 900
