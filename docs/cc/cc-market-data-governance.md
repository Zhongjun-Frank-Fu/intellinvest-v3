# CC-20: Market Data Rendering Governance

> **Scope**: All React islands that consume market data from the API or mock data.
> **Created**: 2026-03-23 | **Status**: Active

## Problem Statement

Market UI components repeatedly fail to render due to three recurring issues:
1. **camelCase/snake_case field name mismatch** between Drizzle ORM (camelCase) and frontend interfaces (snake_case)
2. **Missing null guards** causing `Cannot read property of undefined` crashes
3. **Empty API responses cached** with long TTLs, preventing recovery

## Mandatory Rules

### Rule 1: All API Fetch Functions MUST Normalize Field Names

Every `fetch()` call to `/v3/market/*` must pass results through a `normalize()` function that handles both camelCase (API) and snake_case (mock) formats.

```typescript
// REQUIRED pattern
function normalize(raw: any): MyType {
  return {
    changePct: raw.changePct ?? raw.change_pct ?? '0',
    sourceName: raw.sourceName ?? raw.source_name ?? '',
    // ... handle BOTH formats for every field
  };
}
```

**Why**: Drizzle ORM maps `snake_case` DB columns to `camelCase` JS properties. Mock data uses `snake_case`. Components must handle both.

### Rule 2: Every Component MUST Have Inline Fallback Defaults

Never rely solely on mock data imports for default values. Every component must define inline `FALLBACK_*` constants as a last-resort safety net.

```typescript
// REQUIRED pattern
const FALLBACK: MyType = { /* hardcoded safe defaults */ };
const data = apiData ?? mockData?.[0] ?? FALLBACK;
```

**Why**: If mock data imports fail (circular deps, tree-shaking, etc.), the component must still render something.

### Rule 3: Wrap All Market Islands in ErrorBoundary

Every top-level market component exported as an Astro island must be wrapped in `MarketErrorBoundary` (or equivalent) that catches render errors and shows a retry button.

```typescript
export default function MyComponent(props: Props) {
  return <ErrorBoundary><MyComponentInner {...props} /></ErrorBoundary>;
}
```

**Why**: An uncaught error in any sub-component kills the entire island, leaving a blank page with no user feedback.

### Rule 4: Never Cache Empty Results

L1 (in-memory) and L2 (DB) caches must NEVER store empty arrays or null values with long TTLs. Empty results should be treated as cache misses.

```typescript
// REQUIRED pattern in routes
if (results.length > 0) l1.set(key, results, TTL);
// NOT: l1.set(key, results, TTL); // would cache [] for 24 hours
```

**Why**: Weekend/off-hours API responses are often empty. Caching them prevents recovery when markets reopen.

### Rule 5: Safe Property Access for Optional Fields

Any field that might be `undefined` must use optional chaining or nullish coalescing. Special attention to:
- `.length` on arrays: `(arr || []).length`
- `parseFloat()` on strings: `parseFloat(val || '0')`
- `.startsWith()` on strings: check for null first

```typescript
// REQUIRED pattern
const count = (data.sources || []).length;
const pct = parseFloat(data.change || '0');
const isPos = data.change ? !data.change.startsWith('-') : true;
```

### Rule 6: Use `data-astro-reload` on All Links in React Islands

All `<a>` tags inside React islands that navigate to other pages must include `data-astro-reload` to bypass Astro View Transitions client router.

```typescript
<a data-astro-reload href="/market/stock?symbol=AAPL">...</a>
```

**Why**: Astro's client router intercepts `<a>` clicks but can't properly handle React-rendered links, causing silent navigation failures.

## Checklist for New Market Components

- [ ] `normalize()` function handles both camelCase and snake_case
- [ ] Inline `FALLBACK` constants defined for all required data
- [ ] Wrapped in `ErrorBoundary`
- [ ] Skeleton loading state (not spinner)
- [ ] Empty API response falls back to mock data
- [ ] All `<a>` tags have `data-astro-reload`
- [ ] No `.length` access without `|| []` guard
- [ ] No `parseFloat()` without `|| '0'` guard

## Affected Files

| File | Role |
|------|------|
| `islands/MarketDashboard.tsx` | Main orchestrator — has ErrorBoundary + FALLBACK defaults |
| `islands/market/MarketMovers.tsx` | Mover cards — normalize() + skeleton |
| `islands/market/SectorHeatmap.tsx` | Sector grid — normalize() + mock fallback |
| `islands/market/StockQuoteSearch.tsx` | Quote search — normalize() for API response |
| `islands/market/TechnicalIndicators.tsx` | Indicators — safe field access |
| `islands/market/HeroCarousel.tsx` | Carousel — all props have defaults |
| `islands/market/MoversDetail.tsx` | Detail page — normalize() + skeleton |
| `islands/market/NewsDetail.tsx` | Detail page — normalize() + skeleton |
| `islands/market/SectorsDetail.tsx` | Detail page — normalize() + skeleton |
| `islands/market/SectorDeepDive.tsx` | Detail page — normalize() + skeleton |
| `islands/market/StockDetail.tsx` | Detail page — normalize() + skeleton |
| `api/modules/market/routes.ts` | API — never cache empty, safe L1 checks |
