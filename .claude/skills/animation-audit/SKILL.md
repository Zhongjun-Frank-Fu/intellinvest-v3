---
name: animation-audit
description: Audit a component's animations against the Strategy standard — checks for non-standard classes, missing interactions, and inconsistent tokens
---

# Animation Audit — Strategy Standard Compliance

Verify that a component uses the Strategy-standard animation classes from design-tokens-v2.css.

## Strategy Animation Standard Reference

### Card Interactions
| Class | Effect | When to Use |
|-------|--------|-------------|
| `card-hover-glow` | Border glow + shadow + translateY(-2px) | Main clickable cards |
| `stat-card` | Primary border + shadow on hover | Stat/metric cards |
| `magnetic-hover` | Subtle translateY(-2px) scale(1.01) | List item rows, tactic cards |
| `hover-glow-border` | Border glow pulse on hover | Section panels |

### Entrance Animations
| Class | Effect | When to Use |
|-------|--------|-------------|
| `page-enter` | Full page entrance (380ms) | Root page container |
| `section-enter` | Section reveal (450ms) | Content blocks, panels |
| `fade-up` | Fade + slide up (400ms) | Individual items |
| `slide-in-right` | Slide from right (300ms) | Sidebar panels |
| `cascade` | Grid items stagger (350ms) | Stat grids, quick actions |
| `stagger` / `stagger-fast` | List item cascade | Sequential list items |

### Button Interactions
| Class | Effect | When to Use |
|-------|--------|-------------|
| `btn-press` | Scale 0.96 on active | ALL buttons |
| `btn-glow` | Shadow glow on hover | Primary CTA buttons |
| `btn-glow-accent` | Green shadow glow | Success/confirm buttons |
| `btn-ripple` | Material ripple on click | Important action buttons |
| `btn-icon-hover` | Icon sparkle on hover | CTA icons |
| `icon-lift-hover` | Icon lift + scale on hover | Secondary icon buttons |

### Loading
| Class | Effect | When to Use |
|-------|--------|-------------|
| `skeleton` | Pulse opacity 0.4↔0.7 | Loading placeholders |
| `progress-bar` | Horizontal fill (800ms) | Progress indicators |
| `gauge-animate` | Circular gauge fill | Circular progress |

## Audit Steps

1. **Read the target component file**

2. **Check for non-standard patterns** — flag these:
   - `animate-pulse` → should be `skeleton`
   - `hover:shadow-[...]` inline → should be `card-hover-glow` or `stat-card`
   - `hover:bg-[...]` on cards → should be `magnetic-hover`
   - `style={{ animation: '...' }}` inline → should use CSS class
   - `transition-all duration-200` generic → should use specific class
   - `hover:scale-105/110` → should be `icon-lift-hover` or `magnetic-hover`

3. **Check for missing interactions** — flag these:
   - Buttons without `btn-press`
   - Primary CTAs without `btn-glow`
   - Clickable cards without hover class
   - Sections without entrance animation
   - Loading states without `skeleton`

4. **Report** with specific line numbers and fix suggestions

## Output Format
```
## Animation Audit: [ComponentName]

### Non-Standard (replace)
- Line X: `animate-pulse` → `skeleton`
- Line Y: `hover:shadow-[0_2px_8px...]` → `card-hover-glow`

### Missing (add)
- Line Z: Button missing `btn-press`
- Line W: Section panel missing `section-enter hover-glow-border`

### Compliant ✓
- Card hover: card-hover-glow ✓
- Loading: skeleton ✓
- Entrance: section-enter ✓
```
