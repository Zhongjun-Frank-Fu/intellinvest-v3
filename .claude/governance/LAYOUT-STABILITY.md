# LAYOUT-STABILITY — Component Dimension Governance

> Status: ACTIVE
> Created: 2026-03-25
> Trigger: TaskManager cards and Dashboard Strip shifting width based on text content

---

## Core Principle

**Component width is determined by viewport, never by content.**

A component's width may change when the browser window resizes. It must NEVER change when:
- Text content changes (longer/shorter titles, more/fewer items)
- Data loads asynchronously (API response arrives)
- User interacts (complete/skip task, expand/collapse)

Height changes ARE allowed (e.g., collapsible sections, list growing/shrinking).

---

## Rules

### Rule 1: Fixed-Width Containers

Every inline data display (stats, badges, mix indicators) MUST have a fixed or max width:

```tsx
// FORBIDDEN — width depends on content count
<div className="shrink-0">
  {items.map(i => <Badge>{i}</Badge>)}
</div>

// CORRECT — fixed width, overflow hidden
<div className="w-[140px] shrink-0 overflow-hidden">
  {items.slice(0, 3).map(i => <Badge>{i}</Badge>)}
  {items.length > 3 && <span>+{items.length - 3}</span>}
</div>
```

### Rule 2: Fixed-Height Rows

Repeating list items (task cards, goal cards, strategy rows) MUST have a fixed height:

```tsx
// FORBIDDEN — height depends on text wrapping
<div className="flex items-center gap-3 px-4 py-3">

// CORRECT — fixed height, text truncated
<div className="flex items-center gap-3 px-4 h-14">
  <p className="truncate">{title}</p>
```

### Rule 3: Text Truncation

All variable-length text in fixed containers MUST use `truncate`:

```tsx
// Title in card row
<p className="text-sm font-medium truncate">{task.title}</p>

// Strategy name in inline badge
<a className="text-[10px] truncate max-w-[160px]">{strategy_name}</a>
```

### Rule 4: Scrollable Sections

When a section may contain variable number of items, use `max-h-[Npx] overflow-y-auto`:

```tsx
// Current tasks section — max 7 visible rows (7 × 56px ≈ 420px)
<div className="max-h-[420px] overflow-y-auto scrollbar-thin">
```

### Rule 5: Dashboard Strips

Summary strips (progress + next task + mix) MUST have fixed height:

```tsx
<div className="h-[76px] p-4">
  <div className="flex items-center gap-5 h-full">
    ...
  </div>
</div>
```

### Rule 6: Overflow Indicators

When content is truncated or items are hidden, show an overflow indicator:

```tsx
// Items list with overflow
{items.slice(0, 3).map(renderItem)}
{items.length > 3 && <span className="text-[10px]">+{items.length - 3}</span>}

// Text with ellipsis
<p className="truncate">{longText}</p>
```

---

## Checklist

Before shipping any component:

- [ ] No `shrink-0` div without explicit `w-[N]` or `max-w-[N]`
- [ ] All repeating rows have fixed `h-[N]`
- [ ] All variable text uses `truncate`
- [ ] Dashboard strips have fixed `h-[76px]`
- [ ] Scrollable sections have `max-h-[N] overflow-y-auto`
- [ ] Overflow indicators present when items are hidden

---

## Affected Components

| Component | Fixed | Details |
|-----------|-------|---------|
| TaskManager Dashboard Strip | ✅ | `h-[76px]`, Today's Mix `w-[140px]` |
| TaskCard | ✅ | `h-14` (56px), title `truncate` |
| Current Section | ✅ | `max-h-[420px] overflow-y-auto` |
| GoalManager cards | ⚠️ Review | May lack fixed row height |
| StrategyManager cards | ⚠️ Review | May lack fixed row height |
| MarketDashboard cards | ⚠️ Review | May lack fixed row height |
