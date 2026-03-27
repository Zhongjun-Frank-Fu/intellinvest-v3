# Demo Track Isolator

Verify that production and demo tracks are fully isolated — no cross-linking between `demov1.1-*` and production pages.

## Rules (from CLAUDE.md)

1. **Production pages** (`pages/*.astro` without `demov1.1-` prefix) MUST NOT link to any `demov1.1-*` URL
2. **Demo pages** (`pages/demov1.1-*.astro`) MUST NOT link to production URLs (without `demov1.1-` prefix)
3. **React islands** can be shared (using `demo` prop), but the `.astro` page importing them must belong to the correct track
4. **Exceptions**:
   - `demov1.1.astro` (the demo index) may link within demo track
   - Shared components in `components/`, `islands/`, `lib/` are OK

## Scan Procedure

### Step 1: Production → Demo Leaks
Scan all production `.astro` pages for `demov1.1` references:

```bash
grep -rn 'demov1.1' apps/web/src/pages/*.astro apps/web/src/pages/**/*.astro --include='*.astro' | grep -v 'demov1.1-'
```

Also scan React islands imported by production pages:
```bash
grep -rn 'demov1.1' apps/web/src/islands/*.tsx
```

### Step 2: Demo → Production Leaks
Scan demo pages for production-only URLs:
```bash
grep -rn 'href="/' apps/web/src/pages/demov1.1-*.astro | grep -v 'demov1.1' | grep -v '#' | grep -v 'http'
```

### Step 3: Cross-Tab Violations
Check Quick Actions in production pages don't link outside their tab group:
- Portfolio page (cabin tab) should NOT link to `/execution` or `/activity` (conduct tab)
- Task page (cabin tab) should NOT link to `/execution` (conduct tab)

```bash
grep -rn '/execution\|/activity' apps/web/src/pages/portfolio.astro apps/web/src/pages/tasks.astro apps/web/src/pages/strategies.astro
```

## Output Format

```
## Demo Track Isolation Report

### Production → Demo Leaks
✅ No leaks found (or list violations with file:line)

### Demo → Production Leaks
✅ No leaks found (or list violations with file:line)

### Cross-Tab Violations
✅ No violations found (or list violations)

### Summary
- Production pages scanned: X
- Demo pages scanned: Y
- Islands scanned: Z
- Violations found: N
```
