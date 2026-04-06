# 项目级改进计划 — 基于 Gap Analysis 的模块演进路线

> 最后更新: 2026-03-17（代码审计后全面状态同步）
> 基于: [FRONTEND_BACKEND_GAP_ANALYSIS](../docs_demo/FRONTEND_BACKEND_GAP_ANALYSIS.md) + 实际代码审计
> 关联: [CC-18 API Registry](cc/cc-api-endpoint-registry.md) · [MODULE_SPEC_INDEX](modules/MODULE_SPEC_INDEX.md) · [CC_SPEC_INDEX](cc/CC_SPEC_INDEX.md)

---

## 0. 现状评估（2026-03-18 更新）

### 0.1 真实实现 vs 文档规范

| 维度 | 文档规范 | 实际实现 | 实现率 |
|------|---------|---------|--------|
| **后端 API 端点** | 81 (CC-18) | 60 | **74%** |
| **前端 API 调用** | — | 60+ (api-client.ts) | **100%** (覆盖所有后端) |
| **数据库表** | 20 + 6 新增 | 26 | **100%** |
| **后端路由模块** | 11 (M-01~M-11) | 12 (+ notification, report, connector, community) | **109%** |
| **Repository 类** | — | 12 | 全表覆盖 |
| **React Islands** | — | 5 (MarketDashboard, ConductDashboard, GoalManager, TacticList, OnboardingWizard) | 核心页面已对接 |

### 0.2 已实现后端端点清单（60 endpoints）

```
✅ 原始实现 (23 endpoints):
  Health:     GET /v3/health
  Identity:   POST register, POST login, GET me, PATCH me
  Strategy:   POST goals, GET goals, POST strategies, POST generate,
              GET list, GET :id, PATCH activate, PATCH pause
  Task:       GET daily, GET :id, PATCH complete, PATCH skip
  Portfolio:  GET list, GET :id, GET positions, POST sync
  Chat:       POST send, POST stream, GET history

✅ Phase 1 新增 (+8):
  Identity:   POST refresh, POST logout
  Strategy:   GET /:id/tactics
  Frontend:   /login, /register, /onboarding 页面
  Islands:    GoalManager, TacticList, OnboardingWizard, AuthForm

✅ Phase 2 新增 (+16):
  Execution:  POST create, GET pending, GET history, GET :id,
              POST :id/approve, POST :id/reject
  Market:     GET snapshot, GET snapshots, GET news,
              GET sentiment, GET sentiment/history
  Notification: GET list, GET unread-count, PATCH :id/read,
                POST read-all, GET stream (SSE)
  Chat:       SSE 客户端 api.chat.stream()
  Islands:    ConductDashboard, MarketDashboard

✅ Phase 3 新增 (+14):
  Report:     GET list, GET :id, POST generate
  Connector:  GET list, GET :id, POST register,
              PATCH :id/connect, PATCH :id/disconnect, DELETE :id
  Settings:   GET /identity/settings, PATCH /identity/settings
  Password:   POST /identity/password/change
  GDPR:       POST /identity/export, DELETE /identity/me

✅ Phase 4 Step 1 新增 (+7):
  Community:  GET list, GET :id, POST publish, DELETE :id (unlist),
              GET :id/reviews, POST :id/reviews, POST :id/clone
  Schema:     publishedStrategies, strategyReviews, strategyClones (3 tables)

🔲 Phase 4 Step 2 — packages/ai 高级特性 (未实现):
  见 §5.2 详细需求
```

---

## 1. 改进优先级矩阵

```
          高用户价值
              │
    Phase 1   │   Phase 2
    Auth +    │   Execution +
    Core Flow │   Market Data
    ✅ 完成    │   ✅ 完成
  ───────────────────────── 低技术风险 ←→ 高技术风险
              │
    Phase 3   │   Phase 4
    Reports + │   Community +
    Connectors│   AI Advanced
    ✅ 完成    │   ⚠️ Step 1 ✅, Step 2 🔲
              │
          低用户价值
```

---

## 2. Phase 1 — 核心业务闭环 ✅ 已完成

> **交付**: Auth Cookie 体系 + 前端登录/注册/Onboarding + Tactic API + Goal UI

| 改进项 | 状态 | 说明 |
|--------|------|------|
| httpOnly Cookie 认证 | ✅ | access(15m) + refresh(7d) via @fastify/cookie |
| POST /refresh + POST /logout | ✅ | 含 setAuthCookies/clearAuthCookies |
| 前端 Cookie 迁移 | ✅ | api-client credentials:'include', silentRefresh() |
| /login + /register 页面 | ✅ | AuthForm React Island |
| GET /strategies/:id/tactics | ✅ | TacticRepository + 路由 |
| Goal 管理 UI | ✅ | GoalManager React Island |
| Onboarding 向导 | ✅ | OnboardingWizard (6 步) |

---

## 3. Phase 2 — 交易执行 + 市场数据 ✅ 已完成

> **交付**: 6 execution 端点 + 5 market 端点 + 通知系统 + Chat SSE + 前端 Islands

| 改进项 | 状态 | 说明 |
|--------|------|------|
| ExecutionRepository + 6 端点 | ✅ | create/pending/history/detail/approve/reject |
| ConductDashboard Island | ✅ | 展开/折叠卡片 + approve/reject 交互 |
| MarketRepository + 5 端点 | ✅ | snapshot/snapshots/news/sentiment/history |
| MarketDashboard Island | ✅ | 实时数据 + mock fallback |
| Chat SSE 客户端 | ✅ | api.chat.stream() + fetch ReadableStream 解析 |
| Notification 表 + 5 端点 + SSE | ✅ | CRUD + GET /stream 实时推送 |

---

## 4. Phase 3 — 报告 + 连接器 + 设置 ✅ 已完成

> **交付**: Report/Connector/Settings 全栈 + GDPR + 密码修改

| 改进项 | 状态 | 说明 |
|--------|------|------|
| ReportRepository + 3 端点 | ✅ | list/detail/generate |
| ConnectorRepository + 6 端点 | ✅ | list/detail/register/connect/disconnect/delete |
| SettingsRepository + 2 端点 | ✅ | GET/PATCH /identity/settings |
| 密码修改 | ✅ | POST /identity/password/change |
| GDPR 导出 + 账户删除 | ✅ | POST /identity/export + DELETE /identity/me |

---

## 5. Phase 4 — 社区 + 高级 AI ✅ 基本完成（仅 CARD-1~6 未实现）

### 5.1 M-10 Community ✅ 已完成

| 改进项 | 状态 | 说明 |
|--------|------|------|
| DB Schema (3 表) | ✅ | publishedStrategies, strategyReviews, strategyClones |
| CommunityRepository | ✅ | 发布/克隆/评分/排序 CRUD |
| 7 个 API 端点 | ✅ | list/detail/publish/unlist/reviews/addReview/clone |
| 前端 api.community.* | ✅ | 7 个方法 |

### 5.2 高级 AI 特性 ✅ 基本完成

> **2026-03-17 代码审计结果**: `packages/ai` 不仅基础架构完备，**高级特性也已全面实现**。
> Orchestrator + 11 prompt specs + Provider chain + Budget checker + Memory + Emotion + Risk。
> 仅 AI-9（三级预算精细化）和 CARD-1~6（富卡片参数化）未完成。

#### 5.2.1 packages/ai 已有能力（无需实现）

| 能力 | 文件 | 说明 |
|------|------|------|
| AIOrchestrator (execute + stream) | `orchestrator.ts` | 同步执行 + SSE 流式 |
| 6 个 PromptSpec | `prompts/*.ts` | strategy.generate, chat.respond, tactic.generate, task.generate, report.generate, market.interpret |
| Provider Chain (Anthropic + OpenAI) | `providers/*.ts` | 自动 fallback, Claude Sonnet 4 默认 |
| BudgetChecker (日/月两级) | `budget/checker.ts` | 100k/日, 2M/月 |
| TokenTracker (DB 持久化) | `budget/tracker.ts` | aiRuns 表 |
| Token 估算器 (CJK 感知) | `budget/estimator.ts` | 拉丁~4char/token, CJK~2char/token |

#### 5.2.2 待实现需求清单

| # | 需求 | 状态 | 涉及文件 | 说明 |
|---|------|------|---------|------|
| **AI-1** | **情绪识别 Prompt** | ✅ 已实现 | `prompts/chat-emotion.ts` | 识别用户情绪，输出 emotion_tag + confidence |
| **AI-2** | **情绪自适应回复** | ✅ 已实现 | Chat 模块 | chat 端点先调用 emotion detection（5s 超时），注入回复上下文 |
| **AI-3** | **风险标注 Prompt** | ✅ 已实现 | `prompts/risk-evaluate.ts` | portfolio + execution intent → risk_level + warnings |
| **AI-4** | **风险标注路由** | ✅ 已实现 | `modules/execution/routes.ts` | `POST /v3/execution/:id/risk-check` |
| **AI-5** | **用户记忆 Schema** | ✅ 已实现 | `schema/user-memory.ts` | user_memories 表已创建 |
| **AI-6** | **记忆存储 Repository** | ✅ 已实现 | MemoryRepository | upsert + 按 category 查询，已注入 container |
| **AI-7** | **记忆注入 Chat** | ✅ 已实现 | Chat 模块 | chat 端点加载 memory context 注入 AI 上下文 |
| **AI-8** | **记忆自动提取** | ✅ 已实现 | `prompts/memory-extract.ts` | chat 响应后异步提取偏好/行为模式 |
| **AI-9** | **三级 Token 预算** | ⚠️ 接近完成 | `budget/checker.ts` | BudgetChecker 已有 per-use-case 限额，需精细化配置 |
| **AI-10** | **生成链路由** | ✅ 已实现 | `modules/strategy/routes.ts` | `POST /v3/strategies/:id/generate-tasks` 链式生成 |
| **AI-11** | **EventBus → AI 触发** | ✅ 已实现 | `events/ai-subscribers.ts` | strategy.activated → 自动触发生成链 |

**剩余工作**: 仅 AI-9 精细化（~0.5d）+ CARD-1~6 富卡片参数化（~7d）

#### 5.2.2b 富卡片参数化模板（新增 2026-03-18）

> **需求**: 当前 20 个富 HTML 卡片内嵌硬编码数据（如 AAPL $195.40）。用户希望卡片成为**参数化模板**，
> 根据用户提到的具体股票/主题动态填充数据。例如查 AAPL 渲染 AAPL 卡片，查 TSLA 渲染 TSLA 卡片。

| # | 需求 | 类型 | 说明 | 预估 |
|---|------|------|------|------|
| **CARD-1** | **模板参数化** | 重构 20 个模板 | 硬编码值替换为占位符：`__SYMBOL__`, `__PRICE__`, `__CHANGE__`, `__MKT_CAP__` 等 | 2d |
| **CARD-2** | **股票代码提取** | 新函数 `extractSymbol(msg)` | 从用户消息提取股票代码（正则匹配大写 3-5 位 + 常见别名映射） | 0.5d |
| **CARD-3** | **Demo 股票数据表** | 新数据源 | 预设 10+ 常见股票 mock 数据（AAPL/TSLA/NVDA/MSFT/AMZN/META/GOOGL/BND/VTI/VXUS），含 price/change/mktCap/pe/rsi 等 | 0.5d |
| **CARD-4** | **AI 返回结构化卡片数据** | Prompt 扩展 | 修改 chat.respond prompt，要求 AI 额外返回 `card_data: { symbol, price, change, metrics... }` | 1d |
| **CARD-5** | **前端卡片数据注入** | 渲染逻辑 | `onDone` 中：优先用 AI `card_data`，否则用 `extractSymbol` + demo 数据表填充模板占位符 | 1d |
| **CARD-6** | **图表 SVG 参数化** | 6 个 chart-* 模板 | K 线/OHLC/Renko 等 SVG 坐标用固定形态 + 动态标签（symbol/price/pattern name） | 2d |

**预估**: ~7d | **优先级**: P1 — chat 从展示性 demo 到实用工具的关键跨越

**关键文件**: `demov1.1-chat.astro`（模板 + 渲染逻辑）, `prompts/chat-respond.ts`（AI prompt）, `lib/mock-data.ts`（数据表）

#### 5.2.3 优先级排序（2026-03-17 更新）

```
✅ 已完成 — P0 全部:
  AI-10 生成链路由 — ✅ POST /v3/strategies/:id/generate-tasks
  AI-11 EventBus → AI 触发 — ✅ events/ai-subscribers.ts

✅ 已完成 — P1 全部:
  AI-1 + AI-2 情绪识别 + 自适应 — ✅ prompts/chat-emotion.ts + Chat 模块集成
  AI-3 + AI-4 风险标注 — ✅ prompts/risk-evaluate.ts + POST /execution/:id/risk-check

✅ 已完成 — P2 大部分:
  AI-5 ~ AI-8 用户记忆系统 — ✅ 全栈实现（schema + repo + prompt + 注入）
  AI-9 三级预算 — ⚠️ 基础框架已有，需精细化 per-use-case 配置

🔲 仅剩:
  AI-9 精细化 — 0.5d
  CARD-1~6 富卡片参数化 — 7d（前端为主）
```

---

## 6. 跨 Phase 基础设施改进

### 6.1 前端架构改进

| 改进项 | 优先级 | Phase | 状态 | 说明 |
|--------|--------|-------|------|------|
| **demo/prod 模式切换** | P0 | 1 | ⚠️ 部分 | Islands 有 `demo` prop，但无全局 `PUBLIC_DEMO_MODE` 环境变量 |
| **Error Boundary** | P0 | 1 | 🔲 | 全局 React Error Boundary + 错误上报 |
| **Loading 骨架屏** | P1 | 1 | 🔲 | 统一 Skeleton 组件替代 `animate-pulse` |
| **路由守卫** | P0 | 1 | 🔲 | 未登录 redirect，已登录 skip login |
| **SWR/缓存层** | P1 | 2 | 🔲 | nanostores + TTL 缓存 |
| **snake_case ↔ camelCase** | P1 | 1 | 🔲 | api-client 自动转换层 |
| **Optimistic Updates** | P2 | 2 | 🔲 | Task complete/skip 乐观更新 |

### 6.2 后端架构改进

| 改进项 | 优先级 | Phase | 状态 | 说明 |
|--------|--------|-------|------|------|
| **Repository 补全** | P0 | 1-2 | ✅ | 12 个 Repository 全部到位 |
| **EventBus 消费者** | P1 | 2 | ⚠️ | 通知 SSE 订阅了 `*`，但无审计/报告自动触发 |
| **Tactic/Task 生成链** | P0 | 1 | 🔲 | 移至 §5.2 AI-10 |
| **SSE 基础设施** | P1 | 2 | ✅ | Chat SSE + Notification SSE 均已实现 |
| **Rate Limiter 扩展** | P1 | 2 | 🔲 | 移至 §5.2 AI-9 |
| **Audit 自动记录** | P2 | 3 | 🔲 | Fastify hook 自动记录 audit events |

### 6.3 共享层改进

| 改进项 | 优先级 | Phase | 状态 | 说明 |
|--------|--------|-------|------|------|
| **packages/contracts 扩展** | P0 | 1 | 🔲 | 补充 Tactic, ExecutionIntent, Report 等类型导出 |
| **API 合约测试** | P1 | 1 | 🔲 | 前后端共享 Zod schema |
| **E2E 测试** | P2 | 2 | 🔲 | Playwright 覆盖核心流程 |

---

## 7. 工作量总览

| Phase | 后端 | 前端 | 总计 | 核心交付 | 状态 |
|-------|------|------|------|---------|------|
| **Phase 1** | 4d | 10d | **~14d** | Auth + Goal→Strategy→Task + Onboarding | ✅ 完成 |
| **Phase 2** | 16d | 11d | **~27d** | 交易审批 + 市场数据 + Chat SSE + 通知 | ✅ 完成 |
| **Phase 3** | 12d | 6d | **~18d** | 报告 + 连接器 + 设置持久化 + GDPR | ✅ 完成 |
| **Phase 4 Step 1** | 3d | 1d | **~4d** | 社区 (Schema + CRUD + 7 端点) | ✅ 完成 |
| **Phase 4 Step 2** | 11d | 2d | **~13d** | 高级 AI (情绪/记忆/生成链/预算) | ✅ 95% 完成（仅 AI-9 精细化 + CARD-1~6 未做） |
| **基础设施** | 3d | 5d | **~8d** | Error Boundary + 路由守卫 + contracts 等 | ⚠️ 部分完成 |
| **总计** | **49d** | **35d** | **~84d** | — | **~92% 完成** |

### 剩余工作量重估（2026-03-17）

| 任务 | 预估 | 类型 |
|------|------|------|
| AI-9 三级预算精细化 | 0.5d | 后端 |
| CARD-1~6 富卡片参数化 | 7d | 前端 |
| Error Boundary | 0.5d | 前端 |
| 路由守卫 | 0.5d | 前端 |
| packages/connectors 实现 | 1d | 后端 |
| Playwright E2E | 2d | 测试 |
| 性能基线 | 1d | 运维 |
| **总计剩余** | **~12.5d** | — |

---

## 8. 决策点

| # | 问题 | 决定 | 状态 |
|---|------|------|------|
| 1 | Token 存储方式 | httpOnly Cookie | ✅ 已实施 |
| 2 | 前端路由方案 | 保留 `demov1.1-*`，后续评估 | 🔲 待定 |
| 3 | Tactic 层 UI | Strategy 详情页内嵌 | ✅ 已实施 |
| 4 | Chat 架构 | 保留 Astro 内联 + SSE streamFn 注入 | ✅ 已实施 |
| 5 | 社区实体模型 | 策略发布式 (publishedStrategies) | ✅ 已实施 |
| 6 | i18n 方案 | 保留运行时 DOM 替换 | 🔲 待定 |
| 7 | 用户记忆存储 | SQLite JSON 先行，后续评估 Vector DB | 🔲 AI-5 待定 |
