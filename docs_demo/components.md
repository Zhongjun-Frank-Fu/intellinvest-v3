# 组件实现骨架

> 最后更新: 2026-03-15

---

## Layouts

### DemoV1Layout.astro

**文件**: `layouts/DemoV1Layout.astro`
**职责**: Demo 全局布局，所有 `demov1.1-*` 页面的外壳。

```
Props:
  title: string        — 页面标题（显示在浏览器标签）
  activeTab: enum      — 'cabin' | 'chat' | 'conduct' | 'community'
  activeNav: string    — 侧边栏高亮项 ID

Structure:
  ┌─────────────────────────────────────────────┐
  │ Sidebar (w-64)      │ Main Area              │
  │                     │ ┌─────────────────────┐ │
  │ Logo + AI Advisor   │ │ Top Bar             │ │
  │                     │ │ Tabs + Search + User│ │
  │ Nav / Chat Sessions │ ├─────────────────────┤ │
  │ (conditional)       │ │                     │ │
  │                     │ │ <slot />            │ │
  │ Settings link       │ │ (page content)      │ │
  │                     │ │                     │ │
  └─────────────────────┴─┴─────────────────────┘

Features:
  - Tab Switcher: 4 tabs (Overview, Chat, Execution, Community)
  - Sidebar: 模式切换 — cabin/conduct/community 显示导航列表，chat 显示会话列表
  - Chat Sessions: 12 个会话链接分 "Active Sessions" / "More Sessions"
  - Mobile: sidebar hidden via max-lg:hidden, 汉堡菜单触发 SidebarToggle
  - Islands: Toast(client:load), SidebarToggle(client:load), ThemeToggle(client:load)
```

### BaseLayout.astro

**文件**: `layouts/BaseLayout.astro`
**职责**: HTML 骨架 — `<head>` (fonts, meta, styles), `<body>` with slot。

```
Features:
  - Google Fonts: Material Symbols Outlined
  - Tailwind CSS 引入
  - design-tokens-v2.css + global.css 引入
  - html.dark class 默认启用
```

---

## Components (Astro)

### AiRecommendation.astro

**文件**: `components/AiRecommendation.astro`
**职责**: AI 推荐侧边栏卡片，按页面显示不同推荐内容。

```
Props:
  page: string   — 页面标识，决定显示哪组推荐

Data Map:
  dashboard  → 2 recommendations (High Tech Exposure, Excess Cash Drag)
  strategies → 2 recommendations (Growth & Dividend, Draft strategy)
  tasks      → 2 recommendations (Rebalance overdue, Tax-loss)
  portfolio  → 2 recommendations (Concentration risk, Rebalance)
  reports    → 2 recommendations (Alpha generation, Drawdown alert)
  market     → 2 recommendations (Sector rotation, Volatility)
  execution  → (存在但未在此处读取)

Render:
  - 标题 "AI Insights" with auto_awesome icon
  - 每条推荐: icon + title + description
  - 底部 "View All Insights" → /demov1.1-chat
```

### EmptyState.astro

**文件**: `components/EmptyState.astro`
**职责**: 统一空状态占位组件。

```
Props:
  icon: string         — Material icon 名称
  title: string        — 空状态标题
  description: string  — 空状态描述
  ctaText?: string     — 可选 CTA 文字
  ctaHref?: string     — 可选 CTA 链接

Render:
  居中布局: 大 icon (w-16 h-16) → title → description → optional CTA link
```

---

## Islands (React)

### Toast.tsx

**文件**: `islands/Toast.tsx`
**职责**: 全局 Toast 通知组件。

```
API:
  window.showToast(message: string, type?: 'success'|'info'|'warning'|'error')

Behavior:
  - 固定在右下角 (fixed, bottom:24, right:24, z-index:9999)
  - 3 秒自动消失
  - 支持手动关闭 (X 按钮)
  - 颜色映射: success→accent, info→primary, warning→warning, error→danger
  - 图标映射: success→check_circle, info→info, warning→warning, error→error
  - 入场动画: toast-in 0.25s ease-out

Mount:
  DemoV1Layout 底部 <Toast client:load />
```

### ThemeToggle.tsx

**文件**: `islands/ThemeToggle.tsx`
**职责**: 暗/亮主题切换按钮。

```
State:
  dark: boolean (default true, 从 localStorage 读取)

Behavior:
  - 点击 toggle html.dark class
  - 持久化到 localStorage('theme')
  - Icon: dark→light_mode, light→dark_mode
  - ARIA: aria-label 动态切换

Mount:
  DemoV1Layout 顶栏右侧 <ThemeToggle client:load />
```

### SidebarToggle.tsx

**文件**: `islands/SidebarToggle.tsx`
**职责**: 移动端侧边栏汉堡菜单。

```
State:
  open: boolean (default false)

Behavior:
  - 仅在 lg 以下显示 (lg:hidden)
  - 点击 toggle sidebar 的 CSS classes (max-lg:fixed / max-lg:hidden)
  - 打开时显示遮罩层 #sidebar-overlay
  - 点击遮罩层关闭 sidebar
  - Icon: open→close, closed→menu

Mount:
  DemoV1Layout 顶栏左侧 <SidebarToggle client:load />
```

### TaskTracker.tsx

**文件**: `islands/TaskTracker.tsx`
**职责**: 任务追踪器，支持 Done/Skip 交互。

```
Props:
  showAll?: boolean    — 是否显示所有任务
  demo?: boolean       — 是否使用 mock 数据

State:
  tasks: DailyTask[]
  loading: boolean
  error: string | null

Behavior:
  - demo mode: 使用 mockTasks，本地状态切换
  - api mode: 调用 api.tasks.daily() / api.tasks.complete() / api.tasks.skip()
  - 进度条: completed/total 百分比
  - 任务卡片: title + action_type badge + Done/Skip buttons
  - 完成列表: line-through + opacity-60
  - 空状态: "No tasks for today"
  - 错误状态: 红色边框 + Retry 按钮

Mount:
  demov1.1.astro (dashboard) <TaskTracker demo client:load />
  demov1.1-tasks.astro <TaskTracker demo showAll client:load />
```

### ChatPanel.tsx / PortfolioChart.tsx / StrategyWorkspace.tsx

**文件**: `islands/ChatPanel.tsx`, `islands/PortfolioChart.tsx`, `islands/StrategyWorkspace.tsx`
**状态**: 预留组件，当前为空壳或未使用。

---

## Styles

### design-tokens-v2.css

**文件**: `styles/design-tokens-v2.css`
**职责**: 设计 Token 定义，支持暗/亮双主题。

```
Token Categories:
  --color-bg-*         — 背景色
  --color-surface-*    — 面板/卡片表面色
  --color-text-*       — 文字色 (heading, text, muted, faint)
  --color-border-*     — 边框色
  --color-primary-*    — 主色 (primary, primary-dark)
  --color-secondary    — 辅助色
  --color-accent-*     — 强调色 (accent, accent-dark)
  --color-warning      — 警告色
  --color-danger       — 危险色
  --shadow-*           — 阴影

Theme Switch:
  :root { ... }            — Dark theme (default)
  html:not(.dark) { ... }  — Light theme overrides
```

### global.css

**文件**: `styles/global.css`
**职责**: 全局样式、动画定义。

```
Key Definitions:
  - @keyframes toast-in    — Toast 入场动画
  - @keyframes pulse-glow  — 脉冲发光效果
  - .btn-press             — 按钮按压效果 (active:scale-95)
  - .btn-glow              — 按钮发光效果
  - .msg-enter             — 消息入场动画
  - scroll-smooth          — 平滑滚动
  - focus-visible           — 全局焦点样式
```
