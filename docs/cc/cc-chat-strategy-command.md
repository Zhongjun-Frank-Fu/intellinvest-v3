# CC-20: Chat→Strategy Command Bridge

> **关联文档**: [CC-05 AI Orchestration Flow](cc-ai-orchestration-flow.md) · [CC-06 Strategy→Task Flow](cc-strategy-task-flow.md) · [CC-11 Chat Intent Routing](cc-chat-intent-routing.md) · [CC-13 Chat Structured Output](cc-chat-structured-output.md) · [M-03 Strategy](../modules/module-strategy.md) · [M-08 AI Orchestration](../modules/module-ai-orchestration.md) · [GLOSSARY](../GLOSSARY.md) · [STRATEGY_CHAT_WORKFLOW](../STRATEGY_CHAT_WORKFLOW.md)

> 本文档定义 Chat 模块到 Strategy 模块的**命令桥接协议**：如何从自然语言对话中检测策略生成意图、提取结构化参数、自动创建 Goal、调用策略生成、并通过可操作卡片返回结果。

---

## 1. 设计原则

1. **一站式完成**：用户在 Chat 中发起策略生成，无需跳转到 Strategy 页面。Goal 缺失时自动创建最小化 Goal。
2. **渐进收集**：参数不足时返回表单卡片提示补充，支持多轮对话累加参数（不强制一次输入所有信息）。
3. **命令与查询分离**：策略"生成"是 command（创建 DB 记录），策略"分析"是 query（只读展示）。通过 `intent.category = "command"` 区分。
4. **按需执行**：策略生成后不自动链式执行 tactic/task 生成（额外 ~4500 tokens），通过 action buttons 让用户按需触发。
5. **Prompt 职责分离**：`chat.respond` 负责意图检测，`strategy.setup` 负责参数提取，`strategy.generate` 负责策略生成。三者独立，各自可调优。

---

## 2. 命令意图检测

### 2.1 检测机制

策略生成命令通过 `chat.respond` PromptSpec（v1.3+）在常规 Chat 处理中检测：

```
用户消息 → chat.respond (系统提示词含 Command Detection 章节)
         → output.intent = {
             category: "command",
             target_module: "strategy",
             target_command: "generate"
           }
```

**不引入独立的命令检测 API 或模型**（与 CC-11 §9.2 一致）。

### 2.2 触发条件

| 类别 | 关键词 | intent 输出 |
|------|--------|------------|
| 创建策略 | "生成策略", "创建策略", "制定策略", "做一个策略", "generate strategy", "create strategy" | command / strategy / generate |
| 投资规划 | "帮我规划投资", "投资计划", "资产配置方案", "build a portfolio", "make me a plan" | command / strategy / generate |
| 绑定 Goal | "给我的XX目标生成策略", "for my XX goal" | command / strategy / generate |

### 2.3 排除条件

| 消息模式 | 正确路由 | 理由 |
|----------|---------|------|
| "分析我的策略" | query → CC-11 D1 strategy_revise | 不是创建新策略 |
| "优化策略" / "调整策略" | intent: strategy-refine | 修改而非创建 |
| "策略表现如何" | query → CC-13 D1 | 只读查询 |
| "回测" | query → CC-11 D1 backtest_request | 分析行为 |

### 2.4 双重检测（纵深防御）

前端 `detectIntent()` 作为 fallback：当后端 `chat.respond` 未能正确设置 command intent 时，前端可通过关键词匹配触发 `generate-strategy` intent，引导用户使用更明确的措辞重试。

---

## 3. 参数提取协议

### 3.1 参数定义

| # | 参数 | 类型 | 必需 | 默认值 | 来源 |
|---|------|------|------|--------|------|
| 1 | goal_title | string | **YES** | - | 用户消息 |
| 2 | target_amount | string | no | null | 用户消息 |
| 3 | target_date | string (YYYY-MM-DD) | no | null | 用户消息 |
| 4 | risk_tolerance | enum(conservative/moderate/aggressive) | **YES** | - | 用户消息 |
| 5 | investment_horizon | enum(short/medium/long) | no | "medium" | 推断 or 用户 |
| 6 | monthly_budget | string | no | null | 用户消息 |
| 7 | experience_level | enum(beginner/intermediate/advanced) | no | "intermediate" | 推断 |
| 8 | preferred_assets | string[] | no | null | 用户消息 |
| 9 | existing_goal_name | string | no | null | 用户消息 |

**最低就绪条件**: `goal_title` AND `risk_tolerance` 均非空 → `ready = true`

### 3.2 PromptSpec

- **ID**: `strategy-setup`
- **use_case**: `strategy.setup`
- **temperature**: 0.1（确定性提取）
- **max_tokens**: 1024
- **model**: claude-sonnet-4-6（平衡速度与准确性）
- **output_schema_ref**: `ai/strategy-setup-response.schema.json`

### 3.3 输出结构

```typescript
interface StrategySetupResponse {
  ready: boolean;                        // 是否满足最低就绪条件
  parameters: {
    goal_title: string | null;
    target_amount: string | null;        // 纯数字字符串
    target_date: string | null;          // YYYY-MM-DD
    risk_tolerance: 'conservative' | 'moderate' | 'aggressive' | null;
    investment_horizon: 'short' | 'medium' | 'long' | null;
    monthly_budget: string | null;
    experience_level: 'beginner' | 'intermediate' | 'advanced' | null;
    preferred_assets: string[] | null;
    existing_goal_name: string | null;
  };
  missing: string[];                     // 缺失参数的 key 列表
  clarification_question: string | null; // 追问问题（用户语言）
  confidence: number;                    // 0.5 ~ 1.0
}
```

### 3.4 多轮参数累加

当 `ready = false` 时，当前提取结果通过 `_setup_state` 字段传递给前端。下一轮用户补充信息后，后端合并新旧参数：

```
Round 1: "生成策略" → { goal_title: null, risk_tolerance: null } → not ready
         返回 _setup_state = { goal_title: null, risk_tolerance: null }

Round 2: "退休基金，中等风险" → 新提取 { goal_title: "退休基金", risk_tolerance: "moderate" }
         合并: previousState ∪ newExtraction → { goal_title: "退休基金", risk_tolerance: "moderate" }
         → ready = true → 执行生成
```

**合并规则**:
- 新提取的非 null 值覆盖旧值
- 新提取的 null 值保留旧值（避免丢失已收集参数）

---

## 4. 执行流程

### 4.1 完整流程图

```
用户消息
    │
    ▼
[AI-1] chat.emotion (已有)
    │
    ▼
[AI-2] chat.respond v1.3 (增强)
    │
    ├─ intent.category ≠ "command" ──→ 正常 Chat 响应（CC-11/CC-13 流程）
    │
    └─ intent.category = "command"
       intent.target_module = "strategy"
       intent.target_command = "generate"
           │
           ▼
       [命令分发] handleStrategyGeneration()
           │
           ├─ 加载用户现有 Goals
           ├─ 读取 _setup_state（多轮累加）
           │
           ▼
       [AI-NEW] strategy.setup (新增)
           │
           ├─ ready = false ──→ 返回 strategy_setup_form 卡片
           │                    + _setup_state + clarification_question
           │                    （等待用户补充信息）
           │
           └─ ready = true
               │
               ├─ existing_goal_name 匹配? ──→ 使用已有 Goal
               │
               └─ 否 → goalRepo.create() → goal_id
                   │
                   ▼
               [AI-3] strategy.generate (复用)
                   │
                   ▼
               strategyRepo.create() + createVersion()
                   │
                   ▼
               [Event] strategy.created { source: 'chat' }
                   │
                   ▼
               返回 strategy_setup_result 卡片
               + suggested_actions:
                 [激活策略] [生成任务] [查看详情]
```

### 4.2 后续 Action 执行

用户点击 action button 后，由前端直接调用对应 API（不经过 Chat handler）：

| Action | API 调用 | 说明 |
|--------|---------|------|
| `activate_strategy` | `PATCH /v3/strategies/:id/activate` | M-03 契约: activateStrategy |
| `generate_tasks` | `POST /v3/strategies/:id/generate-tasks` | CC-06 流程: tactic.generate + task.generate |
| `navigate` | 前端路由跳转 | 无 API 调用 |

---

## 5. 卡片协议

### 5.1 strategy_setup_form

**触发条件**: `ready = false`（参数不足）

```typescript
{
  card_type: 'strategy_setup_form',
  title: 'Strategy Setup',
  data: {
    fields: FormField[],         // 7 个表单字段定义（含 label, value, required, type, options）
    collected: Record<string, unknown>,  // 已收集参数
    missing: string[],           // 缺失参数 key 列表
  }
}
```

**前端渲染**: 参数网格（filled pill / missing pill 样式），无实际表单输入 — 用户通过 Chat 补充信息。

### 5.2 strategy_setup_result

**触发条件**: `ready = true` → 策略生成成功

```typescript
{
  card_type: 'strategy_setup_result',
  title: string,               // 策略名称
  data: {
    strategy_id: string,
    goal_id: string,
    goal_title: string,
    methodology: string,
    asset_allocation: { allocations: Array<{ asset_class: string; target_pct: number }> },
    risk_parameters: Record<string, unknown>,
    constraints: Record<string, unknown> | null,
    rationale: string,
    profile: { risk_tolerance, investment_horizon, experience_level },
  }
}
```

**前端渲染**: 策略概览卡片（名称 + Goal 标签 + 资产配置条形图 + 风险 pill + rationale + action bar）。

### 5.3 与 CC-13 的关系

CC-20 新增的 2 种卡片类型扩展了 CC-13 §2 的 D1 域结构化输出。`strategy_setup_form` 和 `strategy_setup_result` 遵循 CC-13 定义的 `card_data` 信封格式：

```typescript
// CC-13 card_data 信封（不变）
{
  card_type: string,
  title: string,
  data: Record<string, unknown>
}
```

---

## 6. 事件协议

### 6.1 新增事件扩展

`strategy.created` 事件（CC-03 已定义）增加 `source` 字段：

```typescript
// strategy.created payload 扩展
{
  strategy_id: string,
  goal_id: string,
  user_id: string,
  version: number,
  ai_generated: true,
  source: 'chat' | 'strategy_page'  // 新增: 标识创建来源
}
```

**消费方影响**:
- Audit & Ops (M-11): 记录 source 字段用于创建渠道分析
- 无其他模块消费 source 字段（向后兼容）

### 6.2 不新增的事件

- 不新增 `chat.command.executed` 事件 — 复用 `strategy.created`
- 不新增 `strategy.setup.completed` 事件 — 参数提取是内部步骤，不需要跨模块通知

---

## 7. 错误处理

| 错误场景 | 错误码 | 处理策略 | 用户体验 |
|----------|--------|---------|---------|
| strategy.setup AI 调用失败 | E5301 | 返回友好提示 + 建议重试 | "抱歉，参数提取失败，请重新描述您的需求" |
| strategy.setup 输出 schema 校验失败 | E5302 | 重试一次 → 返回 strategy_setup_form | 用户看到表单卡片提示补充信息 |
| strategy.generate AI 调用失败 | E5301 | 返回 error card + 建议手动创建 | "策略生成失败，您可以前往策略页面手动创建" |
| Goal 创建失败 (DB error) | E3001 | 返回 500 + 建议重试 | 通用错误提示 |
| BudgetChecker 超限 | E4029 | 返回 429 + 今日额度信息 | "今日 AI 额度已用完，请明天再试" |
| 用户未认证 | E1001 | 返回 401 | 标准认证错误 |

---

## 8. 安全约束

### 8.1 输入净化

所有用户消息在进入 strategy.setup 前，必须经过 CC-11 §11 定义的输入净化：
- 截断至 2000 字符
- 移除控制字符
- 剥离 HTML 标签

### 8.2 输出验证

`strategy.setup` 的输出必须通过 AJV schema 校验（`ai/strategy-setup-response.schema.json`），防止 AI 返回非法结构。

### 8.3 Ownership 验证

- Goal 创建: `userId = request.user.sub`（绑定当前用户）
- 已有 Goal 匹配: 仅搜索 `goalRepo.findByUserId(userId, ...)`（用户隔离）
- Strategy 创建: `userId` 必须与 Goal.userId 一致
- Action 执行: `verifyOwnership()` 在 activate/generateTasks 前检查

### 8.4 Card Action 安全

action button 的 `navigate` 类型仅允许以下路径白名单：
```
/strategies, /goals, /tasks, /dashboard
```
其他路径拒绝跳转（防止开放重定向）。

---

## 9. 幂等性

| 操作 | 幂等性 | 实现方式 |
|------|--------|---------|
| strategy.setup (AI 提取) | 天然幂等 | 相同输入 → 相同输出（temperature=0.1） |
| Goal 创建 | 非幂等（每次创建新 Goal） | 通过 `existing_goal_name` 匹配避免重复 |
| Strategy 创建 | 非幂等 | trace_id 去重：同一 trace_id 不重复创建 |
| Action: activate_strategy | 幂等 | 已 active 的策略再次激活 → no-op |
| Action: generate_tasks | 非幂等 | 每次生成新的 Tactic/Task |

---

## 10. Token 消耗预算

| 流程 | AI 调用 | 预计 Tokens | Budget Category |
|------|---------|------------|----------------|
| 参数提取 | strategy.setup | ~800 | chat (归入 chat 日预算) |
| 策略生成 | strategy.generate | ~3000 | strategy (已有预算) |
| 情绪+对话 | emotion + respond | ~2300 | chat (已有预算) |
| **单轮总计** | | **~6100** | |
| 任务生成 (按需) | tactic + task | ~4500 | strategy (已有预算) |
| **含任务总计** | | **~10600** | |

**新增预算**: `strategy.setup` 需在 BudgetChecker 中注册 `use_case: 'strategy.setup'`，归入 chat category 日预算。

---

## 11. 与现有 CC 的关系

| CC 文档 | 关系 |
|---------|------|
| CC-05 | CC-20 在 CC-05 §8 的 Orchestrator 框架上新增 `strategy.setup` use_case；复用 `strategy.generate` |
| CC-06 | Action "生成任务" 触发 CC-06 定义的 Strategy→Task 生命周期 |
| CC-11 | CC-20 扩展 CC-11 D1 的 `strategy_create` 子意图——从导航跳转升级为 Chat 内命令执行 |
| CC-13 | CC-20 新增 2 种 card_type（`strategy_setup_form` + `strategy_setup_result`），遵循 CC-13 信封格式 |
| CC-10 | 错误处理和重试策略遵循 CC-10 的分类和代码规范 |
| CC-03 | `strategy.created` 事件扩展 `source` 字段（向后兼容） |
| CC-17 | strategy.setup 的参数提取结果可被 memory.extract 记录为 MemoryEvent（投资偏好信号） |

---

## 12. Open Questions

| # | 问题 | 提议 | 状态 |
|---|------|------|------|
| OQ-20-01 | 是否支持 SSE streaming 的策略生成进度？ | v3 使用同步响应；v3.1 可评估 SSE 分阶段推送 | Open |
| OQ-20-02 | 多轮状态是否需要持久化（当前仅前端 _setup_state）？ | v3 前端 _setup_state 足够；如果 session 超 30min 需要考虑 server-side 存储 | Open |
| OQ-20-03 | 是否需要"取消策略生成"能力？ | v3 不需要（生成 < 20s）；如果延迟增大需添加 AbortController | Open |
| OQ-20-04 | strategy.setup 是否需要 few-shot examples？ | v3 先不加（temperature=0.1 足够准确）；如果提取错误率 > 5% 再补充 | Open |
| OQ-20-05 | Action button 是否需要确认对话框（如"确认激活？"）？ | v3 直接执行（快速体验）；如果误操作投诉多再加 confirm | Open |
