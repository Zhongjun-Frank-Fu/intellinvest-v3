# Module: Web Experience — Pages & Feature Specs (M-01d)

> **拆分自**: [module-web-experience.md](module-web-experience.md) §18-20, §23-24, §28-30
> **内容**: 冲突解决 UI、实时更新、状态管理、Settings 页面、Community Workshop、Recommendation 闭环、空状态 CTA、数据架构 v0.2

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
