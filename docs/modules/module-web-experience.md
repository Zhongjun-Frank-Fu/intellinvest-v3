# Module: Web Experience (M-01)

> **关联文档**: [Charter §12.1](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-05 AI Orchestration Flow](../cc/cc-ai-orchestration-flow.md) · [CC-07 Report Generation](../cc/cc-report-generation-flow.md) · [M-02 Identity](module-identity-access.md) · [M-03 Strategy](module-strategy.md) · [M-04 Task](module-tactic-task.md) · [M-05 Portfolio](module-portfolio-execution.md) · [M-06 Market](module-market-intelligence.md) · [M-07 Reporting](module-reporting.md) · [M-08 AI Orchestration](module-ai-orchestration.md) · [M-10 Community](module-community.md)
>
> **DemoV1.1 前端实现文档**: [MODULE_SPEC](../../docs_demo/MODULE_SPEC.md) · [CC_SPEC](../../docs_demo/CC_SPEC.md) · [TECH_SPEC](../../docs_demo/TECH_SPEC.md) · [GAP_ANALYSIS](../../docs_demo/FRONTEND_BACKEND_GAP_ANALYSIS.md)

## 1. Purpose

提供用户与系统交互的前端框架，基于 Astro + React Islands 架构，统一管理页面路由、渲染策略、UI 状态与交互体验。本模块不拥有任何 canonical data，是纯消费方。

## 2. Responsibilities

- Astro 页面框架与路由管理
- 渲染策略决策（SSG / SSR / CSR per page）
- React Islands 的挂载与 hydration 管理
- 全局 UI 状态管理（theme, navigation, toast, modal）
- 前端 API 调用层（统一 fetch wrapper + error handling）
- 乐观更新与缓存管理（本地 store = UI cache，非 SSOT）
- 设计系统组件库消费（from packages/ui）
- 响应式布局与移动端适配
- 前端错误捕获与上报
- Chat UI（AI Advisor 交互界面）
- SmartDock（每日任务检查清单浮动面板）

## 3. Non-Responsibilities

- **不**拥有任何 canonical data（所有业务真相来自 API）
- **不**做业务逻辑判断（审批、校验等由后端模块负责）
- **不**直接调用 LLM API（通过 API 层→ AI Orchestration）
- **不**存储敏感数据（token 存 httpOnly cookie，不存 localStorage）
- **不**负责 API 路由或后端逻辑（apps/api 负责）
- **不**管理 UI 组件库本身（packages/ui 负责组件定义）

## 4. Owned Canonical Objects

本模块不拥有 canonical objects。

| 概念           | 类型         | 说明                                       |
| -------------- | ------------ | ------------------------------------------ |
| (无)           | -            | Web Experience 是纯消费方，不拥有 domain data |

## 5. Read Models / Projections (消费方)

| Projection           | 数据来源模块                        | 页面 / 组件                |
| -------------------- | ----------------------------------- | -------------------------- |
| PortfolioSummary     | Portfolio & Execution               | Dashboard, Portfolio Page  |
| TodayChecklist       | Tactic & Task                       | SmartDock, Dashboard       |
| CurrentMarketState   | Market Intelligence                 | Dashboard                  |
| LatestReport         | Reporting                           | Dashboard, Reports Page    |
| StrategyOverview     | Strategy                            | Strategy Workspace         |
| PendingApprovals     | Portfolio & Execution               | Dashboard, Notification    |
| StrategyGallery      | Community                           | Community Workshop         |
| Leaderboard          | Community                           | Community Workshop         |
| NewsFeed             | Market Intelligence                 | Dashboard, Chat            |
| UserProfile          | Identity & Access                   | Settings, Onboarding       |

## 6. Public Contracts

### 6.1 Pages (页面定义) — 32 Production Pages

> 更新于 2026-03-25，与实际 `apps/web/src/pages/` 完全同步。

**公开页面（无需认证）**

| 页面 | 路由 | 渲染 | 数据源 |
|------|------|------|--------|
| Landing | `/` | SSG | 静态内容 |
| Login | `/login` | SSG | Identity API |
| Register | `/register` | SSG | Identity API |
| Forgot Password | `/forgot-password` | SSG | Identity API |

**核心业务页面（需认证）**

| 页面 | 路由 | 渲染 | 数据源 | 所属模块 |
|------|------|------|--------|----------|
| Dashboard | `/dashboard` | SSR | Portfolio + Task + Strategy | M-01 |
| Goals | `/goals` | CSR | Strategy Module (goals API) | M-03 |
| Goal Detail | `/goals/detail` | CSR | Strategy Module | M-03 |
| Strategies | `/strategies` | CSR | Strategy Module | M-03 |
| Strategy Detail | `/strategies/detail` | CSR | Strategy Module | M-03 |
| Strategy SSG | `/strategies/[id]` | SSG→redirect | → `/strategies/detail?id=` | M-03 |
| Tasks | `/tasks` | CSR | Task Module | M-04 |
| Task Detail | `/tasks/detail` | CSR | Task Module | M-04 |
| Portfolio | `/portfolio` | CSR | Portfolio Module | M-05 |
| Execution | `/execution` | CSR | Execution Module | M-05 |
| Activity | `/activity` | CSR | Audit Module | M-11 |
| Reports | `/reports` | CSR | Reporting Module | M-07 |
| Report Detail | `/reports/detail` | CSR | Reporting Module | M-07 |
| Return Metric | `/reports/metrics/return` | CSR | Reporting Module | M-07 |
| Risk Metric | `/reports/metrics/risk` | CSR | Reporting Module | M-07 |
| Sector Metric | `/reports/metrics/sector` | CSR | Reporting Module | M-07 |
| Sharpe Metric | `/reports/metrics/sharpe` | CSR | Reporting Module | M-07 |
| Chat | `/chat` | CSR | Chat API + AI Orchestration | M-08/M-13 |
| Community | `/community` | CSR | Community Module | M-10 |
| Settings | `/settings` | CSR | Identity Module | M-02 |
| Onboarding | `/onboarding` | CSR | Identity Module | M-02 |

**市场数据页面（公开 API，布局需认证）**

| 页面 | 路由 | 渲染 | 数据源 |
|------|------|------|--------|
| Market | `/market` | CSR | Market Module (public API) |
| Market Movers | `/market/movers` | CSR | Market Module |
| Market News | `/market/news` | CSR | Market Module |
| Market Sectors | `/market/sectors` | CSR | Market Module |
| Sector Detail | `/market/sectors/detail` | CSR | Market Module |
| Stock Detail | `/market/stock` | CSR | Market Module |

**学习页面**

| 页面 | 路由 | 渲染 | 数据源 |
|------|------|------|--------|
| Education Hub | `/learn` | SSG | 静态内容（Coming Soon） |

### 6.2 Islands (交互组件) — 84 React Islands

> 更新于 2026-03-25，与实际 `apps/web/src/islands/` 完全同步。

**全局 Islands（Layout 级）**

| Island | 位置 | 类型 | 数据源 |
|--------|------|------|--------|
| SmartDock | 全局浮动 | CSR (persistent) | Task + Portfolio |
| ChatSidebar | ProdLayout 侧栏 | CSR (client:load) | Conversation API |
| Toast | 全局 | CSR (event-driven) | UI event |
| SidebarToggle | ProdLayout 头部 | CSR | UI state |
| ThemeToggle | ProdLayout 头部 | CSR | localStorage |
| ErrorBoundary | 包裹各 island | CSR | Error catch |
| ApprovalBanner | Dashboard | CSR (event-driven) | Execution API |
| MarketTicker | Dashboard | CSR (polling) | Market API |

**业务 Islands（页面级）**

| Island | 页面 | 类型 | API 调用 |
|--------|------|------|----------|
| AuthForm | /login, /register | CSR (form) | api.auth.* |
| OnboardingWizard | /onboarding | CSR (multi-step) | api.auth.* |
| GoalManager | /goals | CSR (CRUD) | api.goals.* |
| GoalDetail | /goals/detail | CSR (detail+edit) | api.goals.* |
| StrategyManager | /strategies | CSR (CRUD+AI) | api.strategies.* |
| StrategyDetail | /strategies/detail | CSR (detail) | api.strategies.* |
| StrategyWorkspace | — (unused) | CSR | api.strategies.* |
| StrategyPortfolioLink | /strategies/detail | CSR | api.portfolio.* |
| TacticList | /strategies/detail | CSR (CRUD) | api.strategies.tactics |
| TaskManager | /tasks | CSR (CRUD+gen) | api.tasks.* |
| TaskTracker | /tasks | CSR (checklist) | api.tasks.* |
| TaskCalendar | /tasks | CSR (calendar) | api.tasks.* |
| PortfolioManager | /portfolio | CSR (CRUD) | api.portfolio.* |
| PortfolioChart | /portfolio | CSR (chart) | api.portfolio.* |
| PortfolioDashboard | /portfolio | CSR (overview) | api.portfolio.* |
| ConductDashboard | /execution | CSR (approval) | api.execution.* |
| ChatPanel | /chat | CSR (streaming) | api.chat.stream |
| MarketDashboard | /market | CSR (multi-panel) | api.market.* |
| ReportDetail | /reports/detail | CSR (viewer) | api.reports.* |
| GenerationProgress | /strategies (modal) | CSR (SSE) | AI Orchestration |

**Market Islands（市场子页面）— 10 个**

| Island | 页面 | 功能 |
|--------|------|------|
| HeroCarousel | /market | 滑动指标展示 |
| MarketMovers | /market | 涨跌榜摘要 |
| MoversDetail | /market/movers | 涨跌榜详情 |
| NewsDetail | /market/news | 新闻详情 |
| SectorHeatmap | /market | 板块热力图 |
| SectorDeepDive | /market/sectors | 板块深度分析 |
| SectorsDetail | /market/sectors/detail | 单板块详情 |
| StockDetail | /market/stock | 个股详情 |
| StockQuoteSearch | /market (侧栏) | 实时报价搜索 |
| TechnicalIndicators | /market (侧栏) | 技术指标面板 |

**Community Islands — 4 个**

| Island | 页面 | 功能 |
|--------|------|------|
| StrategyGallery | /community | 策略画廊列表 |
| LeaderboardPanel | /community | 排行榜 |
| CloneDialog | /community (modal) | 策略克隆 |
| ReviewForm | /community (modal) | 策略评价 |
| PublishDialog | /strategies (modal) | 策略发布 |

**Card Islands（Chat AI 回复渲染）— 28 个**

| 分类 | Islands |
|------|---------|
| 基础设施 | CardRenderer, CardShell, CardAction, CardForm, FormField |
| 策略类 | StrategyCard, StrategySetupFormCard, StrategyEditFormCard, StrategyRefineCard |
| 目标类 | GoalProgressCard, GoalSetupFormCard, GoalEditFormCard |
| 任务类 | TaskPlanCard, TaskTodayCard, TaskSummaryCard, TaskGeneratedCard, TaskCompletedCard, TaskCreateFormCard, TaskEditFormCard |
| 持仓类 | HoldingsTable, RebalanceCard, PerformanceCard |
| 市场类 | MarketAnalysisCard, StockAnalysisCard, NewsImpactCard, MomentumCard, SectorHeatmap |
| 报告类 | ReportListCard, BacktestResultCard, ComparisonTableCard |
| 其他 | DividendAnalysisCard, EarningsPreview, MacroDashboardCard, ComplianceCard, RiskCard |

**Chart Islands — 6 个**

| Island | 图表类型 |
|--------|----------|
| CandlestickChart | K 线图 |
| OHLCChart | OHLC 柱状图 |
| HeikinAshiChart | 平均 K 线 |
| RenkoChart | 砖型图 |
| FootprintChart | 足迹图 |
| KagiChart | 卡吉图 |

### 6.3 Frontend Events (UI 层事件，非 domain events)

| Event                    | 触发时机                     | 处理                        |
| ------------------------ | ---------------------------- | --------------------------- |
| auth.session.expired     | JWT 过期                     | 跳转登录页                  |
| api.error.unhandled      | API 返回非预期错误           | 显示 toast + 上报           |
| task.optimistic.update   | 用户标记任务完成（乐观更新） | 更新本地 store → 等待确认   |
| approval.new             | SSE/polling 检测到新审批     | 显示 ApprovalBanner         |

#### 6.3.1 Frontend Event Gateway 契约（MOD-012）

前端 UI 事件与后端 Domain Events 的映射关系：

| 前端事件 | 触发的后端操作 | 确认的后端事件 | 冲突处理 |
|----------|---------------|---------------|---------|
| `task.optimistic.update` | `PATCH /api/v3/daily-tasks/{id}/status` | `daily-task.status.changed` | 后端 409 → rollback 本地状态 + toast 提示 |
| `approval.new` | (被动接收) | `execution.intent.proposed` | — |
| `auth.session.expired` | `POST /api/v3/auth/refresh` | — | refresh 失败 → 跳转登录 |
| `strategy:changed` (local) | — | — | invalidate SWR 缓存（§25.7） |

**乐观更新回滚规则**：
- 前端乐观更新后启动 **3s 超时计时器**
- 后端操作成功 → 用后端返回值替换本地值
- 后端操作失败（409/422/500）→ rollback 本地状态 + 显示错误 toast
- 超时 → 保持乐观值但显示 warning badge，下次数据刷新时自动同步

## 7. Inbound Dependencies

| 依赖模块            | 依赖内容                             | 通信方式       |
| ------------------- | ------------------------------------ | -------------- |
| Identity & Access   | 认证状态、UserProfile                | API 查询       |
| Strategy            | Strategy、StrategyVersion            | API 查询       |
| Tactic & Task       | DailyTask、TodayChecklist            | API 查询       |
| Portfolio           | Portfolio、Position、PendingApprovals | API 查询      |
| Market Intelligence | MarketSnapshot、NewsFeed             | API 查询       |
| Reporting           | Report、ReportVersion                | API 查询       |
| Community           | PublishedStrategy、Leaderboard       | API 查询       |
| AI Orchestration    | Chat 响应（streaming）               | API (SSE)      |

## 8. Outbound Dependencies

| 目标模块           | 提供内容                           | 通信方式       |
| ------------------ | ---------------------------------- | -------------- |
| (无)               | Web Experience 不向后端提供数据    | -              |

> Web Experience 是纯消费方。所有写操作通过 API Command 发出，不暴露自身数据。

## 9. State Machine

Web Experience 无 domain 状态机。以下为 UI 层状态管理：

### 认证状态

```
    anonymous ──login──> authenticated ──logout──> anonymous
                              │              │
                              │              └──session_expired──> anonymous
                              │
                              ├─ onboarding_status = 'pending'
                              │   → 路由守卫强制跳转 /onboarding/*
                              │   → 完成后 onboarding_status = 'completed'
                              │
                              └─ onboarding_status = 'completed'
                                  → 允许访问所有认证页面
```

### 页面加载状态

```
    idle ──fetch──> loading ──success──> ready
                      │
                      └──error──> error_state ──retry──> loading
```

---

## Sub-Documents (拆分于 2026-03-25)

> 以下章节已拆分为独立文档以提高可维护性。原始章节编号保持不变。

| 子文档 | 编号 | 路径 | 内容 |
|--------|------|------|------|
| **M-01b Chat System** | §25 | [module-web-experience-chat-spec.md](module-web-experience-chat-spec.md) | Chat BFF、会话生命周期、ChatPanel UI、Action 集成、策略上下文 |
| **M-01c UI Patterns** | §10-14, §21-22 | [module-web-experience-ui-patterns.md](module-web-experience-ui-patterns.md) | Error modes、Loading/Skeleton、AI 生成 UI、表单验证、导航 |
| **M-01d Pages & Features** | §18-20, §23-24, §28-30 | [module-web-experience-pages-features.md](module-web-experience-pages-features.md) | 冲突解决、实时更新、状态管理、Settings、Community、空状态 CTA |
| **M-01e Notifications** | §15-17, §26-27 | [module-web-experience-notifications.md](module-web-experience-notifications.md) | 通知 & SmartDock、引导流程、错误消息、上下文传递 |

---

> **以下为拆分前的原始内容（保留用于向后兼容引用）**
> **新读者请直接阅读上方子文档。**

## 10. Error Modes

| 错误场景                         | 错误码   | 处理策略                             |
| -------------------------------- | -------- | ------------------------------------ |
| API 不可达                       | (前端)   | 显示 offline banner + 使用缓存数据   |
| JWT 过期                         | 401      | 尝试 refresh → 失败则跳转登录       |
| API 返回 422                     | 422      | 显示字段级表单错误                   |
| API 返回 500                     | 500      | 显示通用错误 toast + 上报           |
| SSR 渲染失败                     | (构建)   | Fallback 到 CSR 或显示错误页         |
| Island hydration 失败            | (前端)   | 显示 fallback UI + 上报             |
| Chat streaming 中断              | (前端)   | 显示重试按钮                         |

## 11. Quality Constraints

- **性能**：LCP < 2.5s (SSG pages)；LCP < 3.5s (SSR pages)；FID < 100ms
- **可访问性**：遵循 WCAG 2.1 AA 标准
- **响应式**：支持 mobile (375px+)、tablet (768px+)、desktop (1280px+)
- **离线容忍**：短时网络中断不丢失用户输入（本地暂存）
- **安全**：XSS 防护（DOMPurify）；CSRF token；CSP header
- **Bundle size**：初始 JS < 100KB gzipped（Islands 按需加载）
- **SEO**：Landing + Education 页面完整 SSG，有 structured data
- **可测试性**：
  - 单元测试：React Islands 使用 `@testing-library/react` 测试交互逻辑，覆盖率 ≥ 80%
  - 组件测试：Storybook 隔离渲染每个 Island，验证 props/state 组合
  - E2E 测试：Playwright 覆盖核心用户旅程（Onboarding → Dashboard → Task → Portfolio）
  - a11y 测试：axe-core 自动扫描 + Lighthouse CI accessibility score ≥ 0.9
  - 性能测试：Lighthouse CI 验证 LCP/FID/CLS 目标；size-limit 验证 bundle 大小
  - Mock 策略：API 层使用 MSW (Mock Service Worker) 拦截，不依赖后端服务

## 12. SSR Data Prefetch Pattern

> **覆盖 QAR Gap**: G-01-04 (SSR 数据预取模式)

### 12.1 问题

Dashboard 等 SSR 页面需要从多个模块获取数据（Portfolio + Task + Strategy + Market）。串行请求会导致 LCP > 3.5s。

### 12.2 并行数据加载模式

```typescript
// apps/web/src/pages/dashboard.astro
---
import { assertAuth } from '../middleware/auth';
const user = await assertAuth(Astro.request);

// 并行发起所有数据请求
const [portfolio, todayTasks, strategy, market, pendingApprovals] = await Promise.allSettled([
  api.portfolio.getSummary(user.id),
  api.tasks.getToday(user.id),
  api.strategy.getActive(user.id),
  api.market.getLatestSnapshot(),
  api.portfolio.getPendingApprovals(user.id),
]);

// 每个结果独立处理（一个失败不影响其他）
const data = {
  portfolio: portfolio.status === 'fulfilled' ? portfolio.value : null,
  todayTasks: todayTasks.status === 'fulfilled' ? todayTasks.value : null,
  strategy: strategy.status === 'fulfilled' ? strategy.value : null,
  market: market.status === 'fulfilled' ? market.value : null,
  pendingApprovals: pendingApprovals.status === 'fulfilled' ? pendingApprovals.value : null,
};
---
<DashboardLayout data={data} />
```

### 12.3 数据加载策略矩阵

| 页面 | 并行请求数 | 超时 | 降级行为 |
|------|-----------|------|----------|
| Dashboard | 5 | 3s (per request) | 失败区域显示 skeleton + retry |
| Strategy Workspace | 2 | 3s | 失败显示 error banner |
| Task Tracker | 2 | 3s | 失败显示 empty state + retry |
| Portfolio | 3 | 3s | 失败显示 stale data indicator |
| Reports | 1 | 5s | 失败显示 error page |
| Community | 2 | 3s | 失败显示 empty gallery |

### 12.4 Stale-While-Revalidate (客户端)

SSR 首屏加载后，Islands 接管数据刷新：

```typescript
// React Island: PortfolioSummary
function usePortfolio() {
  return useSWR('/api/portfolios/summary', fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    dedupingInterval: 30_000,  // 30s 内不重复请求
    fallbackData: serverData,  // SSR 注入的初始数据
  });
}
```

---

## 13. Error State UI Patterns

> **覆盖 QAR Gap**: G-07-02 (错误状态 UI 模式)

### 13.1 Error State 分类

| 类型 | 触发条件 | UI 表现 | 用户操作 |
|------|----------|---------|----------|
| **Network Error** | API 不可达 / timeout | 全局 offline banner (顶部) | 自动重试 / 手动刷新 |
| **Auth Error** | 401 / token expired | 重定向到登录页 | 重新登录 |
| **Server Error** | 500 / 503 | Toast 通知 + 区域 error state | 手动重试 |
| **Validation Error** | 422 | 字段级红色提示 | 修正输入 |
| **Business Error** | 409 / 403 | 内联错误消息 | 按提示操作 |
| **AI Degraded** | AI fallback / degraded=true | 降级标记 badge | 可接受降级结果或重试 |
| **Partial Failure** | Dashboard 部分数据加载失败 | 失败区域 skeleton + retry 按钮 | 重试单个区域 |

### 13.2 全局 Error Boundary

```tsx
// packages/ui/src/components/ErrorBoundary.tsx
function ErrorBoundary({ children, fallback }: Props) {
  return (
    <ReactErrorBoundary
      fallbackRender={({ error, resetErrorBoundary }) => (
        <ErrorPanel
          title="Something went wrong"
          message={error.message}
          onRetry={resetErrorBoundary}
        />
      )}
    >
      {children}
    </ReactErrorBoundary>
  );
}
```

### 13.3 API Error Handler（统一）

```typescript
// apps/web/src/lib/api-client.ts
async function handleAPIError(response: Response) {
  const body = await response.json();

  switch (response.status) {
    case 401:
      // 尝试 refresh → 失败则 redirect
      const refreshed = await tryRefreshToken();
      if (!refreshed) window.location.href = '/login';
      break;

    case 422:
      // 返回字段级错误给 form
      throw new ValidationError(body.error.details);

    case 429:
      // 显示 rate limit toast
      toast.warn(`请求过于频繁，${body.error.details.retry_after}s 后重试`);
      break;

    case 500:
    case 503:
      // 全局 error toast
      toast.error('服务暂时不可用，请稍后重试');
      reportError(body.error);
      break;
  }
}
```

### 13.4 Offline 检测与处理

```typescript
// 网络状态监听
window.addEventListener('online', () => {
  hideBanner('offline');
  // 自动重新加载当前页面数据
  revalidateAll();
});

window.addEventListener('offline', () => {
  showBanner('offline', {
    message: '网络连接已断开，部分功能不可用',
    persistent: true,
  });
});
```

### 13.5 降级 UI 标记

当 AI 返回 `degraded: true` 或 `fallback_used: true` 时：

```tsx
// DegradedBadge 组件
<div className="flex items-center gap-2">
  <Badge variant="warning" size="sm">
    ⚠️ 降级结果
  </Badge>
  <Tooltip content="AI 服务暂时异常，结果可能不完整。你可以稍后重新生成。">
    <InfoIcon />
  </Tooltip>
</div>
```

---

## 14. Loading & Skeleton States

> **覆盖 QAR Gap**: G-07-03 (Loading/skeleton 状态规范)

### 14.1 Loading 状态分类

| 场景 | 等待时间 | UI 模式 | 说明 |
|------|----------|---------|------|
| **页面导航** | < 500ms | 顶部 progress bar (NProgress) | 全局导航指示 |
| **数据加载** | < 2s | Skeleton placeholder | 保持布局稳定 |
| **表单提交** | < 1s | Button spinner + disabled | 防双击 |
| **AI 生成** | 5-30s | Streaming progress UI | 流式内容呈现 |
| **文件上传** | 变长 | Progress bar + percentage | 明确进度 |

### 14.2 Skeleton 组件

```tsx
// packages/ui/src/components/Skeleton.tsx
// 与最终 UI 同结构的灰色占位块
<Skeleton variant="text" width="60%" />       // 文字行
<Skeleton variant="rect" height={200} />      // 矩形区域
<Skeleton variant="circle" size={48} />       // 圆形头像

// 组合 Skeleton
<PortfolioSkeleton />     // 持仓卡片骨架
<TaskListSkeleton />      // 任务列表骨架
<ChartSkeleton />         // 图表骨架
```

### 14.3 AI 生成 Streaming UI

策略 / 报告生成（5-30s）需要特殊处理：

```
┌────────────────────────────────────────┐
│  ✨ 正在生成投资策略...                │
│                                        │
│  ████████████░░░░░░  65%               │  ← Progress bar
│                                        │
│  📊 资产配置分析 ✅                     │  ← 已完成步骤
│  📈 风险参数设定 ✅                     │
│  📝 执行建议生成中...                   │  ← 当前步骤
│  ⏳ 理由说明                            │  ← 待处理
│                                        │
│  预计剩余 8 秒                          │
└────────────────────────────────────────┘
```

**实现方式：**

```typescript
// Chat-style streaming
const stream = await api.ai.streamGenerate(request);
for await (const chunk of stream) {
  // 逐步更新 UI
  setContent(prev => prev + chunk.text);
  setProgress(chunk.progress); // 0-100
}
```

### 14.4 Optimistic UI（乐观更新）

适用于低延迟写操作（任务完成、审批确认等）：

```typescript
// 用户点击"完成任务"
async function completeTask(taskId: string) {
  // 1. 立即更新 UI（乐观）
  updateTaskInStore(taskId, { status: 'completed' });

  try {
    // 2. 发送 API 请求
    await api.tasks.complete(taskId);
  } catch (error) {
    // 3. 失败回滚
    updateTaskInStore(taskId, { status: 'pending' });
    toast.error('操作失败，请重试');
  }
}
```

### 14.5 Empty State

数据为空时的友好提示：

| 场景 | Empty State |
|------|-------------|
| 无策略 | 插图 + "开始创建你的第一个投资策略" + CTA 按钮 |
| 无今日任务 | 插图 + "今天没有待办任务，休息一下吧！" |
| 无持仓 | 插图 + "连接你的券商账户开始跟踪" + CTA 按钮 |
| 无报告 | 插图 + "报告将在第一周结束后自动生成" |

---

## 15. Open Questions

- [ ] 是否需要 PWA / Service Worker？— 建议 M3 阶段评估
- [x] Chat UI 是否支持多会话？— v3 初期单会话，会话生命周期已在 §25.2 定义（30 天 TTL、200 条上限、清除重建）
- [x] SmartDock 是否在所有页面显示？— 仅认证页面显示，含审批通知 badge（见 §16）
- [x] SSR 数据预取模式？— 已在 §12 定义（Promise.allSettled 并行 + stale-while-revalidate）
- [x] 错误状态 UI？— 已在 §13 定义（7 种错误类型 + 统一 handler）
- [x] Loading / skeleton 状态？— 已在 §14 定义（5 种 loading 模式 + AI streaming UI）
- [x] 是否使用 SSE 还是 polling 接收实时更新？— 分层策略已在 §19 定义
- [x] 前端状态管理库？— 已在 §20 定义（SWR + Zustand）
- [ ] 是否需要 i18n？— v3 初期英文 + 中文，使用 Astro i18n
- [ ] 是否需要 Dark Mode？— v3 初期不实现，设计系统预留 CSS variables（见 §20.3）

---

## 16. Global Notification & SmartDock Extension

> **覆盖 UX Gap**: UX-02 (全局通知机制)

### 16.1 SmartDock 扩展

SmartDock 作为全局浮动面板，扩展为通知中心入口：

```
SmartDock 结构：
┌───────────────────────────────┐
│  📋 Today's Tasks         (3) │  ← TodayChecklist
│  ─────────────────────────── │
│  ☐ Buy SPY x 5               │
│  ☐ Review portfolio allocation│
│  ✅ Check market sentiment    │
│  ─────────────────────────── │
│  ⚡ Pending Approvals     (1) │  ← 审批通知区
│  ─────────────────────────── │
│  🔔 Buy AAPL x 10 — Approve? │
│     [Approve] [Reject] [View] │
│  ─────────────────────────── │
│  📊 New Report Available      │  ← 系统通知区
└───────────────────────────────┘
```

| 区域 | 数据源 | 刷新策略 |
|------|--------|----------|
| Today's Tasks | Task Module (`getToday`) | SWR 30s |
| Pending Approvals | Portfolio Module (`listPendingApprovals`) | SWR 15s |
| System Notifications | 本地队列（report.ready, conflict.detected 等） | 事件驱动 |

### 16.2 通知 Badge

SmartDock 收起时显示数字 badge：

```
Desktop: 右下角浮动按钮 + badge
  📋 [3]  ← 待办任务数 + 待审批数

Mobile: 底部 sheet 最小化态 + badge
  拖动展开
```

### 16.3 通知事件映射

| Domain Event | 通知类型 | 显示位置 |
|-------------|----------|----------|
| `execution.intent.proposed` | 审批通知 | SmartDock 审批区 + Toast |
| `execution.intent.expired` | 过期提醒 | Toast warning |
| `report.version.generated` | 报告就绪 | SmartDock 通知区 + Toast |
| `daily-task.conflict.detected` | 冲突告警 | SmartDock 任务区 + Toast warning |
| `daily-task.batch.created` | 任务就绪 | SmartDock 任务区刷新 |

---

## 17. Onboarding Flow

> **覆盖 UX Gap**: UX-03 (Onboarding 流程)

### 17.1 Onboarding 步骤

| Step | 页面 | 收集数据 | 必填 |
|------|------|----------|------|
| 1. Welcome | /onboarding/welcome | (无) | - |
| 2. Experience | /onboarding/experience | `experience_level` (beginner/intermediate/expert) | 是 |
| 3. Risk Profile | /onboarding/risk | `risk_tolerance` (conservative/moderate/aggressive) | 是 |
| 4. Investment Plan | /onboarding/plan | `investment_horizon`, `monthly_budget` | 是 |
| 5. Broker Connect | /onboarding/connect | `connector_account_id` (optional) | 否 |
| 6. First Goal | /onboarding/goal | `UserGoal` (title, description) | 否（可跳过） |

### 17.2 路由守卫

```typescript
// middleware/onboarding-guard.ts
if (user.onboarding_status !== 'completed') {
  // 允许访问的页面
  const allowed = ['/onboarding', '/settings', '/api'];
  if (!allowed.some(p => url.startsWith(p))) {
    return redirect('/onboarding/welcome');
  }
}
```

### 17.3 完成后行为

> 首策略自动激活流程详见 CC-06 §2.6。

```
Step 6 完成（或跳过）
    │
    ├─ 调用 completeOnboarding API
    ├─ 如果用户创建了 Goal：
    │   → generateStrategy + 首策略自动激活（CC-06 §2.6）
    │   → 跳转 /strategy/[id] 展示 GenerationProgress（§21）
    │   → 生成完成后自动跳转 /dashboard
    │   → SmartDock 显示首批 DailyTask
    │
    ├─ 如果用户跳过 Goal：
    │   → 跳转 /dashboard（显示 empty state + CTA，见 §29）
    │
    └─ emit: user.onboarding.completed
```

---

## 18. Conflict Resolution UI

> **覆盖 UX Gap**: UX-04 (跨策略冲突解决)

### 18.1 冲突展示

```
SmartDock / Task Tracker — 冲突任务展示：

┌──────────────────────────────────────────┐
│  ⚠️ Conflict: SPY                        │
│  ─────────────────────────────────────── │
│  Strategy A "Growth": Buy SPY x 10       │
│  Strategy B "Income": Sell SPY x 5       │
│  ─────────────────────────────────────── │
│  [Keep Buy] [Keep Sell] [Skip Both]      │
│  [Custom...] ← 打开自定义输入            │
└──────────────────────────────────────────┘
```

### 18.2 冲突类型 UI 规则

| 冲突类型 | 视觉标记 | 阻塞执行？ |
|----------|----------|-----------|
| 方向冲突 (buy+sell) | 红色边框 + ⚠️ | 是 — 必须解决 |
| 重复任务 | 黄色边框 + 🔁 | 是 — 选择合并或保留一个 |
| 数量矛盾 | 黄色边框 + ⚠️ | 是 — 必须选择 |
| 预算超限 | 黄色 banner（非阻塞） | 否 — 警告但不阻塞 |

### 18.3 解决流程

```
用户选择解决方案
    │
    ├─ resolveConflict { daily_task_id, resolution: "keep" | "skip" | "custom", custom_fields? }
    │
    ├─ 被跳过的任务 → status = "skipped" (conflict_resolved)
    ├─ 被保留的任务 → 恢复正常状态
    ├─ 写入 AuditEvent（冲突解决记录）
    └─ SmartDock 刷新
```

---

## 19. Real-time Update Strategy

> **覆盖 UX Gap**: UX-06 (统一实时更新策略)

### 19.1 分层策略

| Tier | 机制 | 刷新间隔 | 适用组件 |
|------|------|----------|----------|
| **Tier 1: SSE** | Server-Sent Events | 实时 | ChatPanel streaming, GenerationProgress |
| **Tier 2: Short Polling** | SWR refreshInterval | 15s | SmartDock (approvals), ApprovalBanner |
| **Tier 3: Standard SWR** | SWR dedupingInterval | 30-60s | MarketTicker, PortfolioChart |
| **Tier 4: On-demand** | SWR revalidateOnFocus | 用户触发 | TaskCalendar, StrategyEditor, Reports |

### 19.2 SWR 配置矩阵

```typescript
// apps/web/src/lib/swr-configs.ts
export const swrConfigs = {
  // Tier 2: 高频刷新
  pendingApprovals: {
    refreshInterval: 15_000,
    dedupingInterval: 10_000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
  },
  todayChecklist: {
    refreshInterval: 30_000,
    dedupingInterval: 15_000,
    revalidateOnFocus: true,
  },

  // Tier 3: 标准刷新
  portfolioSummary: {
    refreshInterval: 60_000,
    dedupingInterval: 30_000,
    revalidateOnFocus: true,
  },
  marketSnapshot: {
    refreshInterval: 60_000,
    dedupingInterval: 30_000,
  },

  // Tier 4: 按需刷新
  strategy: {
    dedupingInterval: 120_000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
  },

  // 不可变数据: 不刷新
  reportVersion: {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
  },
} as const;
```

### 19.3 市场数据陈旧指示器

```tsx
// MarketTicker 陈旧检测
function StalenessIndicator({ lastUpdated }: { lastUpdated: Date }) {
  const staleMinutes = (Date.now() - lastUpdated.getTime()) / 60_000;

  if (staleMinutes > 15) return <Badge variant="error">Stale</Badge>;
  if (staleMinutes > 5)  return <Badge variant="warning">Delayed</Badge>;
  return <Badge variant="success">Live</Badge>;
}
```

### 19.4 未来演进

M5+ 阶段可将 Tier 2 升级为 WebSocket，减少轮询开销。

---

## 20. State Management

> **覆盖 UX Gap**: UX-22 (状态管理决策)

### 20.1 Server State: SWR

所有 API 数据通过 SWR hooks 管理（缓存、重验证、乐观更新）。

```typescript
// 示例: usePortfolio hook
function usePortfolio(portfolioId: string) {
  return useSWR(
    `/api/portfolios/${portfolioId}/summary`,
    fetcher,
    swrConfigs.portfolioSummary,
  );
}
```

### 20.2 Client State: Zustand

UI 本地状态通过 Zustand store 管理（轻量、与 Astro Islands 兼容）。

```typescript
// apps/web/src/stores/ui-store.ts
interface UIStore {
  // Theme
  theme: 'light' | 'dark' | 'system';

  // Navigation
  sidebarCollapsed: boolean;
  smartDockOpen: boolean;

  // Toast queue
  toasts: Toast[];
  addToast: (toast: Toast) => void;
  removeToast: (id: string) => void;

  // Optimistic update rollback queue
  optimisticQueue: OptimisticEntry[];
}
```

### 20.3 Dark Mode 策略

v3 初期不实现 Dark Mode，但设计系统从第一天起使用 CSS custom properties：

```css
/* packages/ui/src/styles/tokens.css */
:root {
  --color-bg-primary: #ffffff;
  --color-text-primary: #111827;
  --color-border: #e5e7eb;
  /* ... */
}

/* M2+ 实现 dark mode 时添加 */
/* [data-theme="dark"] { ... } */
```

### 20.4 Auth State

```typescript
// 认证状态通过 httpOnly cookie（服务端）+ 轻量 context（客户端）管理
interface AuthContext {
  isAuthenticated: boolean;
  userId: string | null;
  onboardingStatus: 'pending' | 'completed';
}
// 不在客户端存储 token — token 仅在 httpOnly cookie 中
```

---

## 21. Multi-step AI Generation UI

> **覆盖 UX Gap**: UX-05 (策略→战术→任务三步生成)

### 21.1 Generation Pipeline Progress

策略激活后触发 Tactic → Task 链式 AI 生成（总计 20-30s），使用 GenerationProgress island：

```
┌──────────────────────────────────────────┐
│  ✨ Setting up your investment plan...    │
│                                           │
│  ✅ Strategy generated                    │  ← Phase 1 完成
│  🔄 Creating action tactics...            │  ← Phase 2 进行中
│  ⏳ Building daily tasks                  │  ← Phase 3 待处理
│                                           │
│  ████████████████░░░░░░  70%              │
│                                           │
│  You can review the strategy while we     │
│  finish setting up your tasks.            │
│  [View Strategy Draft]                    │  ← 非阻塞 CTA
└──────────────────────────────────────────┘
```

### 21.2 步骤状态管理

```typescript
interface GenerationPipeline {
  strategyGeneration: 'pending' | 'running' | 'done' | 'failed';
  tacticGeneration: 'pending' | 'running' | 'done' | 'failed';
  taskGeneration: 'pending' | 'running' | 'done' | 'failed';
}

// 各步骤独立失败不阻塞后续展示
// Strategy 失败 → 显示错误 + 重试
// Tactic 失败 → Strategy 可用 + Tactic 重试
// Task 失败 → Strategy + Tactic 可用 + Task 重试
```

### 21.3 Strategy 修订 UX

```
策略修订交互流程：
  1. 用户点击 [Revise] → 滑出修订面板
  2. 面板内容：
     - 当前策略摘要（只读）
     - "What would you like to change?" 自由文本输入
     - 快捷选项复选框：
       [ ] Increase risk tolerance
       [ ] Shift to more conservative
       [ ] Focus on specific sector
       [ ] Adjust for current market
  3. 提交 → SSE streaming 生成（10-15s）
  4. 并排对比视图：Old version | New version
     - 变更部分高亮
     - 关键指标 delta（allocation %, risk level）
  5. 操作：[Accept New Version] [Keep Current] [Revise Again]
```

---

## 22. Additional UI Patterns

### 22.1 Form Validation

> **覆盖 UX Gap**: UX-15

| 校验类型 | 触发时机 | UI 表现 |
|----------|----------|---------|
| 同步必填 | 字段 blur 时 | 红色边框 + 行内错误文字 |
| 格式校验 | 输入时 (debounced) | 实时提示 |
| 服务端 422 | 提交后 | 映射 `error.details` 到对应字段 + 滚动到首个错误 |
| 金融输入 | 输入时 | 自动格式化（货币、大写 symbol）+ 范围校验 |

```typescript
// 422 错误映射
function mapServerErrors(details: Record<string, string>): FieldErrors {
  // { "quantity": "must be > 0" } → form field 错误
  return Object.fromEntries(
    Object.entries(details).map(([field, message]) => [field, { message }])
  );
}
```

### 22.2 Chat Action Patterns

> **覆盖 UX Gap**: UX-14

| 场景 | AI 响应形式 | 用户操作 |
|------|------------|----------|
| 信息查询 | 纯文本 | 无需操作 |
| 任务修改 | 确认卡片 `[Confirm Change] [Cancel]` | 确认后调用 `patchDailyPlan` |
| 交易建议 | 提案卡片 `[Create Trade Order] [Not now]` | 确认后调用 `proposeExecution` |
| 策略修订 | 确认卡片 `[Revise Strategy] [Cancel]` | 确认后调用 `reviseStrategy`（API 调用，非导航） |
| 目标创建 | 确认卡片 `[Create This Goal] [Not now]` | **用户许可后**调用 `createGoal`；BFF 强制 requires_confirmation=true |
| 策略生成 | 确认卡片 `[Generate Strategy] [Not now]` | 确认后调用 `generateStrategy`；链式生成后台异步 |
| 导航建议 | 链接卡片 `[Go to Portfolio]` | 客户端路由跳转 |

### 22.3 Report Viewer Components

> **覆盖 UX Gap**: UX-13

```
Report 页面组件结构：
  ReportHeader:    类型 badge + 期间 + 综合评分 gauge
  ReportNav:       粘性侧栏，section 锚点链接
  ReportSection:   可折叠卡片（performance/tasks/market/recommendations）
  MetricCard:      圆形 gauge 展示评分 (0-100)
  RecommendationList: 可操作建议，含 [Apply] 按钮
  ReportActions:   [Regenerate] [Export PDF](M3+)

  标记：
    AI 生成 → "AI Generated" badge
    Fallback 报告 → "Basic Report — AI Unavailable" badge

  空态处理（QS-F2F3-04）：
    当 listReports 返回空数组（新用户/无历史报告）时：
    ReportEmptyState:
      插画 + "You don't have any reports yet."
      说明文案: "Reports are generated automatically based on your schedule,
                 or you can generate one now."
      [Generate My First Report] 按钮 → 调用 generateReport（默认 weekly + 最近 7 天）
      [Set Up Report Schedule] 链接 → /settings#reports
    注：Chat navigate 到 /reports/latest 时若无报告，
    路由 fallback 至 /reports 列表页展示 ReportEmptyState。
```

### 22.4 Navigation Structure

> **覆盖 UX Gap**: UX-17

```
Desktop 导航：
  左侧栏（可折叠）：
    - Dashboard    (home icon)
    - Strategy     (compass icon)
    - Tasks        (checklist icon)
    - Portfolio    (wallet icon)
    - Reports      (chart icon)
    - Community    (people icon)
    - Settings     (gear icon, 底部)

  面包屑栏（header 下方）：
    Dashboard > Strategy > "Growth Strategy" > Version 3

Mobile 导航：
  底部 Tab Bar（5 tabs）：
    Dashboard | Tasks | Portfolio | Strategy | More
  "More" 菜单：Reports, Community, Settings

页面切换：
  使用 Astro View Transitions API 实现平滑导航
  保持 back 导航的滚动位置
  NProgress 顶部进度条指示 SSR 加载
```

### 22.5 Progressive SSR Rendering

> **覆盖 UX Gap**: UX-21

M2 阶段优化：对 Dashboard 并行请求添加 fast-path 超时，未及时返回的数据由客户端 SWR 补充：

```typescript
// 优化后的 Dashboard SSR
const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([promise, new Promise<null>(r => setTimeout(() => r(null), ms))]);

const [portfolio, todayTasks, strategy, market, pendingApprovals] = await Promise.all([
  withTimeout(api.portfolio.getSummary(user.id), 1500),
  withTimeout(api.tasks.getToday(user.id), 1500),
  withTimeout(api.strategy.getActive(user.id), 1500),
  withTimeout(api.market.getLatestSnapshot(), 1500),
  withTimeout(api.portfolio.getPendingApprovals(user.id), 1500),
]);

// SSR 渲染可用数据 + skeleton 占位缺失数据
// Islands hydration 后 SWR 自动补充
```

**预期效果**：Dashboard LCP 从 ~3.5s → ~2.0s（典型场景）。

---

## 23. Settings Page Structure

> **覆盖 AUTH Gap**: AUTH-04 (Settings 子页面结构), AUTH-08 (密码变更 UI)

### 23.1 子页面定义

| 子页面 | 路由 | 内容 | 数据源 |
|--------|------|------|--------|
| Profile | /settings/profile | 显示名、头像、投资属性、偏好扇区 | `getProfile` |
| Security | /settings/security | 密码变更、活跃会话列表 | Identity Module |
| Notifications | /settings/notifications | 邮件/推送/应用内通知开关 | `getProfile` (notification_preferences) |
| Broker | /settings/broker | 券商连接管理、连接状态 | Connector Hub |
| Preferences | /settings/preferences | 时区、语言、Dark Mode（M2+） | `getProfile` (timezone, locale) |

### 23.2 Settings 导航

```
/settings 页面布局（CSR）：
┌─────────────────────────────────────────────┐
│  Settings                                    │
│  ┌──────────┐  ┌──────────────────────────┐ │
│  │ Profile   │  │  Profile Settings         │ │
│  │ Security  │  │                           │ │
│  │ Notif.    │  │  Display Name: [________] │ │
│  │ Broker    │  │  Avatar: [Upload]         │ │
│  │ Prefer.   │  │                           │ │
│  │           │  │  Investment Profile        │ │
│  │           │  │  Risk: [moderate ▾]       │ │
│  │           │  │  Horizon: [medium ▾]      │ │
│  │           │  │  Budget: [$____/mo]       │ │
│  │           │  │                           │ │
│  │           │  │  [Save Changes]           │ │
│  └──────────┘  └──────────────────────────┘ │
└─────────────────────────────────────────────┘
```

### 23.3 Security 子页面 — 密码变更

```
Security Settings:
┌──────────────────────────────────────────┐
│  Change Password                          │
│                                           │
│  Current Password: [________] (required)  │
│  New Password:     [________]             │
│    ● 8+ characters  ✅                   │
│    ● 1 uppercase    ✅                   │
│    ● 1 number       ❌                   │
│    ● 1 special char ❌                   │
│    Strength: [████░░░░] Fair              │
│  Confirm Password: [________]             │
│                                           │
│  [Update Password]                        │
│                                           │
│  ─────────────────────────────────────── │
│  Active Sessions                          │
│  Chrome on Windows  •  Current session    │
│  Safari on iPhone   •  2 hours ago  [Revoke] │
└──────────────────────────────────────────┘
```

**密码变更交互流程：**

```
1. 用户填写 current_password + new_password + confirm
2. 前端实时校验：
   - 密码策略检查（8+字符、大小写、数字、特殊字符）
   - 强度指示器（weak/fair/strong/very strong）
   - new_password === confirm_password
3. 提交 → POST /api/auth/change-password
   - 成功 → toast "Password updated" + 所有其他设备登出
   - E1006 → "Current password is incorrect"
   - E1008 → 显示具体不满足的策略项
4. 密码变更后自动刷新当前会话 token
```

### 23.4 Login / Register 页面结构

```
Login 页面 (/login, SSG):
┌──────────────────────────────────────────┐
│           IntelliInvestment               │
│                                           │
│  Email:    [________________]             │
│  Password: [________________]             │
│                                           │
│  [Sign In]                                │
│                                           │
│  Forgot password?  →  /forgot-password    │
│  Don't have an account? Sign up           │
└──────────────────────────────────────────┘

Register 页面 (/register, SSG):
┌──────────────────────────────────────────┐
│           Create your account             │
│                                           │
│  Name:     [________________]             │
│  Email:    [________________]             │
│  Password: [________________]             │
│    Strength: [████████░░] Strong          │
│                                           │
│  [Create Account]                         │
│                                           │
│  Already have an account? Sign in         │
└──────────────────────────────────────────┘

Forgot Password 页面 (/forgot-password, SSG):
┌──────────────────────────────────────────┐
│           Reset your password             │
│                                           │
│  Email:    [________________]             │
│                                           │
│  [Send Reset Link]                        │
│                                           │
│  ✉️ Check your email for the reset link   │
│  (成功后显示，无论 email 是否存在)       │
│                                           │
│  Back to Sign in                          │
└──────────────────────────────────────────┘
```

**登录交互流程：**

```
1. 用户输入 email + password → POST /api/auth/login
2. 成功 → Set-Cookie (access_token + refresh_token)
   - onboarding_status = 'pending' → redirect /onboarding/welcome
   - onboarding_status = 'completed' → redirect /dashboard
3. E1006 → "Invalid email or password"（不泄露具体哪个错）
4. E1003 → "Account suspended. Contact support."
5. E1021 → "Too many attempts. Try again in {retry_after}s."
```

---

## 24. Community Workshop Specification

> **覆盖 QAR Gap**: QS-19 (Community Islands), QS-20 (Clone UI flow), QS-21 (AI review wait), QS-22 (Unpublish stale)

### 24.1 Community Workshop 页面结构

```
/community (SSR)
    ├─ StrategyGallery Island     ← 策略列表 + 搜索/筛选/排序
    ├─ LeaderboardPanel Island    ← 排行榜侧栏
    │     时段切换 UX（QS-F4F2-05）：
    │     ├─ Tab 切换: Weekly | Monthly | All-Time（默认 Weekly）
    │     ├─ 切换时调用 getLeaderboard({ period: selected })
    │     ├─ SWR 按 period 键缓存，staleTime = 60s
    │     ├─ 切换动画: fade transition 150ms，避免布局跳动
    │     ├─ data_quality != "fresh" 时:
    │     │   ├─ "partial" → 底部小字 "部分数据可能不完整"
    │     │   └─ "stale_performance" → 底部小字 "排名数据可能有延迟"
    │     └─ 加载中: skeleton list (5 条)
    └─ 并行数据加载: browseStrategies + getLeaderboard({ period: "weekly" })

/community/[id] (SSR)
    ├─ 策略详情区（SSR 渲染）
    │     ├─ 标题、描述、标签
    │     ├─ 作者 display_name
    │     ├─ rating_avg, clone_count
    │     ├─ 资产配置表（CF-F4F2-04）：
    │     │   展示 strategy_content.asset_allocation 列表
    │     │   每项显示: asset_type, ticker, allocation_pct, rationale
    │     │   若 ticker 存在 → 附带当前市场价格 + 近 7 日涨跌幅
    │     │   数据来源: M-06 getAssetQuotes({ symbols: tickers[] })
    │     │   超时/失败 → 仅显示配置占比，不显示市场数据（graceful degradation）
    │     │
    │     │   缓存策略（QS-F4F2-01）：
    │     │   ├─ BFF 层: getAssetQuotes 结果按 symbols 组合键缓存，TTL = 5min
    │     │   │   （市场价格 5 分钟内变动可接受，避免 10+ ticker 重复请求 M-06）
    │     │   ├─ 客户端: SWR staleTime = 60s，窗口焦点恢复时自动 revalidate
    │     │   ├─ 批量优化: 将页面所有 ticker 合并为单次 getAssetQuotes 调用
    │     │   │   （避免 N 个 ticker 发 N 次请求）
    │     │   └─ 超时控制: BFF → M-06 超时 3s；超时后该页面本次渲染不显示市场数据
    │     └─ 相关策略推荐
    ├─ ReviewForm Island          ← 评分 + 评论表单
    ├─ CloneDialog Island         ← 克隆操作 modal
    └─ 并行数据加载: getPublishedStrategy + getReviewsForStrategy + getAssetQuotes(tickers)
```

### 24.2 Island 交互规范

#### StrategyGallery

```
状态管理:
    ├─ sort_by: "rating" | "clones" | "recent" (默认 "recent")
    ├─ tags: string[] (多选筛选)
    ├─ search: string (debounce 300ms)
    ├─ page: number (infinite scroll 或分页)
    └─ strategies: PublishedStrategy[] (SWR 管理)

交互:
    ├─ 搜索输入 → debounce 300ms → 重新查询
    ├─ 筛选/排序变更 → 即时重新查询（重置 page=0）
    ├─ 策略卡片点击 → 路由到 /community/[id]
    └─ 加载中: skeleton card list (6 个)
```

#### CloneDialog

```
触发: 点击 "Clone this strategy" 按钮
    │
    ├─ 打开 Modal
    │     ├─ 显示目标策略摘要
    │     ├─ 下拉选择 goal_id（从用户 Goal 列表加载）
    │     │   └─ Goal 已有 active strategy → 显示 warning + 建议 pause
    │     ├─ 风险偏好不匹配 → 显示 yellow warning banner
    │     └─ 确认按钮 "Clone to my goals"
    │
    ├─ 提交 cloneStrategy
    │     ├─ loading: "正在克隆策略..."
    │     │   超时处理（QS-F4F1-05）:
    │     │   ├─ 客户端超时: 10s（importStrategy 纯数据操作预期 < 1s）
    │     │   ├─ > 5s → 补充提示 "This is taking longer than expected..."
    │     │   └─ > 10s → toast error "Clone timed out. Please try again."
    │     │            关闭 Modal，不跳转
    │     ├─ 成功 → toast "策略已克隆" + 跳转 /strategy/[new_id]
    │     │   新策略在 Strategy Workspace 以 "draft" 状态出现
    │     │   Strategy Workspace 克隆来源提示（QS-F4F1-01）：
    │     │     若 Strategy.cloned_from 存在：
    │     │     ├─ 顶部 InfoBanner: "Cloned from [source_title] by [author_name]"
    │     │     │   [View Original] → /community/[published_strategy_id]
    │     │     ├─ 提示: "This strategy is in draft. Review and customize before activating."
    │     │     └─ Banner 可 dismiss（首次进入克隆策略时自动显示）
    │     ├─ E3054 → toast error "该策略已不可用"
    │     └─ E1022 → toast warn "操作过于频繁"
    │
    └─ 关闭 Modal
```

#### PublishDialog

```
触发: Strategy Workspace 内 "Publish to Community" 按钮
    │
    ├─ 打开 Modal
    │     ├─ strategy_version_id: 自动填充为 Strategy.current_version
    │     │   （CF-01：前端从当前 Strategy 上下文读取，用户不可编辑）
    │     ├─ 前端预校验（QS-F4F1-04）：
    │     │   查询 getMyPublished(user_id) 检查 current_version 是否已发布
    │     │   ├─ 已发布 → Publish 按钮 disabled
    │     │   │   显示提示: "This version is already published."
    │     │   │   [View Published] → /community/[published_strategy_id]
    │     │   └─ 未发布 → 正常显示表单
    │     ├─ 填写 title, description, tags
    │     ├─ visibility 选择: public (默认) / unlisted
    │     └─ 确认按钮 "Publish"
    │
    ├─ 提交 publishStrategy
    │     ├─ loading: Publish 按钮 disabled + spinner + "正在审核内容..."
    │     │   超过 5s 显示补充提示 "审核需要一些时间，请耐心等待"
    │     │   超过 10s → AI 超时 fallback → 直接发布（review_method=basic_only）
    │     │
    │     │   **审核结果 UX 映射（QS-F4F3-02，对齐 CC-05 §5 ContentReviewResult）**：
    │     │   ├─ approved=true, review_method='ai'
    │     │   │   → toast success "策略已发布到社区" + 跳转 /community/[id]
    │     │   ├─ approved=true, review_method='basic_only'（AI 超时 fallback）
    │     │   │   → toast success "策略已发布到社区"
    │     │   │   + 小字提示 "内容审核仍在进行中，如有问题我们会通知您"
    │     │   ├─ approved=false（含 block 级 risk_flag）
    │     │   │   → Modal 内显示 risk_flags[].detail 列表 + 红色提示
    │     │   │   + 建议修改按钮（不关闭 Modal，用户可修改后重新提交）
    │     │   ├─ approved=true, confidence < 0.7（低置信度，后台复核）
    │     │   │   → 同 approved=true 正常流程（用户无感知，后台标记 under_review）
    │     │   └─ severity='warn' 的 risk_flag（非 block）
    │     │       → 发布成功 + toast warning "策略已发布，部分内容已标记待复核"
    │     │
    │     └─ E3051 → toast info "该版本已发布"
    │
    └─ 关闭 Modal
```

#### 已发布策略过时提示（CF-03）

```
场景: 作者在 Strategy Workspace 修改策略（reviseStrategy）后，社区已发布的旧版本仍存在

Strategy Workspace 侧:
    ├─ 若当前 Strategy 存在已发布的 PublishedStrategy 且 is_outdated = true
    │     显示 InfoBanner:
    │     "Your published strategy is based on an older version."
    │     [Update Published Version] → 打开 PublishDialog（预填新 current_version）
    │     [Dismiss] → 隐藏 banner（本 session 内不再显示）
    │
    └─ 若 is_outdated = false 或无 PublishedStrategy → 不显示

Community Workshop 侧:
    ├─ StrategyDetail / StrategyGallery Card:
    │     is_outdated = true 时显示标签: "⚠ Newer version available"
    │     仅在作者本人查看时显示 [Update] 操作
    └─ 克隆者不受影响：克隆的是 StrategyVersion 快照，与 is_outdated 无关

源策略归档提示（QS-F4F1-02）：
    场景: 作者归档（archiveStrategy）了源 Strategy，但社区 PublishedStrategy 仍为 active

    Strategy Workspace 侧（归档确认时）:
    ├─ archiveStrategy 确认 dialog 增加提示：
    │     若该 Strategy 有关联的 active PublishedStrategy：
    │     "This strategy has a published version in the Community.
    │      Archiving won't remove it, but it will be marked as archived source."
    │     [Archive & Keep Published] → 归档 + source_archived=true
    │     [Archive & Unpublish] → 归档 + 调用 unpublishStrategy
    │
    Community Workshop 侧:
    ├─ source_archived = true 时:
    │     StrategyGallery Card 显示标签: "📦 Source archived"
    │     StrategyDetail 显示提示: "The author has archived the original strategy."
    │     仍允许克隆（StrategyVersion 快照不受影响）
    └─ 排行榜: source_archived 的策略不影响排名，但 report_performance 可能停止更新
```

#### ReviewForm

```
状态:
    ├─ rating: 1-5 (星级选择)
    ├─ comment: string (可选, < 500字)
    └─ existingReview: StrategyReview | null (已评价则进入编辑模式)

交互:
    ├─ 自己的策略 → 隐藏 ReviewForm
    ├─ 已评价 → 显示已有评价 + "Edit" / "Delete" 按钮
    ├─ 提交评价 → optimistic update rating 显示
    │     ├─ 成功 → 刷新评分列表
    │     └─ 失败 → 回滚 + toast error
    └─ 删除评价 → 确认 dialog → 删除 + 刷新
```

### 24.3 策略下架实时处理

> **覆盖 QAR Gap**: QS-22 (浏览时策略被下架)

```
场景: 用户正在查看策略详情，策略被原作者下架

处理策略 (polling-based, v3 初期不使用 SSE):
    ├─ SWR revalidateOnFocus: true
    │   用户切换标签页再回来时自动刷新
    ├─ API 返回 status="removed" → 显示 "该策略已被作者下架" banner
    │   ├─ 评分/克隆按钮 disabled
    │   └─ 策略内容保持可见（cached SSR 内容）
    └─ browseStrategies 自动过滤 removed 策略（无需前端处理）
```

---

## 25. Chat System Specification

> **覆盖 CHAT Gap**: CHAT-01 (Chat BFF 路由), CHAT-03 (ChatPanel UI), CHAT-05 (Chat Action 集成), CHAT-06 (会话生命周期)

### 25.1 Chat BFF 路由（apps/api）

Chat 后端逻辑作为 BFF（Backend for Frontend）路由在 Fastify API 层实现，不新建独立模块。BFF 负责会话管理、历史持久化、上下文组装后调用 AI Orchestration (M-08)。

| 端点 | Method | 说明 | 认证 |
|------|--------|------|------|
| `/api/chat/messages` | POST | 发送消息 + 获取 AI 响应（SSE streaming） | JWT |
| `/api/chat/history` | GET | 获取当前会话消息历史（分页） | JWT |
| `/api/chat/history` | DELETE | 清除当前会话历史 | JWT |

**POST /api/chat/messages 请求**：

```typescript
interface ChatMessageRequest {
  content: string;          // 用户消息内容（max 2000 chars）
  session_id?: string;      // 可选，为空则使用/创建默认会话
}
```

**POST /api/chat/messages 响应**（SSE stream）：

```
event: chunk
data: {"type": "text", "content": "根据您的..."}

event: chunk
data: {"type": "text", "content": "投资组合分析，"}

event: action
data: {"action_type": "trade_propose", "label": "Buy SPY x5", ...}   ← ActionCard（见 §25.5，格式见 CC-05 §8.3）

event: done
data: {"message_id": "...", "ai_run_id": "...", "valid": true}

event: error
data: {"code": "E5804", "message": "Token budget exceeded"}
```

**GET /api/chat/history 响应**：

```typescript
interface ChatHistoryResponse {
  messages: ChatMessage[];
  has_more: boolean;
  cursor?: string;          // 分页游标
}

interface ChatMessage {
  message_id: string;       // UUID v7
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: ChatAction[];   // AI 提出的可操作建议
  ai_run_id?: string;       // 仅 assistant 消息
  created_at: string;       // ISO8601
}
```

### 25.2 会话生命周期

v3 初期每用户单会话，后续可扩展多会话。

| 属性 | 规范 |
|------|------|
| Session ID | UUID v7，用户首次发送消息时创建 |
| 存储 | `chat_sessions` 表 + `chat_messages` 表（PostgreSQL） |
| TTL | 30 天无活动自动归档（消息保留，不删除） |
| 历史上限 | 保留最近 200 条消息（超出归档） |
| 上下文窗口 | AI 请求携带最近 5 轮对话（~10 条消息） |
| 清除 | DELETE /api/chat/history 清空当前会话，创建新 session_id |
| 并发保护 | 同一用户同时只允许 1 个 streaming 请求（锁 TTL 见下方） |
| 隐私保护 | 见下方 §25.2.1 Chat 隐私约束 |

**Streaming 并发锁规范：**

| 属性 | 值 | 说明 |
|------|---|------|
| 锁粒度 | per user_id | 同一用户同时仅 1 个 streaming |
| 锁 TTL | 60s | 防止服务端崩溃后锁永久持有 |
| 锁存储 | PostgreSQL advisory lock 或 KV (Cloudflare) | 无需外部 Redis |
| 正常释放 | stream 完成（done event）或 error event 后立即释放 | 正常路径 |
| 超时释放 | 60s TTL 自动过期 | 崩溃恢复路径 |
| 冲突响应 | 返回 HTTP 429 `{ code: "E5810", message: "Another chat request is in progress" }` | 客户端显示提示 |

```
会话状态流转：
    (不存在) ──首次消息──> active
    active ──30天无活动──> archived
    active ──用户清除──> (新建 active)
    archived ──用户发消息──> active (新建)
```

#### 25.2.1 Chat 隐私约束

| 约束 | 规范 | 说明 |
|------|------|------|
| 消息存储加密 | PostgreSQL 列级加密（`chat_messages.content` 字段 AES-256-GCM） | 防止 DB 泄露后明文暴露 |
| PII 脱敏 | AI prompt 中不传入 email、手机号等 PII；user_profile 仅传入 display_name + 投资属性 | 见 CC-05 §7 安全约束 |
| 消息保留策略 | 30 天 TTL 归档、200 条上限；超期消息从 hot 表移至 archive 表（不删除，审计需要） | 与 QAR QA-04 一致 |
| API 数据隔离 | 所有 chat 查询必须 filter by user_id（middleware 层强制） | 防止跨用户读取 |
| 日志脱敏 | 日志中不记录 `chat_messages.content` 原文，仅记录 message_id + content_length | 运维可排查问题但不暴露内容 |

### 25.3 ChatPanel UI 详情

```
ChatPanel Island (/chat, CSR):
┌──────────────────────────────────────────┐
│  🤖 AI Advisor              [Clear Chat] │
├──────────────────────────────────────────┤
│                                          │
│  ┌─────────────────────────────────┐     │
│  │ 👤 What's my portfolio doing?   │     │  ← 用户消息（右对齐）
│  └─────────────────────────────────┘     │
│                                          │
│  ┌─────────────────────────────────┐     │
│  │ 🤖 Based on your current        │     │  ← AI 消息（左对齐）
│  │ holdings, your portfolio is...   │     │
│  │                                  │     │
│  │ ┌────────────────────────────┐  │     │
│  │ │ 📊 Rebalance Suggestion   │  │     │  ← ActionCard
│  │ │ Buy SPY x 5               │  │     │
│  │ │ [Execute] [Dismiss]       │  │     │
│  │ └────────────────────────────┘  │     │
│  └─────────────────────────────────┘     │
│                                          │
│  ● ● ● (typing indicator)               │  ← 流式输出进行中
│                                          │
├──────────────────────────────────────────┤
│  [📎] Type your message...    [Send ➤]  │  ← 输入区
│  ─────────────────────────────────────── │
│  Suggested: "How is SPY doing?"          │  ← 快捷建议（可选）
│             "Review my tasks"            │
└──────────────────────────────────────────┘
```

**UI 行为规则：**

| 行为 | 规范 |
|------|------|
| 输入限制 | 最大 2000 字符，超出截断提示 |
| 发送方式 | Enter 发送、Shift+Enter 换行 |
| 滚动 | 新消息自动滚动到底部；用户上翻时暂停自动滚动 |
| 流式输出 | 逐 token 渲染，使用 typing indicator 动画 |
| 空状态 | 显示欢迎消息 + 3-4 条 Suggested Prompts（见 §25.3.1） |
| 重试 | 发送失败显示 "⚠️ Failed to send. [Retry]" |
| 降级标记 | AI fallback 时消息头显示 "⚠️ Degraded" badge |
| Markdown | AI 消息支持 Markdown 渲染（加粗、列表、代码块） |
| 历史加载 | 上滑加载更多历史消息（分页 cursor） |

**流式错误态与恢复机制：**

| 场景 | 处理 |
|------|------|
| SSE 连接中断 | 显示已接收内容 + "⚠️ Response interrupted. [Retry]"（见下方恢复机制） |
| Schema 校验失败（valid=false） | 显示内容 + "⚠️ 降级结果" badge（内容仍然可读） |
| Token 预算超限 (E5804) | "Daily AI usage limit reached. Try again tomorrow." |
| Provider 不可用 (E4051) | "AI service temporarily unavailable. Please try later." |
| 并发锁冲突 (E5810) | "Another chat request is in progress. Please wait." |

**SSE 断连恢复机制：**

```
SSE 连接建立
    │
    ├─ 正常传输中...
    │
    ├─ 检测到断连（EventSource.onerror）
    │   │
    │   ├─ 保留已接收的 text chunks（不丢弃）
    │   │
    │   ├─ 检查断连类型：
    │   │   ├─ 网络短暂中断（navigator.onLine 恢复）
    │   │   │   → 自动重试（最多 2 次，间隔 2s）
    │   │   │   → 重试时发送 POST /api/chat/messages
    │   │   │      { content: 原始消息, retry: true }
    │   │   │   → 服务端检测 retry=true + streaming lock 已释放
    │   │   │      → 重新生成完整响应（不续传）
    │   │   │
    │   │   └─ 持续断网（navigator.onLine = false）
    │   │       → 显示 offline banner
    │   │       → 不自动重试
    │   │       → 网络恢复后显示 [Retry] 按钮
    │   │
    │   └─ 所有重试失败
    │       → 显示已接收内容 + "⚠️ Response interrupted. [Retry]"
    │       → 用户点击 Retry → 发送完整新请求
    │
    ▼
服务端行为（配合恢复）：
    ├─ 流式传输中断时：
    │   ├─ 检测到客户端断开（request.signal.aborted）
    │   ├─ 立即释放 streaming lock
    │   ├─ 已生成的 partial message 不持久化
    │   │   （仅完整的 done event 后才写入 chat_messages 表）
    │   └─ 记录 AIRun (status = failed, error_code = E5806)
    │
    └─ 客户端重试时：
        ├─ 正常处理新请求（全新 AI 调用）
        └─ conversation_history 不包含上次未完成的消息
```

> **设计决策**：不实现 SSE 续传（resume）。原因：(1) AI 生成是有状态的，续传需要在服务端缓存中间结果，增加复杂度；(2) 重新生成的延迟（~5-10s）在 Chat 场景可接受；(3) 未完成的 partial message 不写入 DB，保证数据一致性。

#### 25.3.1 Suggested Prompts 数据源

ChatPanel 空状态和每次 AI 回复后显示 Suggested Prompts（快捷建议），帮助用户发现 Chat 能力。

**数据源与更新策略：**

| 场景 | 数据源 | 更新策略 | 示例 |
|------|--------|----------|------|
| 空状态（首次进入 Chat） | 静态模板 + 用户上下文 | 页面加载时从上下文推断 | "How is my portfolio doing?", "Review my tasks for today" |
| 对话中（AI 回复后） | AI 自动生成 | ChatResponse 可选字段 `suggested_prompts?: string[]` | 基于当前对话上下文的后续问题 |
| 无上下文（新用户） | 静态通用模板 | 硬编码 | "What can you help me with?", "Explain investment strategies" |

**静态模板推断规则：**

```typescript
function getSuggestedPrompts(context: Partial<ChatContext>): string[] {
  const prompts: string[] = [];

  if (context.portfolio_summary)
    prompts.push("How is my portfolio performing?");
  if (context.today_tasks_summary)
    prompts.push("What tasks should I focus on today?");
  if (context.active_strategy_summary)
    prompts.push("How is my strategy doing?");
  if (context.pending_approvals_count && context.pending_approvals_count > 0)
    prompts.push(`Review my ${context.pending_approvals_count} pending approvals`);
  // QS-F2F3-02: market_stale 时修改推荐文案，避免暗示数据实时性
  if (context.market_summary) {
    if (context.market_stale) {
      prompts.push("Review my latest market data overview");
    } else {
      prompts.push("What's happening in the market today?");
    }
  }
  // CF-F4F3-04: 社区上下文推荐
  if (context.community_summary)
    prompts.push("How are my published strategies performing in the community?");

  // 保证至少 3 条
  const defaults = [
    "What can you help me with?",
    "Explain my investment strategy",
    "Help me understand market trends",
  ];
  while (prompts.length < 3) prompts.push(defaults[prompts.length]!);

  return prompts.slice(0, 4); // 最多 4 条
}
```

> **AI 生成的 Suggested Prompts**：需在 `chat.respond` 的 PromptSpec output schema 中扩展 `suggested_prompts` 可选字段（CC-05 §8.2 ChatResponse）。AI 根据对话上下文生成 2-3 条相关的后续问题，丰富交互引导。

### 25.4 上下文组装规范

Chat BFF 负责从各模块查询上下文，组装为 `ChatContext`（权威定义见 **CC-05 §8.1**）后传入 AI Orchestration `chat.respond` use case。

> **注意**：`ChatContext` 接口的唯一权威定义位于 CC-05 §8.1。BFF 查询到的结构化模块数据需**摘要为文字字符串**后填入 ChatContext 的扁平字段（如 `active_strategy_summary`, `portfolio_summary`），以控制 token 用量。

**上下文查询与映射策略：**

| ChatContext 字段 | 数据源模块 | 查询接口 | 缓存 | 失败处理 | 映射说明 |
|--------|----------|------|------|----------|----------|
| `conversation_history` | 本地 DB | chat_messages 表查询最近 5 轮 | 无 | 空数组（首次对话） | 含 timestamp |
| `user_profile` | M-02 Identity | `getProfile` | SWR 5min | 省略（AI 可在无 profile 时回答） | 提取 display_name, experience_level, risk_tolerance, investment_horizon |
| `active_strategy_summary` | M-03 Strategy | `getActiveStrategies` | SWR 2min | 省略 | 摘要为文字（策略名称、核心配置、状态） |
| `today_tasks_summary` | M-04 Task | `getDailyTasks(today)` | SWR 1min | 省略 | 摘要为文字（任务数、完成数、关键任务列表） |
| `portfolio_summary` | M-05 Portfolio | `getPortfolioSummary` | SWR 2min | 省略 | 摘要为文字（总市值、主要持仓、日涨跌） |
| `pending_approvals_count` | M-05 Portfolio | `countPendingApprovals` | SWR 1min | 省略 | 数值直传 |
| `market_summary` | M-06 Market | `getLatestSnapshot` | SWR 5min | 省略 | 摘要为文字（指数表现、情绪指标）；**同时检查返回的 `is_stale` + `data_age_minutes`**（见下方 staleness 处理） |
| `market_stale` | M-06 Market | 同上（`getLatestSnapshot` 返回值） | 同上 | `false` | 当 `data_age_minutes > 240`（4h，对齐 M-06 §10.2 Chat 容忍阈值）时设为 `true` |
| `market_data_age_minutes` | M-06 Market | 同上 | 同上 | 省略 | 直传 `getLatestSnapshot` 返回的 `data_age_minutes`；AI 可据此措辞提醒用户 |
| `latest_report_summary` | M-07 Reporting | `getLatestReport(user_id, 'weekly')` | SWR 10min | 省略（AI 在被问及报告时建议前往报告页面） | 摘要为文字（报告类型、期间、关键结论、综合评分）；优先取 weekly 类型，无则取任意最新 |
| `community_summary` | M-10 Community | `getMyPublished(user_id)` | SWR 5min | 省略（AI 在被问及社区时建议前往策略工坊）（CF-F4F3-06） | 摘要为文字（已发布策略数、总被克隆次数、平均评分概况） |
| `current_date` | 系统 | — | — | — | ISO date |

> **市场数据 staleness 处理（D-03）**：BFF 从 `getLatestSnapshot` 返回值中提取 `is_stale` 和 `data_age_minutes`。当 `data_age_minutes > 240`（对齐 M-06 §10.2 Chat AI 上下文容忍阈值 4 小时），BFF 设置 `ChatContext.market_stale = true` 并传入 `market_data_age_minutes`。AI prompt 指令：当 `market_stale = true` 时，在回复中附带提示"当前市场数据更新于 {N} 分钟前，可能不反映最新行情"。`market_summary` 仍正常填充（使用 stale 数据），不因过期而省略。
>
> **SWR 缓存漂移补偿（QS-F2F3-05）**：`market_data_age_minutes` 在 SWR 缓存期间为冻结值（查询时刻的快照）。BFF 使用缓存数据时应补偿漂移：`effective_age = cached_data_age_minutes + Math.floor((Date.now() - swr_cached_at) / 60000)`，再用 `effective_age > 240` 判定 `market_stale`。此补偿确保在 SWR 5min 窗口的边界值（如 cached_age=236, 实际 age=241）时不产生误判。

> **社区写操作后的缓存失效（QS-F4F3-05）**：`community_summary` SWR 缓存 TTL = 5min。当用户在 Community 页面完成 publish / unpublish 操作后，若 ChatPanel 与 Community 页面共享同一 SPA 上下文（React Islands 在同一页面），Community 页面的 mutation 成功回调中应调用 `mutate('community_summary')` 主动失效 Chat 侧缓存，确保下次 Chat 请求获取最新数据。若 ChatPanel 与 Community 页面处于不同页面路由（Astro MPA 架构），则依赖 SWR 5min 自然过期——此为已知限制，用户在发布后 5 分钟内通过 Chat 查询社区数据可能显示旧值。
>
> **原则**：上下文组装使用 `Promise.allSettled`，任何单项失败不阻塞 AI 调用。默认超时 2s，portfolio_summary 超时 3s（多 Portfolio 链式调用，见 CC-05 §8.1.1）。AI prompt 设计为可处理部分缺失上下文。MVD 与数据源分类见 CC-05 §8.1.1。详细组装时序图见 CC-05 §8.1。
>
> **Chat 意图路由与结构化输出**：Chat BFF 组装 ChatContext 后调用 AI Orchestration，AI 根据意图分类规则（[CC-11](../cc/cc-chat-intent-routing.md)）路由到对应业务域，并按域特定格式（[CC-13](../cc/cc-chat-structured-output.md)）生成结构化回复。D1 域输出附带风险评估（[CC-12](../cc/cc-chat-risk-evaluation.md)）。

### 25.5 Chat Action 集成

AI 响应中可包含可操作建议（ActionCard），用户确认后通过 Chat BFF 调用对应模块命令。

**ChatAction Schema：**

```typescript
interface ChatAction {
  action_id: string;          // UUID — BFF 生成，非 AI 输出（AI 输出的 ChatAction 见 CC-05 §8.2，不含此字段）
  action_type: 'task_modify' | 'trade_propose' | 'strategy_revise' | 'goal_create' | 'strategy_generate' | 'navigate';
  label: string;              // 按钮文字，如 "Execute Trade"
  description: string;        // 操作说明
  payload: Record<string, unknown>;  // typed per action_type（Payload 定义及 BFF 映射规则见 CC-05 §8.2）

  // 安全属性
  requires_confirmation: boolean;   // 是否需要二次确认
  severity: 'info' | 'warning' | 'critical';
}
```

> **注意**：此处 `ChatAction` 是 BFF 增强后传给前端的版本。AI Orchestrator 输出的原始 `ChatAction`（CC-05 §8.2）不含 `action_id`——由 Chat BFF 在流结束时为每个 action 分配 UUID v7，用于前端状态追踪和用户确认时的 API 关联。

**Action 类型映射：**

| action_type | 确认后调用 | 模块 | 用户可见 | 确认后反馈文案 |
|-------------|-----------|------|----------|----------------|
| `task_modify` | `PATCH /api/tasks/daily/:id` (patchDailyPlan) | Task Module | 确认卡片 | "✅ Task updated." |
| `trade_propose` | `POST /api/execution/intents` (proposeExecution) | Portfolio Module | 提案卡片 → 进入审批流 | "✅ Trade proposal created. Pending approval in SmartDock." |
| `strategy_revise` | `POST /api/strategies/:id/revise` (reviseStrategy) | Strategy Module | 确认卡片（requires_confirmation=true） | 根据策略状态分支反馈（见 §25.6.1）：active → 链式生成提示；draft/paused → 激活提示 |
| `goal_create` | `POST /api/goals` (createGoal) | Strategy Module | 确认卡片（requires_confirmation **强制** true） | "✅ Goal created: {title}." + BFF 注入 follow-up ActionCard（见下方说明） |
| `strategy_generate` | `POST /api/strategies/generate` (generateStrategy) | Strategy Module | 确认卡片 | "✅ Strategy created for your goal." + 激活提示（见 §25.6.2） |
| `navigate` | 客户端路由跳转 | Web (导航) | 链接卡片 | (无，直接跳转) |

> **goal_create 安全约束**：`goal_create` 的 `requires_confirmation` 字段由 BFF 强制覆盖为 `true`，无论 AI 输出何值。目标创建是用户数据写入，必须经过明确许可。

**Action 交互流程：**

```
AI 返回 ActionCard
    │
    ├─ requires_confirmation = false（info 级，仅 navigate / task_modify info 级）
    │   → 显示操作按钮，点击直接执行
    │
    └─ requires_confirmation = true（warning/critical 级，或 goal_create/strategy_revise/trade_propose）
        → 显示操作按钮，点击后弹出确认对话框
           ├─ 用户确认 → 调用对应 API → 成功时 Chat 追加反馈消息（见上表）
           └─ 用户取消 → 不执行，保留 ActionCard

trade_propose 特殊处理：
    → 确认后创建 ExecutionIntent → 自动进入 CC-08 审批流
    → Chat 中显示 "✅ Trade proposal created. Pending approval in SmartDock."

strategy_revise 特殊处理：
    → 确认后 BFF 调用 M-03 reviseStrategy → 返回新 StrategyVersion
    → BFF 根据策略状态分支反馈（见 §25.6.1）
    → active 策略：提示链式生成后台进行 + [View Strategy]
    → draft/paused 策略：提示用户激活 + [View Strategy]

strategy_generate 特殊处理：
    → 确认后 BFF 调用 M-03 generateStrategy → 返回 Strategy(draft) + StrategyVersion
    → 新策略为 draft 状态，无链式生成（见 §25.6.2）
    → 提示用户到 Strategy Workspace 查看并激活 + [View Strategy]

goal_create 特殊处理：
    → 必须用户确认后才创建（BFF 强制 requires_confirmation=true）
    → 创建成功后 **BFF 立即注入** follow-up ActionCard：
      { action_type: "strategy_generate", label: "Generate a strategy for this goal?",
        payload: { goal_id: <新创建的 goal_id> }, requires_confirmation: true }
      此 ActionCard 由 BFF 构造（非 AI 生成），因为 AI 不知道新 goal_id
```

#### 25.5.1 ActionCard 确认失败处理

ActionCard 确认后 BFF 调用目标模块 API 可能失败。以下定义各类错误的 Chat UI 反馈：

| 错误类型 | 示例错误码 | Chat UI 行为 |
|----------|-----------|-------------|
| 业务规则冲突 | E3002（策略已 archived）、E3003（goal 已有 active 策略） | ActionCard 标记为 ❌ Failed + 显示业务原因文案（如 "Strategy has been archived. Please refresh."）+ 禁用确认按钮 |
| 输入校验失败 | E2xxx（422） | ActionCard 标记为 ❌ Failed + "Invalid parameters. This action is no longer available." |
| AI 服务失败 | E5301/E5302（策略 AI 生成失败） | ActionCard 显示 "⚠️ Generation failed." + **[Retry]** 按钮（最多重试 1 次，对应 CC-10 §2.1 LLM 重试策略） |
| Token 预算不足 | E5804 | ActionCard 显示 "Daily AI usage limit reached. Try again tomorrow." + 禁用确认按钮 |
| 外部服务不可用 | E4050/E4051 | ActionCard 显示 "⚠️ Service temporarily unavailable." + **[Retry]** 按钮 |
| 网络错误 | timeout / 5xx | ActionCard 显示 "⚠️ Request failed." + **[Retry]** 按钮 |
| 授权失败 | E1010（非本人资源） | ActionCard 标记为 ❌ Failed + "You don't have permission for this action." |

> **实现约束**：ActionCard 失败状态为终态（除 Retry 外不可恢复）。失败的 ActionCard 保留在聊天记录中作为上下文，但确认按钮禁用。[Retry] 按钮重新发送相同的 API 调用（非重新生成 AI 响应）。

> **策略操作长超时处理**：`strategy_revise` 和 `strategy_generate` 涉及 AI 调用（≤15s），远超普通 API 的 2-3s 响应。Chat BFF 对这两类操作使用 **30s 超时**（与 CC-10 §2.1 LLM API 超时一致）。前端在确认按钮 loading 超过 **5s** 时追加提示："Generation may take up to 15 seconds, please wait..."，超过 30s 按网络错误处理（见上表）。

> **M-03 内部错误传播**：M-03 `generateStrategy` / `reviseStrategy` 内部调用 AI Orchestrator 失败时（E5301/E5302/E5804），M-03 将错误码通过 HTTP 响应传播回 Chat BFF。BFF 根据错误码匹配上表对应行显示反馈。E5804（Token 预算不足）是 M-03 在调用 AI 前预检发现的，返回 429 + E5804 错误体。

#### 25.5.2 ActionCard 确认时再验证（TOCTOU 防护）

AI 响应时 CC-05 §8.4 已验证实体状态，但用户点击确认前可能已发生变更。Chat BFF 在执行 ActionCard 确认 API 前，必须对**写入型操作**进行轻量再验证：

| action_type | 再验证检查 | 失败处理 |
|-------------|-----------|----------|
| `strategy_revise` | `getStrategy(id)` → 确认 status ≠ archived | 返回 §25.5.1 业务冲突反馈 |
| `strategy_generate` | `getActiveStrategies(goal_id)` → 确认无 active Strategy | 返回 §25.5.1 业务冲突反馈 |
| `goal_create` | 无需再验证（创建新资源） | — |
| `trade_propose` | `getPortfolio(id)` → 确认存在 + `getPositions` → sell 时确认持仓 | 返回 §25.5.1 业务冲突反馈 |
| `task_modify` | `getDailyTask(id)` → 确认存在且 status ≠ completed | 返回 §25.5.1 业务冲突反馈 |
| `navigate` | 无需验证 | — |

> **性能约束**：再验证为单次轻量查询（命中 SWR 缓存时 <10ms，缓存失效时 <200ms），不影响用户体感。若再验证查询本身超时（2s），跳过再验证直接调用目标 API（由目标模块自身的前置条件兜底）。

#### 25.5.3 ActionCard 防重复点击

| 防护机制 | 说明 |
|----------|------|
| UI debounce | 确认按钮点击后立即 `disabled` + 显示 loading spinner，直到 API 响应或超时 |
| BFF 去重 | BFF 为每个 ActionCard 确认请求基于 `action_id` 做幂等去重（5min TTL）；重复请求返回首次结果 |
| 前端状态锁 | ActionCard 进入 `confirming` 状态后，同一 ActionCard 的后续点击被忽略 |

> **幂等性保证**：即使 debounce 失效（如网络延迟导致按钮未及时 disabled），BFF 基于 `action_id` 的去重确保 M-03 API 只被调用一次。去重结果缓存 5min，超时后自动失效。

#### 25.5.4 Action 验证丢弃的 UI 处理

CC-05 §8.4 验证链可能丢弃不合理的 action（Layer 2/3 失败），但 AI 文字内容可能已提及该操作。

```
AI 文字内容: "I recommend revising your strategy to ..."
AI 生成的 RevisePayload → CC-05 §8.4 Layer 2 验证 strategy_id → 失败（已 archived）
    │
    ├─ action 被丢弃，不传给前端
    ├─ BFF 通过 SSE 发送 warning event:
    │   event: warning
    │   data: {"type": "action_dropped", "action_type": "strategy_revise",
    │          "reason": "Strategy is no longer available for revision."}
    │
    └─ 前端收到 warning event:
        → 在 AI 消息下方追加 inline 提示:
          "ℹ️ A suggested action was unavailable: Strategy is no longer available for revision."
        → 提示样式: 浅灰色背景 + info 图标，不阻断对话
```

> **设计决策**：action 被丢弃时不修改 AI 文字内容（文字已通过 SSE 传输完成，且修改会破坏上下文连贯性）。通过附加 inline 提示向用户解释，避免"AI 说了但没给按钮"的困惑。

### 25.6 Chat 内策略操作进度反馈

`strategy_revise` 和 `strategy_generate` 通过 Chat 触发后的反馈逻辑不同，取决于策略的**当前状态**和**操作类型**。

#### 25.6.1 strategy_revise 进度反馈

```
用户确认 strategy_revise ActionCard
    │
    ├─ 1. BFF 调用 M-03 reviseStrategy
    │     → 返回 strategy_id + strategy_version_id
    │     → Chat 追加系统消息 "✅ New strategy version created."
    │
    ├─ 2. BFF 查询 Strategy.status（reviseStrategy 返回中包含）
    │     │
    │     ├─ status = active
    │     │   → 链式生成由 M-04 后台自动触发（strategy.version.created 事件，见 CC-06 §3.4）
    │     │   → Chat 追加提示消息:
    │     │     "Your tactics and tasks are being regenerated in the background.
    │     │      You can check progress in the Strategy Workspace."
    │     │   + [View Strategy] navigate ActionCard
    │     │   → SmartDock 通过正常 SWR 刷新检测新 DailyTask（§16.1）
    │     │
    │     └─ status = draft / paused
    │         → 无链式生成发生（CC-06 §3.1：Task Module 忽略非 active 策略的 version.created）
    │         → Chat 追加提示消息:
    │           "✅ Strategy revised. Activate the strategy to generate tactics and tasks."
    │         + [View Strategy] navigate ActionCard
    │
    └─ 3. Chat 不等待链式生成完成，立即允许用户继续对话
```

#### 25.6.2 strategy_generate 进度反馈

```
用户确认 strategy_generate ActionCard
    │
    ├─ 1. BFF 调用 M-03 generateStrategy(goal_id)
    │     → M-03 调用 AI Orchestrator 生成策略（≤15s）
    │     → 返回 Strategy(status=draft) + StrategyVersion
    │     → Chat 追加系统消息 "✅ Strategy created for your goal."
    │
    ├─ 2. 新策略初始状态为 draft → 不触发链式生成
    │     （CC-06 §3.1：Task Module 忽略 draft 策略的 version.created 事件）
    │
    ├─ 3. Chat 追加提示消息:
    │     "Your strategy is ready for review. Activate it in the Strategy
    │      Workspace to start generating tactics and daily tasks."
    │     + [View Strategy] navigate ActionCard
    │
    └─ 4. 用户在 Strategy Workspace 手动 activateStrategy
          → emit strategy.status.changed(active) → Task Module 启动链式生成
```

> **设计决策**：Chat 不实现链式生成的实时 SSE 进度追踪。原因：(1) 链式生成通过事件驱动异步执行，与 Chat SSE 流是不同通道；(2) Strategy Workspace（§21）已有 GenerationProgress UI 处理多步进度；(3) Chat 场景优先保持响应速度，Strategy/Version 创建成功即返回确认。

### 25.7 Chat 策略上下文缓存刷新

当用户通过 Chat 触发策略相关操作后，后续消息的 `ChatContext` 应反映最新数据。

| 场景 | 缓存处理 | 说明 |
|------|----------|------|
| `strategy_revise` 对 **active** 策略执行成功 | BFF 立即 invalidate `active_strategy_summary` 的 SWR 缓存（key = `/api/strategies/active/{user_id}`） | active 策略版本变更，下次上下文需刷新 |
| `strategy_revise` 对 **draft/paused** 策略执行成功 | 不需要 invalidate `active_strategy_summary`（draft/paused 不在 active 查询结果中） | 无影响 |
| `goal_create` 执行成功 | 不需要 invalidate `active_strategy_summary`；可选 invalidate goal 相关缓存（如有） | 新 goal 不影响 active strategy |
| `strategy_generate` 执行成功 | 不需要 invalidate `active_strategy_summary`（新策略为 draft，不在 active 结果中） | draft 策略需用户手动激活后才进入 active |
| 下一条用户消息 | BFF 重新查询 M-03 getActiveStrategies，获取最新策略摘要 | 正常 SWR revalidation |

> **实现方式**：BFF 在 `chat.action.confirmed` 处理成功后，根据操作类型和策略状态决定是否调用 SWR `mutate` 清除缓存。仅 active 策略的修订操作需要立即 invalidate，避免不必要的缓存刷新。

#### 25.7.1 跨页面策略变更的缓存一致性

用户可能在 Strategy Workspace 中修改/归档策略后切回 Chat。此时 Chat 的 SWR 缓存（`active_strategy_summary` TTL=2min）可能包含陈旧数据。

**处理机制：**

| 方式 | 说明 | 适用场景 |
|------|------|----------|
| SWR revalidate-on-focus | Chat Panel 获得焦点时自动 revalidate `active_strategy_summary`（浏览器 `visibilitychange` 事件） | 用户在不同页面间切换 |
| SWR stale-while-revalidate | 先显示缓存数据，后台刷新后静默更新；下一条消息使用最新数据 | 正常的 2min 窗口 |
| 事件驱动刷新 | 前端全局事件总线：Strategy Workspace 在 `activateStrategy` / `archiveStrategy` / `reviseStrategy` 成功后 emit 本地事件 `strategy:changed`，Chat Panel 监听此事件并 invalidate 相关缓存 | 同一浏览器 tab 内的跨页面导航 |

> **设计决策**：不采用 WebSocket 推送方案（复杂度高）。SWR revalidate-on-focus + 本地事件总线已能覆盖绝大多数场景。极端情况下（如双 tab 操作），最长 2min 的陈旧窗口可接受——CC-05 §8.4 Layer 2 再验证（§25.5.2）会在 ActionCard 确认时兜底检查。

## 26. UX 错误消息标准

> **覆盖 QAR**: QA-07（可用性）— 统一前端错误展示规范

### 26.1 错误消息设计原则

1. **用户语言**：使用用户能理解的描述，不暴露技术细节（错误码、堆栈）
2. **可操作**：每条错误消息包含用户可采取的下一步动作
3. **上下文保留**：错误发生后保留用户已输入的数据，不清空表单
4. **分级展示**：根据严重程度使用不同的 UI 组件

### 26.2 错误展示组件

| 组件 | 用途 | 触发条件 |
|------|------|----------|
| **Toast** (右上角消失) | 非阻塞性提示 | 网络恢复、后台任务完成、非关键操作失败 |
| **Inline Error** (字段下方) | 表单验证错误 | 输入格式错误、必填字段为空 |
| **Banner** (页面顶部) | 降级运行通知 | AI 服务降级、市场数据过期、功能受限 |
| **Dialog** (模态框) | 需要用户确认的严重错误 | 交易失败、数据冲突（409）、会话过期 |
| **Empty State** (内容区) | 数据为空或加载失败 | 首次使用、网络不可用 |

### 26.3 错误码 → 用户消息映射

| 错误码范围 | 用户消息模板 | 动作建议 |
|-----------|-------------|---------|
| E1001-E1099 (认证) | "登录已过期，请重新登录" | 跳转登录页 |
| E1010 (权限) | "您没有权限执行此操作" | 联系管理员 |
| E2xxx (市场数据) | "市场数据暂时不可用，显示最近数据" | 等待恢复 |
| E3xxx (业务规则) | 具体业务提示（如"策略需先激活"） | 指导操作 |
| E5xxx (AI) | "AI 服务繁忙，请稍后重试" | 自动重试 / 手动重试 |
| E9xxx (系统) | "系统异常，请稍后重试" | 自动重试 |
| 409 (冲突) | "数据已被更新，请刷新后重试" | 刷新页面 |
| 429 (限流) | "操作过于频繁，请等待 {N} 秒" | 显示倒计时 |
| 网络错误 | "网络连接中断，已保存您的输入" | 检查网络 |

### 26.4 Loading 状态规范

| 场景 | 等待时间 | UI 行为 |
|------|---------|---------|
| API 查询 | < 200ms | 无加载指示（避免闪烁） |
| API 查询 | 200ms ~ 2s | Skeleton 占位符 |
| AI 生成 | 2s ~ 30s | 进度条 + 阶段文字（"正在分析市场..."） |
| AI 生成 | > 30s | 超时提示 + 后台继续 + 完成通知 |
| 文件上传 | 任意 | 进度百分比 |

---

## 27. Chat → 页面上下文传递

> **覆盖 UX 优化**: Chat 与页面操作的上下文连贯性。用户在 Chat 中讨论后跳转到功能页面时，页面应感知 Chat 上下文并提供快捷操作入口。

### 27.1 Context Query Parameter 协议

Chat ActionCard 中 `navigate` 类型的 action 可携带上下文参数，目标页面据此展示 context banner：

```typescript
// Chat navigate action 增强
interface NavigatePayload {
  path: string;                    // 目标路由，如 "/strategy/123"
  context?: {
    source: "chat";                // 固定标识来源
    suggestion_type: string;       // 建议类型，如 "revise", "rebalance", "review"
    summary: string;               // AI 建议摘要（≤100 字）
    action_type?: string;          // 可选的快捷操作类型
    action_payload?: Record<string, unknown>;  // 快捷操作预填数据
  };
}

// 序列化为 URL：
//   /strategy/123?ctx=chat&sug=revise&summary=减少SPY持仓至15%
```

### 27.2 Context Banner 组件

目标页面检测 `ctx=chat` query parameter 时，顶部显示临时 context banner：

```
┌──────────────────────────────────────────────────────┐
│  💬 AI Advisor 建议: 减少 SPY 持仓至 15%              │
│  [Apply Revision] [Dismiss]                           │
└──────────────────────────────────────────────────────┘
```

| 属性 | 规范 |
|------|------|
| 显示位置 | 页面内容区顶部（breadcrumb 下方） |
| 生命周期 | 用户 dismiss 或操作后消失；刷新页面后消失（不持久化） |
| 样式 | 浅蓝色背景 + chat 图标，与 warning banner 区分 |
| 快捷操作 | 根据 `action_type` 映射：`revise` → 打开修订面板预填；`rebalance` → 跳转审批流程 |
| 安全 | `summary` 经 DOMPurify 过滤后渲染 |

### 27.3 页面 × 上下文类型映射

| 目标页面 | suggestion_type | [Action] 按钮行为 |
|----------|----------------|-------------------|
| /strategy/[id] | `revise` | 打开修订滑出面板（§21.3），预填 AI 建议为 revision_request |
| /strategy/[id] | `review` | 滚动到策略详情区，高亮关键指标 |
| /portfolio | `rebalance` | 高亮需调整的持仓行 |
| /tasks | `focus` | 滚动到指定任务并高亮 |
| /reports | `generate` | 自动触发 generateReport（用户确认后） |
| /reports/[id] | `review` | 展开指定 section |
| /community | `browse` | 预填搜索关键词 |

> **设计约束**：context parameter 不包含敏感数据（如具体金额、持仓数量），仅包含操作类型和摘要文字。敏感操作的实际数据在用户确认后从 API 重新获取。

---

## 28. 报告 Recommendation → Action 闭环

> **覆盖 UX 优化**: 将报告中的 AI 建议转化为可执行操作，闭合"复盘→行动"循环。

### 28.1 Actionable Recommendation 结构

> **Canonical 定义**: CC-07 §11.1（`ActionableRecommendation` interface）。本节仅描述前端消费方式，不重复接口定义。
>
> Schema: `domain.actionable-recommendation`（见 [JSON_SCHEMA_REGISTRY](../project/JSON_SCHEMA_REGISTRY.md)）

前端从 Report API 接收的 `recommendations` 数组元素即为 `ActionableRecommendation`，包含 `text`（必填）和可选 `action`（含 `action_type` / `label` / `payload` / `severity`）。

### 28.2 RecommendationList 组件交互

```
Report Viewer → RecommendationList:

┌──────────────────────────────────────────────────────┐
│  📋 Recommendations                                   │
│  ──────────────────────────────────────────────────── │
│                                                       │
│  1. 当前 SPY 占比偏高（35%），建议减至 25%            │
│     [Revise Allocation ⚠️]                            │
│                                                       │
│  2. 任务完成率（65%）低于上周（80%），建议简化每日任务  │
│     [Review Tasks →]                                  │
│                                                       │
│  3. 纪律性评分 72 → 保持定投习惯的连续性              │
│     (无操作按钮 — 纯建议)                             │
│                                                       │
└──────────────────────────────────────────────────────┘
```

### 28.3 Action 类型 → 行为映射

| action_type | 点击后行为 | 目标模块 |
|-------------|-----------|---------|
| `strategy_revise` | 跳转 `/strategy/[id]?ctx=chat&sug=revise&summary={text}`，打开修订面板预填建议 | Strategy Module (M-03) |
| `rebalance` | 调用 `proposeExecution`（需用户确认），进入 CC-08 审批流 | Portfolio Module (M-05) |
| `pause_strategy` | 确认对话框 → 调用 `pauseStrategy` | Strategy Module (M-03) |
| `navigate` | 客户端路由跳转到指定页面 | Web (M-01) |

> **安全约束**：`rebalance` 类 action 必须通过用户确认对话框（同 CC-08 Human-in-the-Loop 原则），不可直接执行交易。`strategy_revise` 仅预填建议文本到修订面板，不自动提交修订。

### 28.4 AI Prompt 扩展

CC-07 §5.1 的 `report.generate` PromptSpec 输出 schema 需扩展 `recommendations` 结构，允许 AI 为每条建议生成可选的 `action` 元数据。AI 决定哪些建议值得附加操作按钮（通常为具体、可量化的建议），哪些仅为文字建议。

```
Prompt 指令增强：
  "For each recommendation, if it maps to a concrete user action
   (revise strategy, rebalance portfolio, adjust tasks),
   include an 'action' object with the appropriate action_type.
   Only attach actions to specific, quantifiable recommendations."
```

---

## 29. 空状态 CTA 交互定义

> **覆盖 UX 优化**: 将 §14.5 的空状态 CTA 按钮连接到具体目标流程。

### 29.1 空状态 → 目标路由映射

| 空状态场景 | CTA 按钮 | 点击后目标 | 替代入口 |
|-----------|----------|-----------|---------|
| 无策略 | [创建第一个投资策略] | `/onboarding/goal`（如未完成 Onboarding）或引导式 wizard（见 §29.2） | "或通过 AI 顾问创建" → `/chat` + 预填 prompt "Help me create an investment strategy" |
| 无持仓 | [连接券商账户] | `/settings/broker` | [手动添加] → 内联表单（M3+，见 §29.3） |
| 无今日任务 | (说明文字) | — | "任务来自你的策略" + [创建策略] → 同上 |
| 无报告 | (说明文字 + [生成首份报告]) | 调用 `generateReport`（默认 weekly + 最近 7 天），需确认 | — |

### 29.2 策略创建引导式 Wizard

已完成 Onboarding 但无策略的用户，点击"创建第一个投资策略"后：

```
Step 1: 选择或创建 Goal
    ├─ 已有 Goal（无 active Strategy）→ 显示 Goal 列表，选择一个
    └─ 无 Goal → 内联创建 Goal 表单（title + description + risk_tolerance）

Step 2: AI 生成策略
    → generateStrategy { goal_id }
    → 展示 GenerationProgress（§21）

Step 3: 策略预览
    → 展示策略摘要（资产配置、风险等级）
    → [Activate & Start] → activateStrategy（自动触发链式生成）
    → [Revise] → 打开修订面板
```

> **与 Onboarding 的区别**：Wizard 仅涵盖 Goal→Strategy 部分（Onboarding 的 Step 5-6），不重复 Onboarding 的 Profile/Risk 步骤。Wizard 组件复用 Onboarding 的 Goal 创建 UI。

**错误处理**：
- Step 1 `createGoal` 失败 → Toast 错误 + 保留表单数据，用户可重试
- Step 2 `generateStrategy` 超时（>45s）→ 展示 "AI 正在处理，稍后可在策略列表查看" + 轮询（复用 §21 GenerationProgress timeout 逻辑）
- Step 3 `activateStrategy` 冲突（severity=block）→ 展示冲突预览（CC-06 §2.5）+ 引导用户先停用冲突策略
- 任一步骤网络错误 → 通用 ErrorBoundary 捕获，展示 Retry 按钮

### 29.3 无持仓空状态的分级处理

```
Portfolio 页面 Empty State:

┌──────────────────────────────────────────────────────┐
│  📊 Track Your Investments                            │
│                                                       │
│  Connect your broker account to automatically         │
│  import and track your portfolio.                     │
│                                                       │
│  [Connect Broker Account]  → /settings/broker         │
│                                                       │
│  ─ or ─                                               │
│                                                       │
│  Don't have a broker yet? You can still create        │
│  strategies and track tasks without connecting.       │
│  [Start with a Strategy]  → §29.2 Wizard              │
│                                                       │
└──────────────────────────────────────────────────────┘
```

> **无持仓不阻塞核心流程**：用户可以在不连接券商的情况下使用 Goal→Strategy→Task 的核心路径。Portfolio 数据为空时，AI 策略生成跳过 holdings 上下文（CC-06 §2.2 步骤 4 降级为空），报告生成跳过 Portfolio 段（CC-07 §3.1.2 MVD 降级）。

---

## 30. Data Architecture v0.2 — Demo/Production 数据统一

### 30.1 变更摘要

**之前**: Demo 页面 (`demov1.1-*.astro`) 使用 `mock-data.ts` 硬编码数据，Production 页面走 API。两条轨道数据完全隔离。

**之后**: Demo 和 Production 共享同一个 API 数据路径。Demo 数据通过 `pnpm seed:demo` 写入数据库。

### 30.2 已移除的 Demo Prop 分叉

以下 Island 的 `demo` prop 已标记为 `@deprecated`，`if (demo)` 分支已移除：

| Island | 移除的 Demo 逻辑 |
| --- | --- |
| `GoalManager.tsx` | 内存 mock goals → 改为 API fetch |
| `StrategyManager.tsx` | 内存 mock strategies → 改为 API fetch |
| `MarketDashboard.tsx` | 直接注入 mock snapshots → 改为 API fetch + 轮询 |
| `PortfolioManager.tsx` | localStorage 种子数据 → 改为 API fetch |

### 30.3 Seed 命令

```bash
pnpm seed:demo    # 写入 ~70+ demo 实体 (用户/目标/策略/持仓/市场数据等)
```

### 30.4 `mock-data.ts` 状态

已标记 `@deprecated`。仍被部分 Astro 页面静态导入（非 Island），待后续完全迁移后删除。
