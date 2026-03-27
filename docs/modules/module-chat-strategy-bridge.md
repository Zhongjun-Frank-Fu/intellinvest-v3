# Module Addendum: Chat→Strategy Bridge (M-03/M-08 Extension)

> **关联文档**: [M-03 Strategy](module-strategy.md) · [M-08 AI Orchestration](module-ai-orchestration.md) · [CC-20 Chat→Strategy Command](../cc/cc-chat-strategy-command.md) · [CC-11 Intent Routing](../cc/cc-chat-intent-routing.md) · [CC-06 Strategy→Task Flow](../cc/cc-strategy-task-flow.md) · [GLOSSARY](../GLOSSARY.md) · [STRATEGY_CHAT_WORKFLOW](../STRATEGY_CHAT_WORKFLOW.md)

> 本文档是 M-03（Strategy）和 M-08（AI Orchestration）的扩展规格，定义 Chat 模块通过命令桥接协议直接调用 Strategy 模块的功能。这不是一个独立模块，而是跨模块桥接的职责声明和契约定义。

---

## 1. Purpose

在 Chat 模块（M-08 管辖的 AI 对话流）和 Strategy 模块（M-03 管辖的策略生命周期）之间建立命令桥接层，使用户通过自然语言对话完成策略生成全流程（参数提取 → Goal 创建 → 策略生成 → DB 持久化），无需离开 Chat 界面。

---

## 2. Responsibilities

### 2.1 本桥接层负责

- 检测 Chat 消息中的策略生成命令意图（`intent.category = "command"`）
- 调用 `strategy.setup` PromptSpec 从自然语言提取结构化投资参数
- 管理多轮对话参数累加（`_setup_state` 合并逻辑）
- 在信息充分时自动创建 Goal（调用 M-03 `createGoal`）
- 调用 M-03 `generateStrategy` 生成策略并持久化
- 构建 `strategy_setup_form` 和 `strategy_setup_result` 卡片响应
- 发出 `strategy.created` 事件（标注 `source: 'chat'`）

### 2.2 本桥接层不负责

- **不**负责策略的状态管理（draft/active/paused/archived — M-03 负责）
- **不**负责 Tactic/Task 生成（由用户 action button 触发 M-04 → CC-06 流程）
- **不**负责 Chat 对话管理、情绪检测、记忆提取（M-08 已有流程）
- **不**负责前端 ChatPanel 组件逻辑（M-01 Web Experience 负责）
- **不**替代 M-03 的 `POST /v3/strategies/generate` 端点（并行存在）
- **不**负责市场数据获取（`strategy.generate` 内部调用 M-06）

---

## 3. Owned Canonical Objects

本桥接层**不拥有任何新的 canonical object**。操作的所有实体归属已有模块：

| Entity | Owner | 本层操作 |
|--------|-------|---------|
| UserGoal | M-03 | 创建（通过 `goalRepo.create`） |
| Strategy | M-03 | 创建（通过 `strategyRepo.create`） |
| StrategyVersion | M-03 | 创建（通过 `strategyRepo.createVersion`） |
| ChatMessage | M-08 | 读取（conversation_context） |
| AiRun | M-08 | 关联（strategy.setup + strategy.generate 的 ai_run_id） |

### 3.1 新增 AI 能力

| PromptSpec | ID | Owner | 用途 |
|-----------|-----|-------|------|
| strategy-setup | `strategy.setup` | M-08 (AI Orchestration) | NL→结构化参数提取 |

> `strategy-setup` 注册在 M-08 的 PromptRegistry 中，由 Orchestrator 统一管理。

---

## 4. Read Models / Projections

无新增 Read Model。桥接层使用已有投影：

| Projection | 来源 | 用途 |
|-----------|------|------|
| 用户 Goals 列表 | M-03 `goalRepo.findByUserId` | 匹配 existing_goal_name |
| Strategy + Version | M-03 `strategyRepo.create` | 创建后返回 card_data |

---

## 5. Public Contracts

### 5.1 Commands (写操作)

本桥接层**不暴露新的 API 端点**。策略生成通过已有 `POST /v3/chat` 端点触发，内部分发到 `handleStrategyGeneration()`。

| Command | 触发方式 | 调用的 M-03 Contract | 前置条件 |
|---------|---------|---------------------|---------|
| Chat 策略生成 | `POST /v3/chat` + `intent.category = "command"` | `createGoal` → `generateStrategy` | 用户已认证 + intent 检测为 command |

### 5.2 内部函数契约

```typescript
// apps/api/src/modules/chat/strategy-handler.ts

/**
 * Chat→Strategy 桥接处理器
 *
 * @param request - Fastify 请求（含 user.sub）
 * @param reply - Fastify 响应
 * @param userMessage - 原始用户消息
 * @param chatOutput - chat.respond 的输出（含 intent, response_text, _setup_state）
 * @param container - DI 容器
 *
 * @returns ok() 响应:
 *   - ready=false: card_type='strategy_setup_form' + _setup_state
 *   - ready=true:  card_type='strategy_setup_result' + suggested_actions
 */
export async function handleStrategyGeneration(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
): Promise<void>;
```

### 5.3 Queries (读操作)

无新增 Query。

### 5.4 Events (发出的事件)

| Event | Payload 变更 | 触发条件 |
|-------|-------------|---------|
| strategy.created | 新增 `source: 'chat'` 字段 | Chat 内策略生成成功 |
| goal.created | 无变更 | Chat 内自动创建 Goal |

> 事件 payload 扩展向后兼容（新增可选字段）。

---

## 6. Inbound Dependencies

| 依赖模块 | 依赖内容 | 通信方式 |
|---------|---------|---------|
| M-08 AI Orchestration | Orchestrator.execute() — strategy.setup + strategy.generate | 同步调用 |
| M-03 Strategy | goalRepo, strategyRepo — CRUD 操作 | 同步调用（DI 注入） |
| M-02 Identity & Access | UserContext (request.user.sub) | 请求 middleware |

---

## 7. Outbound Dependencies

| 目标模块 | 提供内容 | 通信方式 |
|---------|---------|---------|
| M-01 Web Experience | card_data + suggested_actions（ChatPanel 消费） | HTTP 响应 |
| M-04 Tactic & Task | 后续 action "生成任务" 触发（前端直接调用 M-04 API） | HTTP（非本层） |
| M-11 Audit & Ops | strategy.created 事件（source: 'chat'） | 事件写入 |

---

## 8. State Machine

本桥接层引入一个**隐式的会话级状态机**（非持久化，仅在 Chat 对话上下文中存在）：

```
                        用户发送策略相关消息
(none) ─────────────────────────────────────> collecting
                                                 │
                     ┌───────────────────────────┘
                     │                           │
                     │ ready=false               │ ready=true
                     │ (参数不足)                │ (参数充分)
                     ▼                           ▼
              collecting ◄──────────        generating
                     │     补充信息              │
                     │                           │
                     │ 用户放弃                  │ 生成成功
                     │ (发送无关消息)             │
                     ▼                           ▼
               abandoned                    completed
              (隐式结束)                  (strategy_setup_result)
                                                 │
                                                 │ 用户点击 action
                                                 ▼
                                          action_executed
                                        (activate/generateTasks)
```

**状态说明**:

| 状态 | 表现 | 持久化 |
|------|------|--------|
| collecting | 返回 `strategy_setup_form` 卡片 + `_setup_state` | 前端内存（_setup_state） |
| generating | AI 调用中（用户等待） | 无 |
| completed | 返回 `strategy_setup_result` 卡片 | Strategy + StrategyVersion in DB |
| abandoned | 用户发送无关消息，_setup_state 自然过期 | 无 |
| action_executed | action 按钮执行完成 | 依赖 M-03/M-04 DB 操作 |

> **设计决策**: 状态不持久化到 DB。`_setup_state` 仅在前端 ChatPanel 组件的 messages 数组中保存，随会话自然生命周期管理。

---

## 9. Error Modes

| 错误场景 | 错误码 | 处理策略 | 用户影响 |
|----------|--------|---------|---------|
| strategy.setup AI 调用失败 | E5301 | 返回友好提示 + 建议重试 | 看到错误消息，可重新输入 |
| strategy.setup 输出 schema 校验失败 | E5302 | 重试一次 → 返回 setup_form 卡片 | 看到参数表单，手动补充 |
| strategy.generate AI 调用失败 | E5301 | 返回 error card + 跳转建议 | 看到错误 + "前往策略页面手动创建" |
| Goal 已存在同名 | 非错误 | 通过 existing_goal_name 匹配复用 | 无感知 |
| 同一 Goal 已有 active Strategy | E3003 | 返回 409 + 建议 pause 旧策略 | 看到提示 + 跳转建议 |
| BudgetChecker 日限额超出 | E4029 | 返回 429 + 剩余额度信息 | "今日 AI 额度已用完" |
| 用户未认证 | E1001 | auth middleware 拦截 | 跳转登录页 |

---

## 10. Quality Constraints

### 10.1 性能

- **参数提取**: strategy.setup 延迟 < 3s p95
- **完整生成**: emotion + respond + setup + generate 总延迟 < 20s p95
- **卡片渲染**: 前端 HTML 生成 < 50ms
- **Action 执行**: activate < 500ms, generateTasks < 15s

### 10.2 一致性

- Goal 和 Strategy 创建在同一请求中完成（无分布式事务风险 — 单 DB）
- StrategyVersion 不可变性由 M-03 保证
- `_setup_state` 丢失（用户刷新页面）→ 降级为单轮交互（可接受）

### 10.3 安全

- 所有用户输入经过 CC-11 §11 定义的净化规则
- AI 输出经 AJV schema 校验
- Goal/Strategy 创建绑定 `request.user.sub`（用户隔离）
- Card action navigate 路径白名单校验

### 10.4 可测试性

- **单元测试**: 参数合并逻辑、formFields 构建、responseText 构建
- **集成测试**: `chat-strategy.test.ts` 覆盖 5 个用例（单轮/多轮/已有Goal/非命令/AI失败）
- **AI 测试**: strategy.setup 使用录制的 mock 输出验证参数提取准确性
- **Fixture**: 复用 `packages/testing/fixtures/goals.ts` + `strategies.ts`

---

## 11. M-03 Strategy Module 扩展

本桥接层对 M-03 的影响：

### 11.1 新增 Command 消费方

M-03 §6.1 Commands 表中 `createGoal` 和 `generateStrategy` 新增一个消费方：

| Command | 现有消费方 | 新增消费方 |
|---------|-----------|-----------|
| createGoal | Web → POST /v3/strategies (goals) | Chat strategy-handler |
| generateStrategy | Web → POST /v3/strategies/generate | Chat strategy-handler |

### 11.2 strategy.created 事件 payload 扩展

M-03 §6.3 Events: `strategy.created` payload 新增可选字段 `source`:

```typescript
// 扩展后的 payload
{
  strategy_id: string,
  goal_id: string,
  user_id: string,
  version: number,
  // 新增
  ai_generated?: boolean,     // true when generated via AI
  source?: 'chat' | 'strategy_page',  // creation source
}
```

### 11.3 无 State Machine 变更

桥接层创建的 Strategy 初始状态为 `draft`，与 M-03 §9 定义的状态机一致。激活等后续操作通过标准 M-03 API 完成。

---

## 12. M-08 AI Orchestration 扩展

本桥接层对 M-08 的影响：

### 12.1 新增 PromptSpec

M-08 PromptRegistry 新增一条：

| PromptSpec | use_case | 版本 | 说明 |
|-----------|----------|------|------|
| strategy-setup | `strategy.setup` | 1.0.0 | NL→结构化参数提取 |

### 12.2 chat-respond 版本升级

| 字段 | 旧值 | 新值 |
|------|------|------|
| version | 1.2.0 | 1.3.0 |
| system_prompt | 无 Command Detection | 新增 Command Detection 章节 |

### 12.3 Token Budget 新增

BudgetChecker 注册新 use_case:

| use_case | max_tokens_per_call | budget_category | 说明 |
|----------|--------------------|-----------------|----|
| strategy.setup | 1024 | chat | 参数提取归入 chat 日预算 |

---

## 13. Open Questions

| # | 问题 | 提议 | 状态 |
|---|------|------|------|
| OQ-B-01 | 桥接层是否需要独立的 rate limit？ | v3 复用 chat endpoint rate limit（10 req/min）；观察策略生成频率 | Open |
| OQ-B-02 | 是否需要 "undo" 能力（删除刚创建的 Goal/Strategy）？ | v3 不需要（用户可去 Goals 页面 abandon）；如需求强烈再加 | Open |
| OQ-B-03 | 多用户并发创建策略（同一 Goal）如何处理？ | 单用户场景不存在并发问题；如扩展到团队版需加锁 | Open |
| OQ-B-04 | 是否支持 SSE streaming 模式的策略生成？ | v3 同步响应；v3.1 可用 SSE 推送分阶段进度 | Open |
