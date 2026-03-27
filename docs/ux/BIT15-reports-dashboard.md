# BIT15 — Reports Dashboard UX Specification

> Version: 1.0 | Date: 2026-03-22 | Status: Active

## Overview

Reports Dashboard provides AI-generated investment analytics scoped to individual portfolios. Users can view performance benchmarks, risk metrics, sector allocation, and historical reports — all accessible through a minimal, progressive-disclosure interface.

## Information Architecture

```
/reports                          ← Dashboard (Portfolio-scoped)
  ├─ Portfolio Tabs               ← Switch portfolio context
  ├─ Performance vs Benchmark     ← 6-month bar chart
  ├─ Key Metrics (4 cards)        ← Clickable → detail pages
  │   ├─ Total Return    → /reports/metrics/return
  │   ├─ Risk Score      → /reports/metrics/risk
  │   ├─ Top Sector      → /reports/metrics/sector
  │   └─ Sharpe Ratio    → /reports/metrics/sharpe
  ├─ Recent Reports (top 3)       ← Expandable to show all
  │   └─ Row click       → /reports/detail?id=X
  └─ Report Library (collapsed)   ← Expandable template gallery
      └─ Generate CTA    → /chat?intent=generate-report&type=X

/reports/detail?id=X              ← Full report view
/reports/metrics/{type}           ← Metric deep-dive
```

## Design Principles

1. **Portfolio-scoped context** — Top-level tabs let users compare portfolios without navigation
2. **Progressive disclosure** — Recent Reports and Library default collapsed; expand on demand
3. **Metrics as entries** — Key metric cards double as navigation to detail pages
4. **Chat-first generation** — All report generation routes through AI Chat
5. **Lazy user principle** — Zero config start, minimum clicks to insight

## Component Specifications

### Portfolio Tabs
- **Position**: Above Performance chart, below page header
- **Style**: Horizontal pill tabs with scroll on mobile
- **Default**: First portfolio selected
- **Behavior**: Switches Performance chart + Key Metrics data; Recent Reports unaffected
- **Data**: Portfolio name + type badge (Live/Paper)

### Key Metrics Cards
- **Layout**: 4-column grid (2-col on mobile)
- **Interaction**: Hover → border highlight + chevron_right icon; Click → navigate to detail
- **Content**: Icon + label + value + subtitle

### Recent Reports
- **Default**: Show top 3 rows
- **Toggle**: "View All" button expands to show all (max 20); "Collapse" to revert
- **Row**: Icon + title + date + 2 key metrics + chevron

### Report Library
- **Default**: Collapsed with count badge
- **Expanded**: 2x2 grid of template cards
- **Template card**: Icon + name + description + "Generate" CTA
- **CTA target**: `/chat?intent=generate-report&type={type}`

### Metrics Detail Pages
- **Breadcrumb**: Reports → {Metric Name}
- **Content**: Historical trend chart + data table + AI interpretation + back link
- **Chat CTA**: "Discuss with AI" → `/chat?intent=discuss-{type}`

## Chat Integration Points

| Action | Chat Intent | URL |
|--------|-------------|-----|
| Generate Report | `generate-report` | `/chat?intent=generate-report&type={type}` |
| Discuss Performance | `discuss-performance` | `/chat?intent=discuss-performance&report_id={id}` |
| Discuss Risk | `risk-analysis` | `/chat?intent=risk-analysis&report_id={id}` |
| Discuss Tax | `tax-optimization` | `/chat?intent=tax-optimization&report_id={id}` |

## API Token Optimization

- Portfolio data cached client-side on tab switch (no re-fetch within session)
- Metrics detail pages use same mock/API data as dashboard (no extra calls)
- Report Library is static template metadata (no API needed)
- Chat intent passes context via URL params (no prefetch)
