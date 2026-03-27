# Module: Web Experience — UI Patterns Library (M-01c)

> **拆分自**: [module-web-experience.md](module-web-experience.md) §10-14, §21-22
> **内容**: 错误处理、加载状态、Skeleton、AI 生成 UI、表单验证、导航结构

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

