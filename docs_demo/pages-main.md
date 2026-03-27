# 主页面实现骨架

> 最后更新: 2026-03-15

---

## 通用结构

所有主页面共享以下结构：

```
<DemoV1Layout title="..." activeTab="..." activeNav="...">
  <div class="p-6 max-w-7xl mx-auto space-y-6">
    <!-- Page Header: title + action buttons -->
    <!-- Content Grid: cards, tables, charts -->
    <!-- AI Recommendation Sidebar (部分页面) -->
  </div>
</DemoV1Layout>
```

交互方式: `[Static]` 纯渲染 / `[Island]` React 交互 / `[Toast]` 点击反馈

---

## 1. Dashboard (`demov1.1.astro`)

**Tab**: cabin | **Nav**: dashboard

```
Structure:
  ┌──────────────────────────────────────┐
  │ Welcome Header                       │
  │ "Good afternoon, David"              │
  ├──────────────┬───────────────────────┤
  │ Main (2/3)   │ Sidebar (1/3)        │
  │              │                       │
  │ ┌──────────┐ │ ┌─────────────────┐  │
  │ │ KPI Row  │ │ │ AiRecommendation│  │
  │ │ 4 cards  │ │ │ (page=dashboard)│  │
  │ └──────────┘ │ └─────────────────┘  │
  │ ┌──────────┐ │ ┌─────────────────┐  │
  │ │TaskTrack │ │ │ Quick Actions   │  │
  │ │ [Island] │ │ │ 4 buttons       │  │
  │ └──────────┘ │ └─────────────────┘  │
  │ ┌──────────┐ │ ┌─────────────────┐  │
  │ │ Portfolio│ │ │ Upcoming Events │  │
  │ │ Summary  │ │ │ 3 items         │  │
  │ └──────────┘ │ └─────────────────┘  │
  └──────────────┴───────────────────────┘

Key Blocks:
  - KPI Row: Total Value / Daily Return / Active Strategy / Task Completion
  - TaskTracker: [Island] <TaskTracker demo client:load />
  - Portfolio Summary: top holdings mini-table
  - AiRecommendation: [Static] 2 AI insight cards
  - Quick Actions: 4 buttons with toast feedback
```

---

## 2. Strategies (`demov1.1-strategies.astro`)

**Tab**: cabin | **Nav**: strategies

```
Structure:
  Page Header: "Strategy Hub" + "Generate Strategy" button → /demov1.1-chat

  Strategy Cards Grid (2 columns):
    Each card:
      - Strategy name + status badge (active/draft/paused)
      - Performance metrics (return %, Sharpe, etc.)
      - Progress bar (completion)
      - Action: View Details → /demov1.1-strategy/{id}

  Sidebar: AiRecommendation (page=strategies)
```

---

## 3. Tasks (`demov1.1-tasks.astro`)

**Tab**: cabin | **Nav**: tasks

```
Structure:
  Page Header: "Daily Tasks" + date + "Generate Tasks" button

  Tab Bar: All / Pending / Done [Toast] (demo 状态，非真实切换)
  Filter Button [Toast]

  TaskTracker: [Island] <TaskTracker demo showAll client:load />

  Sidebar: AiRecommendation (page=tasks)
```

---

## 4. Portfolio (`demov1.1-portfolio.astro`)

**Tab**: cabin | **Nav**: portfolio

```
Structure:
  Page Header: "Portfolio" + "Buy Asset" [Toast] + "Export CSV" [Toast]

  ┌──────────────────────────────────────┐
  │ KPI Row: Total Value / Day Change /  │
  │          Unrealized P&L / Cash       │
  ├──────────────┬───────────────────────┤
  │ Holdings     │ Allocation Chart      │
  │ Table        │ (CSS bars)            │
  │ 8 positions  │                       │
  │ 6 columns    │ Sector Breakdown      │
  │              │ (horizontal bars)     │
  ├──────────────┴───────────────────────┤
  │ Quick Actions: Add Funds / Rebalance │
  │                History / Settings    │
  └──────────────────────────────────────┘

  Sidebar: AiRecommendation (page=portfolio)
```

---

## 5. Reports (`demov1.1-reports.astro`)

**Tab**: cabin | **Nav**: reports

```
Structure:
  Page Header: "Reports" + "Generate Report" [Toast]

  Report Cards (list):
    Each card:
      - Report title + period + date
      - Status badge (ready/generating/scheduled)
      - Key metrics preview
      - Actions: View Full [Toast] / Export (PDF/CSV/JSON/Share) [Toast]

  Schedule Section: "Schedule New Report" [Toast]

  Sidebar: AiRecommendation (page=reports)
```

---

## 6. Market (`demov1.1-market.astro`)

**Tab**: cabin | **Nav**: market

```
Structure:
  Page Header: "Market Overview" + refresh timestamp

  ┌──────────────────────────────────────┐
  │ Market Snapshot KPIs                 │
  │ S&P 500 / NASDAQ / VIX / 10Y        │
  ├──────────────┬───────────────────────┤
  │ News Feed    │ Sentiment Gauge       │
  │ 4-5 articles │ (SVG gauge)           │
  │ with impact  │                       │
  │ tags         │ Sector Performance    │
  │              │ (horizontal bars)     │
  ├──────────────┴───────────────────────┤
  │ "Generate Tasks" → /demov1.1-chat    │
  └──────────────────────────────────────┘

  Sidebar: AiRecommendation (page=market)
```

---

## 7. Execution / Conduct (`demov1.1-conduct.astro`)

**Tab**: conduct | **Nav**: execution

```
Structure:
  Page Header: "Execution Queue"

  Pending Orders Section:
    Each order card:
      - Symbol + side (buy/sell) + quantity + price
      - Strategy link + rationale
      - Risk score badge
      - Actions: Approve [Toast] / Reject [Toast]

  Execution History Table:
    - Columns: Time / Symbol / Side / Qty / Price / Status / Trace ID

  Sidebar: AiRecommendation (page=execution)
```

---

## 8. Activity (`demov1.1-activity.astro`)

**Tab**: conduct | **Nav**: activity

```
Structure:
  Page Header: "Activity Log" + "Filter" [Toast] + "Export" [Toast]

  Event Timeline:
    Each event:
      - Timestamp + event type icon
      - Description + details
      - Trace ID (click-to-copy [Toast])
      - Module badge + severity color

  Filter Options: date range, event type, module
```

---

## 9. Community (`demov1.1-community.astro`)

**Tab**: community | **Nav**: community

```
Structure:
  Page Header: "Community" + "New Post" [Toast]

  Tab Bar: Trending / Latest / Following [Toast]

  Post Cards (list):
    Each post:
      - Author avatar + name + time
      - Post content
      - Strategy embed (if applicable)
      - Actions: Like [Toast] / Reply [Toast] / Bookmark [Toast]

  Sidebar: leaderboard / trending strategies
```

---

## 10. Settings (`demov1.1-settings.astro`)

**Tab**: cabin | **Nav**: settings

```
Structure:
  Page Header: "Settings"

  Sections (vertical):
    - Profile: avatar + name + email + "Change" [Toast] + "Save" [Toast]
    - Notifications: toggle switches [Toast] (email, push, SMS)
    - Broker Connection: Alpaca (connected) / IBKR (coming soon)
      + "Connect Another Account" [Toast]
    - Subscription: plan info + "Manage Plan" [Toast]
    - Data: "Export Data" [Toast]
    - Danger Zone: "Delete Account" → confirm dialog
```

---

## 11. Strategy Detail (`demov1.1-strategy/[id].astro`)

**Tab**: cabin | **Nav**: strategies

```
Route: /demov1.1-strategy/:id (dynamic)

Structure:
  Page Header: Strategy name + status badge + "Activate" / "Pause" button

  ┌──────────────┬───────────────────────┐
  │ Strategy     │ Performance Chart     │
  │ Overview     │ (placeholder)         │
  │              │                       │
  │ - Goal       │ Allocation Table      │
  │ - Risk level │ - Asset / Weight /    │
  │ - Created    │   Current / Target    │
  │ - Version    │                       │
  ├──────────────┼───────────────────────┤
  │ Tactics List │ Version History       │
  │ - 3-5 items  │ - v1, v2, v3...       │
  │ - status     │ - date + changes      │
  └──────────────┴───────────────────────┘
```
