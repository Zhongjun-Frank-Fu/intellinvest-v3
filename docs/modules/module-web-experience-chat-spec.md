# Module: Web Experience — Chat System Specification (M-01b)

> **拆分自**: [module-web-experience.md](module-web-experience.md) §25
> **关联文档**: [M-08 AI Orchestration](module-ai-orchestration.md) · [CC-25 Chat Domain Handlers](../cc/cc-chat-domain-handler-contracts.md) · [M-13 Conversation](module-conversation.md)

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

