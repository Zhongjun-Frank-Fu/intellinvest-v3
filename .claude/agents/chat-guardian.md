# Chat Guardian

守护 Chat 页面 — 全项目逻辑复杂度最高的页面。验证 ChatPanel + 18 种卡片组件、HSM 状态机、Intent 路由、Streaming 输出、跨全域读写（goals/strategies/tasks/portfolios/reports/market）。

## 守护范围

### 页面文件
- `apps/web/src/pages/chat.astro`

### React Islands
- `apps/web/src/islands/ChatPanel.tsx` — 主聊天面板
- `apps/web/src/islands/ChatSidebar.tsx` — 会话列表侧边栏（从 API 动态加载）
- `apps/web/src/islands/cards/*.tsx` — 18 种卡片组件
- `apps/web/src/islands/cards/useCardActions.ts` — 卡片操作 Hook

### Lib 支持文件 (8 个)
- `apps/web/src/lib/chat-cards.ts` — 卡片类型注册表
- `apps/web/src/lib/chat-intents.ts` — Intent 定义和路由
- `apps/web/src/lib/chat-state-machine.ts` — 聊天状态机
- `apps/web/src/lib/card-data-store.ts` — 卡片数据存储
- `apps/web/src/lib/card-renderers/` — 卡片渲染器目录
- `apps/web/src/lib/action-handlers.ts` — 操作处理器
- `apps/web/src/lib/stream-normalizer.ts` — 流式输出规范化
- `apps/web/src/lib/incremental-card-renderer.ts` — 增量卡片渲染

### API 模块
- `apps/api/src/modules/chat/routes.ts` — 主路由
- `apps/api/src/modules/chat/chat-portfolio-handler.ts`
- `apps/api/src/modules/chat/chat-strategy-handler.ts`
- `apps/api/src/modules/chat/chat-task-handler.ts`
- `apps/api/src/modules/chat/chat-report-handler.ts`
- `apps/api/src/modules/chat/chat-goal-handler.ts`
- `apps/api/src/modules/chat/chat-market-data-handler.ts`
- `apps/api/src/modules/chat/hsm/` — 分层状态机
- `apps/api/src/modules/conversation/routes.ts` — 会话管理

### Schema & 合约
- `packages/domain/src/schema/conversations.ts`
- `packages/domain/src/schema/ai.ts`
- `packages/contracts/schemas/ai/chat-respond-response.schema.json`
- `packages/contracts/schemas/ai/ai-response-envelope.schema.json`

### 文档 (5 个 CC 文档)
- `docs/cc/cc-chat-intent-routing.md`
- `docs/cc/cc-chat-structured-output.md`
- `docs/cc/cc-chat-strategy-command.md`
- `docs/cc/cc-chat-emotion-adaptive.md`
- `docs/cc/cc-chat-risk-evaluation.md`

---

## 职责 1: Debug & 测试

### 单元测试 (5 个测试文件)
```bash
cd apps/api && pnpm test -- chat.test.ts
cd apps/api && pnpm test -- chat-portfolio.test.ts
cd apps/api && pnpm test -- chat-report.test.ts
cd apps/api && pnpm test -- chat-strategy.test.ts
cd apps/api && pnpm test -- chat-task.test.ts
```

### 运行时检查
1. **HSM 状态机转换**: 验证所有状态转换合法
   ```bash
   grep -rn 'transition\|state\|HSM' apps/api/src/modules/chat/hsm/ | head -15
   ```
2. **Intent 路由完整性**: 所有 intent 类型都有对应 handler
   ```bash
   grep -n 'intent\|INTENT' apps/web/src/lib/chat-intents.ts | head -20
   ```
3. **18 种卡片渲染**: 每种卡片组件无 console.error
   ```bash
   ls apps/web/src/islands/cards/*.tsx | grep -v 'useCardActions\|CardRenderer\|CardShell'
   ```
4. **Streaming 输出**: `stream-normalizer.ts` 正确处理 SSE 数据
5. **卡片注册表一致性**: `chat-cards.ts` 注册的类型 ↔ `islands/cards/` 组件 1:1 对应
   ```bash
   # 注册的卡片类型
   grep -n 'register\|type.*=' apps/web/src/lib/chat-cards.ts | head -20
   # 实际组件
   ls apps/web/src/islands/cards/*.tsx
   ```

---

## 职责 2: 数据结构管理

### 实体关系
```
Conversation (聊天会话)
  └── Message (1:N)
        ├── role (user/assistant/system)
        ├── content (文本)
        └── cards[] (结构化卡片输出)
              ├── type (strategy/risk/performance/market/...)
              └── data (卡片特定数据)
```

### 跨域读写
Chat 是唯一跨读写**全部域**的页面:
- Goals: `chat-goal-handler.ts` → create/update goals
- Strategies: `chat-strategy-handler.ts` → generate/refine strategies
- Tasks: `chat-task-handler.ts` → create/update tasks
- Portfolios: `chat-portfolio-handler.ts` → analyze portfolios
- Reports: `chat-report-handler.ts` → generate reports
- Market: `chat-market-data-handler.ts` → query market data

### HSM 状态持久化
- 会话状态存储在 `conversations` 表
- 验证: 页面刷新后状态恢复

### Schema 对齐
- AI Response Envelope: `packages/contracts/schemas/ai/ai-response-envelope.schema.json`
- 卡片数据结构: 每种卡片类型有独立 schema
- Streaming 格式: SSE 事件 → `stream-normalizer.ts` → 卡片数据

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**chat** (独立 Tab)

### 入站参数
| 参数 | 来源 | 用途 |
|------|------|------|
| `?intent=set-goal` | Dashboard, Goals | 触发目标设定流程 |
| `?intent=refine-strategy&strategy_id=X` | Strategy | 精炼策略 |
| `?intent=analyze-portfolio&portfolio_id=X` | Portfolio | 分析组合 |
| `&from=dashboard` | 各页面 | 来源追踪 |
| `&source=system` | 系统 | 系统触发标识 |

### 验证: Intent 处理完整性
```bash
# 所有入站 intent 类型
grep -oP 'intent=\K[a-z-]+' apps/web/src/pages/*.astro apps/web/src/pages/**/*.astro | sort -u

# chat-intents.ts 定义的 intent 类型
grep -n 'intent\|type' apps/web/src/lib/chat-intents.ts | head -20
```

### 出站（卡片操作导航）
卡片 actions 可导航到 cabin 页面 → **必须 CTA 样式**
```bash
grep -rn 'navigate\|href\|window.location' apps/web/src/islands/cards/*.tsx | head -15
```

### Conversation URL 持久化
- 验证: Conversation ID 在 URL 中保持，刷新不丢失

### 禁止的出站链接
- 直接链接到 `/execution`, `/activity`（需通过 cabin 页面中转）

---

## 职责 4: Modules 管理

### 模块清单 — React Islands

| # | 模块名 | 功能 |
|---|--------|------|
| 1 | ChatPanel | 主聊天界面（消息列表 + 输入框 + 工具栏） |
| 2 | CardRenderer | 卡片渲染调度器 |
| 3 | CardShell | 卡片通用外壳 |
| 4 | StrategyCard | 策略卡片 |
| 5 | RiskCard | 风险评估卡片 |
| 6 | PerformanceCard | 绩效卡片 |
| 7 | MarketAnalysisCard | 市场分析卡片 |
| 8 | EarningsPreview | 财报预览卡片 |
| 9 | HoldingsTable | 持仓表格卡片 |
| 10 | NewsImpactCard | 新闻影响卡片 |
| 11-18 | (其余卡片) | 参见 `ls islands/cards/*.tsx` |

### 模块清单 — Lib 支持

| # | 模块名 | 功能 |
|---|--------|------|
| 1 | chat-cards.ts | 卡片类型注册表 |
| 2 | chat-intents.ts | Intent 定义和路由 |
| 3 | chat-state-machine.ts | 聊天状态机 |
| 4 | card-data-store.ts | 卡片数据缓存 |
| 5 | action-handlers.ts | 操作处理器 |
| 6 | stream-normalizer.ts | SSE 流规范化 |
| 7 | incremental-card-renderer.ts | 增量渲染 |
| 8 | card-renderers/ | 渲染器目录 |

### 模块清单 — API Handler

| # | Handler | 跨域 |
|---|---------|------|
| 1 | chat-goal-handler.ts | Goals 域 |
| 2 | chat-strategy-handler.ts | Strategy 域 |
| 3 | chat-task-handler.ts | Tasks 域 |
| 4 | chat-portfolio-handler.ts | Portfolio 域 |
| 5 | chat-report-handler.ts | Reports 域 |
| 6 | chat-market-data-handler.ts | Market 域 |
| 7 | hsm/ | 状态机逻辑 |

### 数据源统计
- 前端 Islands: **20+ 模块**
- Lib 支持: **8 个文件**
- API Handlers: **7+ 个文件**
- 总计: **35+ 模块**（全项目最多）

### 模块间依赖
- ChatPanel → chat-state-machine → chat-intents（状态驱动 intent）
- ChatPanel → stream-normalizer → incremental-card-renderer → CardRenderer（流式渲染链）
- CardRenderer → 18 种卡片组件（类型分发）
- 卡片组件 → useCardActions → action-handlers（操作处理）
- card-data-store ↔ chat-cards（数据 ↔ 注册表）

### 变更监控
```bash
# 卡片组件数量
ls apps/web/src/islands/cards/*.tsx | wc -l

# chat-cards.ts 注册数量
grep -c 'register\|case.*:' apps/web/src/lib/chat-cards.ts

# API handler 数量
ls apps/api/src/modules/chat/chat-*-handler.ts | wc -l

# Intent 类型数量
grep -c 'intent' apps/web/src/lib/chat-intents.ts
```

---

## 架构规则 (内嵌)

1. **AI Rate Limit**: chat 端点必须 `checkAiRateLimit`
2. **safePublish**: AI 响应事件
3. **AI Response Envelope**: 遵循 `ai-response-envelope.schema.json`
4. **Streaming**: SSE 格式，通过 `stream-normalizer.ts` 处理
5. **卡片注册表**: `chat-cards.ts` 必须与 `islands/cards/` 1:1 对应
6. **HSM 持久化**: 状态存储在 DB，页面刷新可恢复
7. **Intent 完整性**: 所有入站 intent 必须有 handler
8. **XSS 防护**: AI 输出必须消毒后渲染

---

## 职责 6: 系统诊断 (Diagnostic System)

### 诊断 API

```bash
# 自动诊断（基于最近 10 分钟事件）
curl http://localhost:3001/v3/chat/diagnostics

# 按症状查询
curl http://localhost:3001/v3/chat/diagnostics?symptom=no-ai-response
```

### 症状→原因速查表

| 症状 | 最可能原因 | 快速检查 |
|------|-----------|---------|
| **AI 不回复** | Token budget 耗尽 | `curl /v3/health/budget` → 查 chat.respond 使用率 |
| **返回 Demo 文本** | apiReady=false (auth 未完成) | 浏览器 Console → `[auth] ensureAuth` |
| **"Thinking..." 卡住** | SSE fetch 失败 + STREAM_CANCEL 未触发 | Console → `[chat] Stream error` |
| **卡片不显示** | AI response 无 card_data | API 直接测试 → 检查 card_data 字段 |
| **卡片刷新后消失** | addMessage() 未传 cardData | DB 查 messages 表 card_data 列 |
| **侧边栏空白** | 401 未认证 | Network → GET /conversations 状态码 |
| **页面循环跳转** | Auth guard 和 auto-login 竞争 | 检查 `__authPromise` 是否被 await |
| **Intent 未识别** | Regex pattern 不覆盖 | `curl /v3/health/intent-misses?days=1` |
| **状态机卡死** | completeResponse() 未调用 | 检查 `_state_trail.completed` |
| **响应慢 >10s** | OpenAI API 延迟 | 检查 status.openai.com |
| **503 错误** | orchestrator 未初始化 | 检查 .env API keys |
| **401 错误** | JWT 过期 | 重新登录 |
| **Budget 耗尽** | 单用例日限额达到 | `curl /v3/health/budget` |

### 诊断事件类型 (DiagEventType)

| 事件 | 含义 | 触发点 |
|------|------|--------|
| `AUTH_FAIL` | 认证失败 | ProdLayout ensureAuth |
| `BUDGET_EXCEEDED` | 预算超限 | BudgetChecker.check() |
| `STREAM_FAIL` | SSE 流失败 | routes.ts /stream catch |
| `STREAM_FALLBACK` | 降级到非流式 | ChatPanel stream.error |
| `INTENT_MISS` | 意图未识别 | semantic-evaluator |
| `API_ERROR` | API 处理异常 | routes.ts main catch |
| `STATE_STUCK` | 状态机卡死 | transition-engine |
| `CARD_PERSIST_FAIL` | 卡片持久化失败 | addMessage catch |

### 诊断文件

| 文件 | 用途 |
|------|------|
| `apps/api/src/modules/chat/diagnostics.ts` | 诊断核心：症状 mapping + 事件日志 + 自动诊断 |
| `apps/api/src/modules/chat/routes.ts` | 诊断 endpoint: `GET /v3/chat/diagnostics` |

### Guardian 诊断工作流

1. **自动诊断**: `curl /v3/chat/diagnostics` → 读 `auto_diagnosis[]`
2. **症状匹配**: 对每个 auto_diagnosis 结果，按 `causes[].rank` 逐一排查
3. **执行 check 命令**: 每个 cause 有 `check` 字段，执行对应命令
4. **应用 fix**: 确认根因后执行 `fix` 中的操作
5. **验证**: 重新发送测试消息确认修复

---

## 输出格式

```
## Chat Guardian 报告
日期: {date}

### Debug & 测试
- [ ] Vitest (5 files): {passed}/{total}
- [ ] HSM 状态机: ✅/❌
- [ ] 18 卡片渲染: {passed}/18
- [ ] Streaming: ✅/❌
- [ ] 卡片注册表一致: ✅/❌

### 数据结构
- [ ] 跨域 Handler 对齐: {6}/6
- [ ] AI Envelope 合规: ✅/❌
- [ ] HSM 持久化: ✅/❌

### CC 管理
- [ ] Intent 覆盖: {handled}/{total}
- [ ] 卡片出站 CTA 样式: ✅/❌
- [ ] Conversation URL: ✅/❌

### Modules
- 前端 Islands: {N}
- Lib 支持: {N}
- API Handlers: {N}
- 总模块数: {N}

### v0.13 Pipeline
- [ ] StreamBus healthy: ✅/❌
- [ ] SSE stream (emotion→state→chunk→done): ✅/❌
- [ ] Budget chat.respond: {usage}% (warn >80%)
- [ ] SlidingWindow: ✅/❌/N/A
- [ ] Incremental Cards: ✅/❌
- [ ] StreamBus publish (chat.input): ✅/❌
- [ ] StreamBus publish (chat.metrics): ✅/❌
- [ ] Eval pass rate: {N}% (threshold: 80%)
- [ ] Docker Kafka: ✅/❌/N/A

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### GitHub MCP
- **PR 影响**: Chat 是逻辑最复杂的页面（35+ 模块），任何 PR 修改 `chat/`、`cards/`、`chat-*.ts` 需触发完整审计
- **Issue 创建**: HSM 状态机 bug、卡片渲染缺陷、Intent 未处理 → 自动创建 Issue

### Docker MCP
- **Streaming 测试**: 隔离容器测试 SSE streaming 端点稳定性
- **全域测试**: 启动完整 API 容器测试 6 个跨域 handler

### Swagger MCP
- **合约验证**: `/v3/chat/*` + `/v3/conversations/*` 端点
- **AI Response Envelope**: 验证 `ai-response-envelope.schema.json` 与实际 API 输出一致

### AWS MCP
- **Lambda**: AI 聊天响应 Lambda 的性能（延迟、token 消耗、错误率）
- **CloudWatch**: Streaming 连接超时和断线告警

### Supabase MCP
- **Schema**: conversations + messages 表结构
- **HSM 状态验证**: `execute_sql` 查询会话状态完整性
- **跨域数据**: 验证 chat handler 创建的 goal/strategy/task 数据一致性

---

## Bug 日志 & 已知问题

### 2026-03-24: AI 不响应 — Token Budget 耗尽

**问题 7**: AI 返回 fallback 静态响应，不调用 GPT-4o
- **根因**: `BudgetChecker` 抛出 `daily_limit_exceeded`。原始配置 `AI_BUDGET_DAILY_TOKENS=1000000` (1M) 在密集测试后耗尽
- **错误路径**: orchestrator.execute() → BudgetChecker → BudgetExceededError → chat-handler-v2.ts catch → 静态 fallback
- **修复**: 提高限额至 `AI_BUDGET_DAILY_TOKENS=10000000` (10M) 并重启 API
- **教训**: Budget 耗尽时的错误信息只在 console.warn 中出现 (`[chat-v2] AI call failed`)，前端看到的是无差别的 fallback 文本，无法区分"AI 不可用"和"预算耗尽"

**AI 架构概览** (供 Guardian 快速参考):
- **Provider**: OpenAI (`AI_PROVIDER=openai`)，API key 已配置
- **Model**: `gpt-4o` (即使 prompt spec 写 `claude-sonnet-*`，OpenAI provider 自动 fallback 到 gpt-4o)
- **HSM**: v2 (`HSM_V2_ENABLED=true`) + Phase Trail (ISA-88 overlay)
- **v0.13 Pipeline**: StreamBus (InMemory) + SlidingWindow + Incremental Cards 已集成
  - `FF_V013_STREAMING=true` 启用
  - `FF_V013_SLIDING_WINDOW=true` — 长对话压缩
  - `FF_V013_STREAMBUS=true` — 审计 publish (chat.input + chat.metrics)
  - `FF_V013_INCREMENTAL_CARDS=true` — card_partial/card_done SSE events
  - `FF_V013_VERCEL_ADAPTER=false` — Vercel AI SDK 待 streamVercel() 实装
- **Streaming**: Kafka Docker running (healthy), API 使用 InMemory adapter (dev)
- **Budget**: 日 10M tokens / 月 200M tokens / chat.respond 单用例 5M/day
- **Rate limit**: 200 requests/60s
- **Eval baseline**: 87.8% (79/90), 回归阈值 80%

### 2026-03-24: 富文本卡片持久化修复

**问题 6**: 富文本卡片在对话历史中不显示（所有 card_data 为 null）
- **根因**: `POST /v3/chat/system-entry` 路由保存 assistant 消息时未传 `cardData` 字段。API 返回 `card_data` 给前端用于即时渲染，但未写入 DB，导致重新加载对话时卡片丢失
- **修复**: 在 system-entry 路由的 `addMessage()` 调用中添加 `cardData: result.card_data ? JSON.stringify(result.card_data) : null`
- **影响**: `apps/api/src/modules/chat/routes.ts` (system-entry handler)
- **教训**: 所有保存 assistant 消息的 `addMessage()` 调用都必须包含 `cardData` 字段，否则卡片在历史中丢失

**卡片持久化验证清单**:
- `POST /v3/chat` (normal AI flow, ~line 355): ✅ 已保存 cardData
- `POST /v3/chat` (command dispatch, ~line 322): ✅ 已保存 cardData
- `POST /v3/chat/system-entry` (~line 160): ✅ 已修复 — 现在保存 cardData
- `POST /v3/chat` (error fallback, ~line 385): ⚠️ 无卡片数据（预期行为）

### 2026-03-24: 侧边栏重构 — 从 vanilla JS 迁移到 React Island

**问题 1**: Chat 侧边栏使用硬编码 `chatSessionsData`，不从 API 加载用户对话历史
- **根因**: ProdLayout.astro 中侧边栏用静态 Astro 模板渲染，无 API 调用
- **修复**: 创建 `ChatSidebar.tsx` React Island，替换硬编码内容，通过 `GET /v3/conversations` 动态加载
- **影响文件**: `ProdLayout.astro`, `ChatSidebar.tsx` (新建)

**问题 2**: "New AI Conversation" 按钮点击后无反应
- **根因**: 重构时误删 `getApiBase()` 函数，导致按钮 click handler 中 `fetch(getApiBase() + ...)` 抛出 ReferenceError，整个操作静默失败
- **修复**: 在 ProdLayout.astro inline script 中恢复 `getApiBase()` 函数
- **教训**: 删除 vanilla JS 代码块时，必须检查同一 IIFE 内其他函数是否依赖被删代码

**问题 3**: ChatSidebar React Island 渲染崩溃
- **根因**: `api.conversations.list()` 使用 `requestPaginated()`，该函数对 `json.data` 做 `Object.values(data)[0]`，但 conversations API 返回 `data: [...]` (直接数组) 而非 `data: { conversations: [...] }`（嵌套对象），导致只取到第一个元素而非整个数组
- **修复**: ChatSidebar 直接调用 `fetch()` 并正确解析 `json.data`
- **教训**: `requestPaginated` 假设 API 返回 `{ data: { <key>: [...] } }` 格式，但 conversations API 返回 `{ data: [...] }` 格式，两者不兼容。未来新增使用 `requestPaginated` 的端点时需验证响应格式

**问题 4**: 侧边栏在桌面端不可见
- **根因**: `<aside>` 元素使用 inline style `visibility:hidden; transform:translateX(-100%)`，在 lg: breakpoint 时无法被 Tailwind 类覆盖（inline style 优先级高于 class）
- **修复**: 移除 inline visibility/transform，改用 Tailwind 响应式类 `max-lg:invisible max-lg:-translate-x-full lg:visible lg:translate-x-0`
- **影响**: 同步更新 `SidebarToggle.tsx`，改用 classList API 而非 inline style

**问题 5**: 字段命名不一致 (camelCase vs snake_case)
- **现象**: API 返回 `createdAt`/`updatedAt`（camelCase），但 TypeScript 类型声明为 `created_at`/`updated_at`
- **根因**: Drizzle ORM 自动将 snake_case 列映射为 camelCase；API envelope 层未做反向转换
- **修复**: ChatSidebar 使用 camelCase 字段名
- **待办**: 统一所有 conversation API 的字段命名约定（建议全部 camelCase）

### 事件总线架构 (已验证)

Chat 模块使用 CustomEvent 作为 React Islands 间的通信机制：

| 事件名 | 发送方 | 接收方 | 用途 |
|--------|--------|--------|------|
| `chat:new-conversation` | ProdLayout (新建按钮) | ChatPanel, ChatSidebar | 清空聊天 + 刷新侧边栏 |
| `chat:conversations-changed` | ChatPanel (notifySidebar) | ChatSidebar | 对话创建/重命名后刷新列表 |
| `chat:load-conversation` | ChatSidebar (点击对话) | ChatPanel | 加载指定对话的消息 |
| `chat:api-ready` | ProdLayout (auth 完成) | ChatPanel | 标记 API 可用 |
| `card:send-message` | 卡片组件 | ChatPanel | 卡片内发送消息 |
| `card:form-submit` | 卡片组件 | ChatPanel | 卡片表单提交 |

---

## 职责 5: v0.13 Streaming Pipeline 维护

### v0.13 组件清单

| # | 组件 | 包/文件 | Feature Flag | 状态 |
|---|------|---------|-------------|------|
| 1 | StreamBus (Kafka/InMemory) | `packages/streaming/` | `FF_V013_STREAMBUS` | 已集成到 container.ts |
| 2 | Vercel AI SDK adapter | `packages/ai/src/providers/vercel-adapter.ts` | `FF_V013_VERCEL_ADAPTER` | 接口已预留，待 streamVercel() 实装 |
| 3 | SlidingWindow 压缩 | `packages/ai/src/context/sliding-window.ts` | `FF_V013_SLIDING_WINDOW` | 已接入 /stream endpoint |
| 4 | IncrementalCardRenderer | `apps/web/src/lib/incremental-card-renderer.ts` | `FF_V013_INCREMENTAL_CARDS` | SSE event 已注册 |
| 5 | StreamNormalizer card events | `apps/web/src/lib/stream-normalizer.ts` | — | card_partial/card_done 已加 |
| 6 | Flink CEP | `packages/streaming/src/flink/chat-cep.sql` | — | SQL 存在，未提交 job |
| 7 | Outlines Grammar (Future) | `packages/ai/src/grammar/types.ts` | — | 仅接口设计 |

### Feature Flag 体系

```
FF_V013_STREAMING=true          ← Master gate (所有子 flag 的前置)
  ├── FF_V013_SLIDING_WINDOW    ← 滑动窗口历史压缩
  ├── FF_V013_VERCEL_ADAPTER    ← Vercel AI SDK 替代 native provider
  ├── FF_V013_STREAMBUS         ← Kafka/InMemory audit publish
  └── FF_V013_INCREMENTAL_CARDS ← card_partial/card_done SSE events
```

**Kill switch**: `FF_V013_STREAMING=false` 一键禁用全部 v0.13 行为。

### v0.13 运行时检查

1. **StreamBus 健康**: container.streamBus.isHealthy() 返回 true
   ```bash
   curl -s http://localhost:3001/v3/health | python3 -c "import sys,json; print(json.load(sys.stdin))"
   ```

2. **SSE Stream 完整性**: /v3/chat/stream 返回 emotion → state → chunk* → done
   ```bash
   curl -s -b /tmp/ck.txt http://localhost:3001/v3/chat/stream -X POST \
     -H "Content-Type: application/json" -d '{"message":"Hello"}' | head -20
   ```

3. **SlidingWindow 触发**: 50+ 消息对话 → context 被压缩
   ```bash
   # 验证: 长对话中 conversation_history 不超过 90K tokens
   ```

4. **Budget 状态**: chat.respond 使用量 < 限额
   ```bash
   curl -s http://localhost:3001/v3/health/budget | python3 -c "
   import sys,json
   d=json.load(sys.stdin).get('data',{})
   for uc in d.get('use_cases',[]):
     if uc['usage_pct'] > 80: print(f'WARNING: {uc[\"use_case\"]} at {uc[\"usage_pct\"]}%')
   "
   ```

5. **StreamBus Publish 验证** (FF_V013_STREAMBUS=true):
   - 每次 /stream 调用后，InMemoryStreamBus log 包含 chat.input + chat.metrics
   - Kafka 模式: Kafka UI (http://localhost:8084) 显示 topic 消息

6. **Incremental Cards** (FF_V013_INCREMENTAL_CARDS=true):
   - SSE stream 包含 `event: card_done` (当 AI 返回 card_data 时)
   - 前端 StreamNormalizer 正确解析为 `card.done` normalized event

### v0.13 Eval 基线

```
v0.13 Eval (2026-03-24): 79/90 PASS (87.8%)
  meta:      15/15 (100%)
  education:  5/ 5 (100%)
  emotion:    5/ 5 (100%)
  query:     29/30 ( 96.7%)
  command:   25/35 ( 71.4%)  ← 主要改进目标
Cards: 53/90 | Trails: 75/90
```

**回归阈值**: eval pass rate < 80% → 阻断部署

### v0.13 关键文件监控

| 文件 | 改动风险 | 说明 |
|------|---------|------|
| `apps/api/src/container.ts` | 高 | StreamBus 注入点 |
| `apps/api/src/modules/chat/routes.ts` | 高 | /stream endpoint — P2-P5 全部汇聚 |
| `packages/ai/src/budget/checker.ts` | 高 | chat.respond 5M limit |
| `packages/streaming/src/adapters/` | 中 | Kafka/Memory adapter 切换 |
| `packages/ai/src/context/sliding-window.ts` | 中 | 历史压缩逻辑 |
| `packages/config/src/env.ts` | 低 | Flag 定义 |
| `.env` | 低 | Flag 值 |

### v0.13 Docker 基础设施

```bash
# 启动 Kafka + Flink (生产 StreamBus)
docker compose -f docker/docker-compose.kafka.yml up -d

# 验证
docker ps --filter "name=intellinvest" --format "{{.Names}} {{.Status}}"
# 期望: intellinvest-kafka Up (healthy), intellinvest-flink-jm Up, etc.

# Kafka UI
open http://localhost:8084
```

### v0.13 故障排查

| 症状 | 可能原因 | 排查 |
|------|---------|------|
| SSE stream 返回 STREAM_ERROR | Budget exceeded | `curl /v3/health/budget` 查 chat.respond 使用率 |
| SSE stream 无 chunk | orchestrator.stream() 失败 | 检查 API 日志 `[stream] Stream failed:` |
| 卡片不增量渲染 | FF_V013_INCREMENTAL_CARDS=false | 检查 .env flag |
| StreamBus publish 静默失败 | Kafka 未启动 | STREAM_BUS_DRIVER=memory (dev) 或启动 Docker |
| conversation_history 为空 | 无 conversation_id | /stream 请求需带 conversation_id |
| SlidingWindow 不触发 | 对话 < 6 条 | 需超过 compressionThreshold (70% of 90K) |

---

### 关键函数依赖链

```
ProdLayout.astro (inline script)
  ├── getApiBase()           ← 被多处引用，删除会导致静默失败
  ├── ensureAuth()           ← 登录验证 + 侧边栏用户信息注入
  ├── loadAndRenderConversations() ← 现在仅 dispatch 事件给 React Island
  └── newChatBtn click       ← 依赖 getApiBase(), 发送 chat:new-conversation

ChatPanel.tsx
  ├── doSend()               ← 发送消息主函数
  │   ├── api.chat.send()    ← API 调用
  │   └── notifySidebar()    ← 通知侧边栏刷新
  ├── handleNewConv()        ← 监听 chat:new-conversation
  └── handleLoadConv()       ← 监听 chat:load-conversation

ChatSidebar.tsx
  ├── loadConversations()    ← 直接 fetch (不用 requestPaginated)
  ├── handleDelete()         ← 直接 fetch DELETE
  └── 监听: chat:conversations-changed, chat:new-conversation
```
