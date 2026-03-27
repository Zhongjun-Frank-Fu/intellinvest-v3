# CC-25: Chat Domain Handler Contracts

> **关联文档**: [M-08 AI Orchestration §2.1](../modules/module-ai-orchestration.md) · [CC-11 Chat Intent Routing](cc-chat-intent-routing.md) · [M-13 Conversation](../modules/module-conversation.md)

## 1. Purpose

定义 Chat 模块中各领域 Handler 的职责边界、依赖关系和数据访问模式。Chat 模块作为 AI 能力与业务领域的桥接层，需要明确每个 handler 的契约。

## 2. Architecture

```
User Message
    ↓
Chat HSM v1.03 (State Machine)
    ↓ intent classification
Intent Router
    ├─ goal intent     → GoalHandler
    ├─ strategy intent → StrategyHandler
    ├─ task intent     → TaskHandler
    ├─ portfolio intent → PortfolioHandler
    ├─ report intent   → ReportHandler
    ├─ market intent   → MarketDataResolver
    └─ general         → DefaultHandler (chat.respond)
```

## 3. Handler Inventory

| Handler | File | Accessed Repos | AI Use Cases | Events Published |
|---------|------|----------------|--------------|------------------|
| GoalHandler | `chat/goal-handler.ts` | goalRepo, strategyRepo | goal.setup, goal.enhance | goal.created, goal.updated |
| StrategyHandler | `chat/strategy-handler.ts` | goalRepo, strategyRepo, tacticRepo | strategy.setup, strategy.evaluate | strategy.created |
| TaskHandler | `chat/task-handler.ts` | dailyTaskRepo, tacticRepo | task.generate | task.generated |
| PortfolioHandler | `chat/portfolio-handler.ts` | portfolioRepo, strategyRepo, executionRepo | portfolio.review | execution.proposed |
| ReportHandler | `chat/report-handler.ts` | reportRepo | report.generate | report.generated |
| MarketDataResolver | `chat/market-data-resolver.ts` | marketRepo (read-only) | — | — |

## 4. Known Technical Debt

**问题**: 所有 Handler 直接访问其他模块的 Repository，绕过公共 contract。

**当前状态** (`R!` in dependency matrix):
```typescript
// strategy-handler.ts
const { orchestrator, goalRepo, strategyRepo, eventBus } = container;
```

**目标状态** (通过 Service Layer 解耦):
```typescript
// strategy-handler.ts (future)
const { orchestrator, strategyService, eventBus } = container;
const goal = await strategyService.getGoalById(goalId);
```

**迁移计划**:
1. Phase 1 (current): Direct repo access (working but coupled)
2. Phase 2: Extract `StrategyService`, `PortfolioService`, `TaskService`
3. Phase 3: Chat handlers import services, not repos

## 5. Error Handling

所有 Handler 遵循统一错误处理：
- AI 调用失败 → 返回自然语言错误消息（不暴露内部错误）
- Repo 访问失败 → 500 + 日志记录 + 用户友好消息
- 验证失败 → 返回引导性提示（"请提供更多信息"）

## 6. Streaming Protocol

所有 Handler 通过 SSE 返回流式响应：
```
POST /v3/chat/stream
Content-Type: text/event-stream

data: {"type":"text","content":"..."}
data: {"type":"card","card_type":"strategy_setup","data":{...}}
data: {"type":"done"}
```
