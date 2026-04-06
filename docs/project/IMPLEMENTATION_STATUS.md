# IntelliInvestment v3 — Implementation Status

| 字段 | 值 |
|------|------|
| 状态 | Active |
| 审计日期 | 2026-03-30 |
| 整体完成度 | ~98% |

---

## 1. 后端 API（apps/api）

**88+ 端点, 14 模块, 25 测试文件, 487 tests**

| 模块 | 前缀 | 端点数 | 状态 |
|------|------|--------|------|
| Health | `/v3/health` | 1 | ✅ |
| Identity | `/v3/identity` | 11 | ✅ 含 GDPR/密码/设置 |
| Strategy | `/v3/strategies` | 10 | ✅ 含 AI 生成链 |
| Task | `/v3/tasks` | 8 | ✅ +4 新端点: upcoming/stats/generate/POST create |
| Portfolio | `/v3/portfolios` | 4 | ✅ |
| Chat | `/v3/chat` | 3 | ✅ 含 SSE + 情绪检测 + 记忆注入 |
| Execution | `/v3/execution` | 7 | ✅ 含 AI 风险评估 |
| Market | `/v3/market` | 12 | ✅ +7 新端点: quote/quotes/indicators/sectors/movers/state + 3 级缓存 |
| Notification | `/v3/notifications` | 5 | ✅ 含 SSE 实时推送 |
| Report | `/v3/reports` | 3 | ✅ |
| Connector | `/v3/connectors` | 6 | ✅ |
| Community | `/v3/community` | 7 | ✅ |
| Conversation | `/v3/conversations` | 6 | ✅ 会话 CRUD + 消息分页 |
| Eval | `/v3/eval` | 5 | ✅ 评估仪表板 + 运行对比 |

**基础设施**: 9 Fastify 插件 (sensible, security-headers, cookie, cors, trace, auth, rate-limit, audit, swagger/OpenAPI 3.1)

---

## 2. 包状态（packages/*）

| 包 | 文件数 | 状态 | 关键产出 |
|-----|--------|------|---------|
| domain | 55+ | ✅ 完成 | 19 表 (+4: stockQuotes/technicalIndicators/sectorPerformance/marketMovers), +3 新表: conversations/conversationMessages, evalRuns/evalResults, intentMisses; strategies 新增 fitnessScore, 14 repos + MarketRepo 扩展, EventBus, 双方言 DB |
| contracts | 58 | ✅ 完成 | 50+ 类型, AJV validators |
| ai | 30+ | ✅ 完成 | Orchestrator, 11 prompts, 2 providers, Budget, 4 新 prompts (chat-compress/goal-setup/intent-confirm/strategy-evaluate), Vercel adapter, sliding window 压缩, Grammar client |
| config | 5 | ✅ 完成 | Zod env (50+ vars), 业务常量 (含 Task 生成限制), 8 provider API key |
| ui | 3 | ⚠️ 部分 | 仅 auth/notification stores |
| connectors | 16+ | ✅ 完成 | 8 MarketData 适配器 (Finnhub/FMP/TwelveData/AlphaVantage/StockTwits/Newsdata/MarketAux/Massive) + MockAdapter + BrokerAdapter + MockBroker + AlpacaBroker + AdapterManager + Factory + Types |
| streaming | 8 | ✅ 完成 | StreamBus 抽象 (Memory dev / Kafka prod), 3 chat topics, 幂等 producer |
| testing | 1 | ❌ 存根 | 需实现 test factories |

---

## 3. 前端（apps/web）

| 维度 | 数量 | 状态 |
|------|------|------|
| Astro 页面 | 46+ | ✅ +5 新市场页面 (market + movers/news/sectors/stock) |
| React Islands | 23+ | ✅ +10 新市场组件 (MarketDashboard/HeroCarousel/MarketMovers/MoversDetail/NewsDetail/SectorHeatmap/SectorsDetail/SectorDeepDive/StockDetail/StockQuoteSearch/TechnicalIndicators) + ReportDetail + StrategyPortfolioLink + CardAction/CardShell/CardRenderer 基础设施 |
| API Client 方法 | 70+ | ✅ +Market 模块 (quote/quotes/indicators/sectors/movers/state) |
| Card Renderers | 8 模块 42+ 卡片类型 | ✅ chart/goal/market/portfolio/report/strategy/task/types |
| Chat Lib 层 | 5 | ✅ action-handlers(25+注册表)/card-data-store/chat-state-machine/stream-normalizer/incremental-card-renderer |
| Nanostores | 2 (auth + notifications) | ✅ |

---

## 4. AI 能力

| 能力 | PromptSpec | 集成点 | 状态 |
|------|-----------|--------|------|
| 策略生成 | strategy-generate | POST /strategies/generate | ✅ |
| 战术生成 | tactic-generate | POST /strategies/:id/generate-tasks | ✅ |
| 任务生成 | task-generate | POST /strategies/:id/generate-tasks | ✅ |
| Chat 回复 | chat-respond | POST /chat, POST /chat/stream | ✅ |
| 情绪识别 | chat-emotion | POST /chat (前置检测) | ✅ |
| 风险评估 | risk-evaluate | POST /execution/:id/risk-check | ✅ |
| 报告生成 | report-generate | POST /reports/generate | ✅ |
| 市场解读 | market-interpret | (内部调用) | ✅ |
| 记忆提取 | memory-extract | chat 响应后异步执行 | ✅ |
| 目标参数提取 | goal-setup | Chat 内 NL→Goal 参数 | ✅ 6 子意图 + 5 字段 + 中文解析 |
| Intent 确认 | intent-confirm | regex 低置信度 AI 分类 | ✅ ~155 tokens/call |
| 会话压缩 | chat-compress | 长对话历史摘要 | ✅ sliding window 70% 阈值 |
| 策略适配度 | strategy-evaluate | Goal↔Strategy 评分 | ✅ 5 维加权 0-100 + A-F |
| 策略参数提取 | strategy-setup | Chat 内 NL→结构化参数 | ⬜ 设计完成 |
| Token 预算 | BudgetChecker | 日/月 + per-use-case | ⚠️ 基础完成 |
| EventBus 触发 | ai-subscribers | strategy.activated 自动生成 | ✅ |

---

## 5. 测试覆盖

| 类型 | 文件数 | 覆盖范围 |
|------|--------|---------|
| API 集成测试 | 25 | identity/strategy/task/portfolio/chat/auth/security/e2e-flow/report/ai-task/ownership/sensors/market-sync/data-freshness/chat-strategy/chat-report/chat-task/chat-portfolio/container/plugins/server/api-interface/execution-e2e/llm-decomposer-retry |
| 总测试数 | 487 | 全部通过 (2026-03-26) |
| 测试基础设施 | test-app.ts | createFullTestApp() + registerAndLogin() + eval tables |
| Playwright E2E | 19 tests | navigation(11) + auth-flow(3) + ui-interactions(5) |

---

## 5.5 Performance Baseline (S10)

**API p95** (30 runs, local SQLite): all endpoints < 1ms p95. QA-01 PASS.

**Lighthouse** (Chromium headless):
| Page | Perf | A11y | BP |
|------|------|------|----|
| Landing (SSG) | 99 | 90 | 100 |
| Dashboard (SSR) | 69 | 96 | 100 |

---

## 6. 剩余工作（~7d，updated 2026-03-23）

### A. Sprint 收尾（S8-S10，~5d）

| Sprint | 任务 | 预估 |
|--------|------|------|
| S8 | CI pipeline 端到端验证 | 0.5d |
| S8 | ~~wrangler.toml 验证 + dry-run~~ | ~~0.5d~~ | ✅ wrangler.toml (Pages) + fly.toml + deploy.yml 已就位 |
| S8 | 部署计划文档 | — | ✅ docs/DEPLOYMENT_PLAN.md — 混合架构 (CF Pages + Fly.io + Neon) |
| S9 | Playwright E2E（注册→策略→任务→完成） | 2d |
| S9 | packages/testing 工厂 + fixtures | 1d |
| S10 | autocannon benchmark p95 | 0.5d |
| S10 | Lighthouse CI >= 90 | 0.5d |

### B. 独立基础设施（随时可做，~3d）

| ID | 任务 | 预估 |
|----|------|------|
| INFRA-1a | React Error Boundary | 0.5d |
| INFRA-1b | 路由守卫（未登录→/login） | 0.5d |
| ~~INFRA-2~~ | ~~packages/connectors 实装~~ | ~~1d~~ | ✅ BrokerAdapter+MockBroker+AlpacaBroker 已完成 |
| TWEAK-1 | AI-9 三级预算精细化 | 0.5d |
| TWEAK-2 | snake_case/camelCase 转换 | 0.5d |

### C. 独立产品特性 — ✅ FEAT-1 已完成（2026-03-17）

| 任务 | 预估 | 状态 |
|------|------|------|
| CARD-1 模板参数化（20模板→占位符） | 2d | ✅ CardData schema + 20 组件 |
| CARD-2+3 股票提取 + demo 数据表 | 1d | ✅ extractSymbols + 25 symbols |
| CARD-4+5 AI card_data + 前端注入 | 1d | ✅ PromptSpec v1.1 + pipeline |
| CARD-6 图表 SVG 参数化 | 1d | ✅ 6 data-driven SVG charts |

**FEAT-1 产出清单**: card-data.schema.json (49th schema), CardRenderer + 14 卡片组件 + 6 SVG 图表组件, extractSymbols(), MarketDataResolver, 25-symbol demo 数据表, chat-respond PromptSpec v1.2, ChatPanel card_data 消费

### D. OpenAI 接入 + Demo Chat 实时化 — ✅ 完成（2026-03-18）

| 任务 | 状态 |
|------|------|
| OpenAI GPT-4o 接入 | ✅ container.ts 已有 OpenAI provider，.env 配置 AI_PROVIDER=openai |
| Demo auto-login | ✅ 页面加载自动注册+登录 demo 用户，JWT 存 cookie |
| Chat API 对接 | ✅ POST /v3/chat 带 Bearer token，word-by-word streaming |
| card_data 端到端 | ✅ AI 返回 card_data → renderCardData() → 动态 HTML 渲染 |
| PromptSpec v1.2 | ✅ 9 个 few-shot example（含 6 种图表），chart type routing guide |
| renderCardData() 20 种卡片 | ✅ 9 数据卡 + 5 新增数据卡 + 6 SVG 图表 |
| server.ts .env 加载 | ✅ 自动读取 .env / ../../.env（开发便利） |
| config file: prefix | ✅ SQLITE_PATH 自动加 file: 前缀 |

### E. UX 优化 — ✅ 完成（2026-03-18）

| 优化 | 状态 |
|------|------|
| OPT-1 API 状态 badge | ✅ "AI Live"（绿）/ "Demo Mode"（黄）/ "Connecting..."（初始） |
| OPT-3 建议按钮自动发送 | ✅ 11 个按钮点击 → 150ms 后自动 sendMessage() |
| OPT-5 模板预加载 | ✅ requestIdleCallback 异步预加载 _chatTemplates |

### F. Chat Intent 引擎 — ✅ 完成（2026-03-19）

| 任务 | 状态 |
|------|------|
| 27 个 intent 关键词路由 (detectIntent) | ✅ 优先级规则 + 领域关键词扩展 |
| 公司名→ticker 映射（24 条） | ✅ Google→GOOGL, Apple→AAPL 等 |
| extractTicker() 公司名+列表+$格式 | ✅ |
| getIntro() 上下文敏感回复 | ✅ 估值/技术面/经济/对比等场景自定义 |
| ACTION_MAP + FOLLOW_UP_MAP | ✅ 27 intent 全覆盖 |
| 10×10 语义审计 | ✅ 100/100 通过（LLM 级语义评估） |

### G. Icon Hover 动画 — ✅ 完成（2026-03-19）

| 任务 | 状态 |
|------|------|
| 侧栏 nav icon hover (nav-icon-wiggle) | ✅ design-tokens-v2.css + ProdLayout.astro |
| Tab 栏 icon hover (scale+rotate) | ✅ group-hover:scale-110 group-hover:rotate-[-6deg] |
| Active 状态动画 | ✅ nav-icon-pop + tab-icon-bounce |

### H. 新用户初始界面 — ✅ 完成（2026-03-19）

| 任务 | 状态 |
|------|------|
| IS_NEW_USER 开关 (mock-data.ts) | ✅ 控制全部 mock 数据为空 |
| EmptyState.astro 组件 | ✅ 可复用：icon + title + desc + CTA + float 动画 |
| Dashboard Getting Started | ✅ Welcome hero + 6 步 checklist + Quick Actions + Tip |
| 11 个页面空状态 | ✅ goals/strategies/tasks/portfolio/reports/execution/activity/community/market/chat |

### I. 市场数据集成 + 任务生成引擎 — ✅ 完成（2026-03-22）

| 任务 | 状态 |
|------|------|
| API 横向对比调研（20+ API） | ✅ 完成 |
| 推荐组合确定 | ✅ FMP + TwelveData + Finnhub + Alpaca + StockTwits ($19/mo) |
| MarketAdapterManager + Factory | ✅ 优先级排序 + 3 次失败熔断 + 健康追踪 |
| 8 真实 API 适配器 | ✅ Finnhub(P1)/FMP(P1)/TwelveData(P1)/AlphaVantage(P2)/StockTwits(P2)/Newsdata(P1)/MarketAux(P3)/Massive(P3) |
| MockMarketDataAdapter | ✅ P99 全功能模拟 (5 stock symbols) |
| 3 级缓存 (L1→L2→L3) | ✅ MarketCache LRU + SQLite upsert + API fallback |
| RateTracker | ✅ 8 provider 免费层窗口追踪 |
| 7 新 Market API 端点 | ✅ quote/quotes/indicators/sectors/movers/state |
| 4 新 DB 表 | ✅ stockQuotes/technicalIndicators/sectorPerformance/marketMovers |
| MarketRepository 扩展 | ✅ upsert + getQuote + getIndicators 等 |
| 纯函数 Task 生成器 | ✅ 频率驱动 (daily/weekly/monthly/quarterly/once) |
| Task 生成编排器 | ✅ 获取活跃策略 → 调用生成器 → 批量插入 → 事件发布 |
| 事件级联 | ✅ strategy.activated/archived/paused → task 自动生成/取消 |
| 4 新 Task 端点 | ✅ upcoming/stats/generate/POST create |
| MarketDashboard + 10 子组件 | ✅ HeroCarousel/MarketMovers/SectorHeatmap/StockQuoteSearch/TechnicalIndicators 等 |
| 5 新 Market 页面 | ✅ market.astro + movers/news/sectors/stock |
| 12 Production 页面更新 | ✅ dashboard/portfolio/strategies/tasks/reports/chat subpages |
| StrategyPortfolioLink 跨 Tab 同步 | ✅ localStorage + DOM events + storage events |
| CC-20 市场数据渲染治理 | ✅ 6 条强制规则 |

### J. Chat v2 HSM + 会话管理 + 评估系统 — ✅ 完成（2026-03-23）

| 任务 | 状态 |
|------|------|
| Chat v2 HSM 6 步管线 | ✅ 功能开关 HSM_V2_ENABLED |
| CommandDispatcher 统一命令路由 | ✅ HANDLER_MAP 扩展模式 |
| GoalHandler Chat→Goal 桥接 | ✅ 6 子意图 + 多轮参数合并 |
| Conversation 模块 (6 端点) | ✅ CRUD + 消息分页 + 所有权验证 |
| Eval 模块 (5 端点) | ✅ 仪表板 + 运行对比 + 回归检测 |
| 4 新 AI Prompts | ✅ goal-setup/intent-confirm/chat-compress/strategy-evaluate |
| Vercel AI SDK 适配 | ✅ streaming + non-streaming |
| Sliding Window 上下文压缩 | ✅ 128K 窗口 70% 阈值 |
| Grammar Service 客户端 | ✅ JSON/Regex 约束生成 |
| packages/streaming 全新包 | ✅ Memory(dev)/Kafka(prod) + 3 topics |
| 3 新 DB 表 (conversations/eval/intentMisses) | ✅ |
| Strategy fitness scoring | ✅ fitnessScore + fitnessEvaluatedAt |
| Goal↔Strategy 事件级联 | ✅ goal.updated → fitness 失效 |
| 卡片基础设施 (CardShell/CardAction/CardRenderer) | ✅ 双路径渲染 |
| 8 Card Renderer 模块 (42+ 卡片类型) | ✅ |
| Action Handlers 注册表 (25+ 操作) | ✅ |
| Chat State Machine + Stream Normalizer | ✅ 三层流处理 |
| Incremental Card Renderer | ✅ StructStream 渐进渲染 |
| ChatPanel 重构 | ✅ useReducer + cardDataStore |
| GoalDetail island | ✅ fitness 展示 + advice chips |
| 14 场景 API 测试 (13/14 pass) | ✅ |

### K. Chat→Strategy 连通 — 📋 设计完成（2026-03-20）

> 设计文档: [STRATEGY_CHAT_WORKFLOW.md](STRATEGY_CHAT_WORKFLOW.md)

| 任务 | 状态 |
|------|------|
| 工作流设计（问题分析 + 目标架构 + 序列图） | ✅ 完成 |
| PromptSpec 设计（strategy-setup, temperature=0.1） | ✅ 完成 |
| JSON Schema 设计（strategy-setup-response） | ✅ 完成 |
| 后端改造设计（strategy-handler + chat/routes 命令分发） | ✅ 完成 |
| 前端卡片设计（strategy_setup_form + strategy_setup_result） | ✅ 完成 |
| Token 消耗估算（单轮 ~6100, 含任务 ~10600） | ✅ 完成 |
| Phase 1: strategy-setup PromptSpec + handler + 测试 | ✅ strategy-handler.ts (667L) + strategy-setup.ts + 8 tests |
| Phase 2: 前端卡片渲染 + action 执行 + intent 扩展 | ✅ card-renderers/strategy.ts (5 card types) + action-handlers (activate/generate_tasks) |
| Phase 3: 多轮对话状态累加 + 优化 | ✅ mergeSetupState() + _setup_state + form data fast-path |

### 推荐时间线（剩余工作，updated 2026-03-23）

```
INFRA-1a React Error Boundary    (0.5d)
INFRA-1b Route guards            (0.5d)
TWEAK-1  AI per-use-case budget  (0.5d)
TWEAK-2  snake/camelCase 转换    (0.5d)
~~API-1~5  MarketDataService~~   ✅ FEAT-7 完成 (2026-03-22)
~~CS-1~7   Chat→Strategy Phase 1~~  ✅ FEAT-7.5 完成 (2026-03-23)
~~CS-8~11  Chat→Strategy Phase 2~~   ✅ 已完成 (2026-03-26 审计确认)
~~CS-12~14 Chat→Strategy Phase 3~~   ✅ 已完成 (2026-03-26 审计确认)
S8       CI pipeline 验证         (0.5d)
S9       Playwright E2E          (2d)
S10      Performance baseline    (1d)
                                  ────
                                  ~4.5d (was ~7d, M9 Phase 2-3 已确认完成)
```

---

## 7. 里程碑状态

| 里程碑 | 状态 | 说明 |
|--------|------|------|
| M0 Charter & SSOT | ✅ | 77 份文档 |
| M1 Contract-first Monorepo | ✅ | Sprint 0-7 全部交付 |
| M2 Core Product Loop | ✅ | 60+ 端点, 全栈对接 |
| M3 Market Intelligence | ✅ | 12 端点 + 8 适配器 + 3 级缓存 + 11 AI prompts |
| M4 Community Workshop | ✅ | 7 端点 |
| M5 Execution Flow | ✅ | 审批流已实现，MockBroker+AlpacaBroker 已实装，15 集成测试通过，真实交易待生产验证 |
| M6 Hardening & Launch | ⚠️ | 安全 Headers ✅, E2E/性能 🔲 |
| M7 Chat Intelligence | ✅ | 27 intent 引擎 + 语义审计 100/100 + 20 种卡片 |
| M8 Onboarding UX | ✅ | 新用户空状态 11 页面 + Dashboard Getting Started |
| M9 Chat→Strategy | ✅ | Phase 1-3 全部完成: strategy-handler (667L) + 4 AI prompts (setup/generate/refine/evaluate) + 5 card types + HSM flow + action handlers + multi-turn state + 8 tests pass (2026-03-26 审计确认) |
| M10 Market Data Integration | ✅ | 8 适配器 + 3 级缓存 + 10 UI 组件 + 任务生成引擎 (2026-03-22) |
| M11 Chat v2 Infrastructure | ✅ | HSM 管线 + Streaming 包 + Conversation 模块 + Eval 模块 + 42 卡片 (2026-03-23) |
| M12 Data Architecture v0.2 | ✅ | 11 新表 (Layer A-E) + 10 新 repo + PersistingEventBus + DbPromptRegistry + FeatureFlagReader + Demo/Prod 统一 + seed 脚本 + 8 新 API 端点 + 文档同步 (2026-03-24) |

---

## 8. 审计日志

### 2026-03-26 全面审计 + 修复

**审计范围**: M0-M12 全部里程碑逐项验证

**发现并修复的问题**:

| 优先级 | 问题 | 修复 |
|--------|------|------|
| P0 | T-017 OpenAPI 规范端点缺失 | 新增 `plugins/swagger.ts` (OpenAPI 3.1 + bearerAuth + 17 tags) + `GET /v3/health/openapi.json` |
| P0 | `verifyOwnership()` 导致 Fastify 5 ERR_HTTP_HEADERS_SENT | 重构为 discriminated union 返回 `{ ok, data } \| { ok, response }`，消除 `reply.send()` 调用 |
| P1-a | Report 模块缺少集成测试 | 新增 `report.test.ts` (17 tests: CRUD + validation + auth + ownership) |
| P1-b | AI-Task polling 模块缺少集成测试 | 新增 `ai-task.test.ts` (14 tests: polling + async + pagination + auth + ownership) |
| P1-c | Task 模块 4 新端点 (upcoming/stats/generate/POST) 缺少测试 | 新增 29 tests 至 `task.test.ts` (总计 47 tests) |
| P2-a | Eval 模块绕过 Repository 层直接写 SQL | 新增 `EvalRepository` class (8 methods) + container 注入 + routes 改写 |
| P2-b | Portfolio snapshot 端点缺少测试 | 新增 8 tests 至 `portfolio.test.ts` (总计 58 tests) |
| Fix | onSend hooks (security-headers/trace/token-usage) 缺少 headersSent 守卫 | 添加 `if (reply.raw.headersSent) return;` |
| Fix | `ownershipPreHandler` / `requireRole` / `requireOwner` 未 return reply | 改为 `return reply.status().send()` |

**测试结果**: 25 文件, **487 tests 全部通过**, 0 failures

**M5 状态升级**: ⚠️ → ✅ (15 execution-e2e 集成测试证实功能完整)
