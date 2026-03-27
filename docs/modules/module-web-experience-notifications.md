# Module: Web Experience — Notifications & Onboarding (M-01e)

> **拆分自**: [module-web-experience.md](module-web-experience.md) §15-17, §26-27
> **内容**: Open Questions、通知 & SmartDock、引导流程、错误消息标准、Chat→页面上下文传递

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

