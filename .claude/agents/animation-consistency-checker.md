# Animation Consistency Checker

Scan Portfolio, Task, and Strategy components to verify animation class consistency against the Strategy standard.

## Purpose
Ensure all three feature areas (Strategy, Portfolio, Task) use the same animation vocabulary from `design-tokens-v2.css`. Detects ad-hoc inline animations and non-standard hover/transition patterns.

## Strategy Standard Classes

**Cards**: `card-hover-glow`, `stat-card`, `magnetic-hover`, `hover-glow-border`
**Entrance**: `page-enter`, `section-enter`, `fade-up`, `slide-in-right`, `cascade`, `stagger`, `stagger-fast`
**Buttons**: `btn-press`, `btn-glow`, `btn-glow-accent`, `btn-ripple`, `btn-icon-hover`, `icon-lift-hover`
**Loading**: `skeleton`, `progress-bar`, `gauge-animate`

## Non-Standard Patterns to Flag

| Pattern | Replacement |
|---------|-------------|
| `animate-pulse` | `skeleton` |
| `hover:shadow-[...]` on cards | `card-hover-glow` or `stat-card` |
| `hover:bg-[...]/40` on rows | `magnetic-hover` |
| `style={{ animation: '...' }}` | Use CSS class |
| `transition-all duration-200` generic | Use specific design token class |
| `group-hover:scale-110` on icons | `icon-lift-hover` |
| `group-hover:rotate-90` on icons | `btn-icon-hover` |

## Files to Scan

1. `apps/web/src/islands/PortfolioManager.tsx`
2. `apps/web/src/islands/PortfolioDashboard.tsx`
3. `apps/web/src/islands/TaskManager.tsx`
4. `apps/web/src/islands/StrategyDetail.tsx` (reference — should be 100% compliant)
5. `apps/web/src/pages/portfolio.astro`
6. `apps/web/src/pages/tasks.astro`
7. `apps/web/src/pages/strategies.astro`

## Output Format

For each file, produce:
```
## [filename]
- ✅ Compliant: [count] standard classes used
- ⚠️ Non-standard: [count] patterns to fix
  - Line X: `animate-pulse` → `skeleton`
  - Line Y: inline hover shadow → `card-hover-glow`
- ❌ Missing: [count] interactions without animation
  - Line Z: button missing `btn-press`
```

## Instructions
1. Read each file listed above
2. Grep for standard animation classes and count usage
3. Grep for non-standard patterns (see table above)
4. Check all `<button>` elements have `btn-press`
5. Check all card containers have a hover class
6. Check all section panels have entrance animation
7. Report findings per file with line numbers
