# IntelliInvestment v3 — Single Source of Truth Matrix

> 本文档定义每一类事实的唯一 canonical owner。
> **原则：每一类事实只允许一个 canonical owner。所有其他消费方只能读取，不能写入。**

### 关联文档

| 文档 | 路径 |
|------|------|
| Project Charter | [PROJECT_CHARTER_v3.md](PROJECT_CHARTER_v3.md) |
| GLOSSARY | [GLOSSARY.md](GLOSSARY.md) |
| Module Spec Index | [modules/MODULE_SPEC_INDEX.md](modules/MODULE_SPEC_INDEX.md) |
| JSON Schema Registry | [JSON_SCHEMA_REGISTRY.md](JSON_SCHEMA_REGISTRY.md) |

---

## 1. Canonical Ownership Table

| #  | 事实域                       | Canonical Object(s)                    | Owner Module                 | 写权限边界                                   |
| -- | ---------------------------- | -------------------------------------- | ---------------------------- | -------------------------------------------- |
| 1  | 用户身份与凭证               | User, UserProfile                      | Identity & Access            | 仅 Identity Module 可创建/修改用户凭证       |
| 2  | 用户目标与偏好               | UserGoal                               | User Planning (Strategy)     | 用户通过 API 创建/修改，Strategy Module 管理 |
| 3  | 投资策略                     | Strategy, StrategyVersion              | Strategy Module              | 仅 Strategy Module 可创建/版本化策略         |
| 4  | 战术计划                     | Tactic                                 | Tactic & Task Module         | AI 生成 + 用户修改，仅通过 Task Module API   |
| 5  | 任务与每日任务               | Task, DailyTask, TaskExecutionLog      | Tactic & Task Module         | AI 生成 + 用户操作，仅通过 Task Module API   |
| 6  | 持仓与账户                   | Portfolio, Position                     | Portfolio & Execution Module | Broker sync + 手动输入，仅通过 Portfolio API  |
| 7  | 交易意图与执行               | ExecutionIntent, OrderRequest, OrderResult | Portfolio & Execution Module | 系统提议 → 用户审批 → Broker 执行            |
| 8  | 市场数据快照                 | MarketSnapshot                         | Market Intelligence Module   | 定时从外部 API 拉取，仅 Market Module 写入   |
| 9  | 新闻数据                     | NewsItem                               | Market Intelligence Module   | 定时从外部 API 拉取，仅 Market Module 写入   |
| 10 | 情绪数据                     | SentimentSnapshot                      | Market Intelligence Module   | AI 分析生成，仅 Market Module 写入           |
| 10a | 个股报价缓存               | StockQuote                             | Market Intelligence Module   | 外部 API 拉取 → upsert by symbol，仅 Market Module 写入 |
| 10b | 技术指标缓存               | TechnicalIndicator                     | Market Intelligence Module   | 外部 API 拉取 → upsert by symbol，仅 Market Module 写入 |
| 10c | 板块表现快照               | SectorPerformance                      | Market Intelligence Module   | 外部 API 拉取 → 每日 append，仅 Market Module 写入 |
| 10d | 涨跌榜快照                 | MarketMover                            | Market Intelligence Module   | 外部 API 拉取 → 每日 append，仅 Market Module 写入 |
| 11 | 报告                         | Report, ReportVersion                  | Reporting Module             | AI 生成，仅 Reporting Module 写入            |
| 12 | Prompt 定义                  | PromptSpec                             | AI Orchestration Module      | 仅 AI Lead 可修改 prompt registry            |
| 13 | AI 运行记录                  | AIRun                                  | AI Orchestration Module      | 每次 AI 调用自动记录                         |
| 14 | 外部服务连接                 | ConnectorAccount                       | Connector Hub Module         | 用户授权时创建                               |
| 15 | 外部动作记录                 | ConnectorAction                        | Connector Hub Module         | 执行外部动作时自动记录                       |
| 16 | 审计事件                     | AuditEvent                             | Audit & Ops Module           | 所有模块写入，仅 Audit Module 存储           |
| 17 | 用户行为事件                 | UserBehaviorEvent                      | Community Module             | 前端上报 + 事件监听自动采集，仅 Community Module 写入（CC-16 §2） |
| 18 | 策略特征向量                 | StrategyFeatureVector                  | Community Module             | LeaderboardScheduler 每日计算，仅 Community Module 写入（CC-16 §3） |
| 19 | 用户偏好向量                 | UserPreferenceVector                   | Cross-cutting (Identity + Community) | 显式偏好来自 Identity Module，隐式偏好由 Community UserPreferenceWorker 聚合（CC-16 §4） |
| 20 | 用户记忆事件                 | MemoryEvent                            | Cross-cutting (CC-17)                | Chat/Portfolio/Task 等场景异步写入，仅 MemoryService 存储，90 天 TTL（CC-17 §2） |
| 21 | 用户记忆画像                 | UserMemoryProfile                      | Cross-cutting (CC-17)                | MemoryProfileWorker 每日聚合 MemoryEvent 计算，仅 MemoryService 写入（CC-17 §3） |
| 22 | 会话与消息                 | Conversation, ConversationMessage       | Chat Module (Conversation)   | Chat 创建 → 消息追加 → 归档/删除，仅 Conversation API 写入 |
| 23 | 评估运行与结果             | EvalRun, EvalResult                    | Eval Module                  | Python runner 写入，API 只读查询 |
| 24 | Intent 检测失败记录        | IntentMiss                             | Chat Module (HSM v2)         | 语义评估失败时自动写入，用于模式补充 |
| 25 | 策略适配度评分             | StrategyVersion.fitnessScore           | Strategy Module              | AI strategy-evaluate 写入，Goal 变更时失效 |

### 补充条目（v0.2 审计发现 — 已存在 Schema 但未列入 SSOT）

| #   | 事实域                       | Canonical Object(s)                    | Owner Module                 | 写权限边界                                   |
| --- | ---------------------------- | -------------------------------------- | ---------------------------- | -------------------------------------------- |
| S1  | 任务生成运行记录             | TaskGenerationRun                      | Tactic & Task Module         | Task Generation V2 管线自动写入              |
| S2  | 候选任务暂存                 | CandidateTask                          | Tactic & Task Module         | AI 生成候选 → 筛选后转为 DailyTask           |
| S3  | 任务证据引用                 | TaskEvidenceRef                        | Tactic & Task Module         | 任务生成时附加证据链接                       |
| S4  | 约束违规记录                 | ConstraintViolation                    | Tactic & Task Module         | 任务生成管线检测到违规时写入                 |
| S5  | 已发布策略                   | PublishedStrategy                      | Community Module             | 用户发布策略时创建，下架时更新               |
| S6  | 策略评价                     | StrategyReview                         | Community Module             | 用户对已发布策略的评分评价                   |
| S7  | 策略克隆记录                 | StrategyClone                          | Community Module             | 用户克隆已发布策略时自动记录                 |
| S8  | 用户设置                     | UserSettings                           | Identity & Access            | 用户通过 Settings API 修改主题/语言/偏好     |
| S9  | 通知                         | Notification                           | Notification Module          | 系统生成，用户标记已读                       |

### Data Architecture v0.2 — Layer A (Authoritative Data 扩展)

| #   | 事实域                       | Canonical Object(s)        | Owner Module               | 写权限边界                                   | 治理标签 |
| --- | ---------------------------- | -------------------------- | -------------------------- | -------------------------------------------- | -------- |
| 26  | 历史 OHLCV 价格              | OhlcvBar                   | Market Intelligence Module | 外部 API 拉取 → upsert by symbol+date+timeframe | ownership: external-vendor, mutability: mutable-with-history, reconstructability: can-be-rebuilt, retention: permanent, sensitivity: public, serving: online+analytics |
| 27  | 财务报表                     | FinancialStatement         | Market Intelligence Module | FMP API 拉取 → upsert by symbol+type+period+date | ownership: external-vendor, mutability: immutable-append-only, reconstructability: can-be-rebuilt, retention: permanent, sensitivity: public, serving: online+RAG |
| 28  | 公司概况                     | CompanyProfile             | Market Intelligence Module | FMP API 拉取 → upsert by symbol               | ownership: external-vendor, mutability: mutable-with-history, reconstructability: can-be-rebuilt, retention: permanent, sensitivity: public, serving: online+cache |
| 29  | 分析师评级                   | AnalystRating              | Market Intelligence Module | Finnhub API 拉取 → append                     | ownership: external-vendor, mutability: immutable-append-only, reconstructability: can-be-rebuilt, retention: 1-year, sensitivity: public, serving: online |
| 30  | 盈利日历                     | EarningsCalendarEntry      | Market Intelligence Module | FMP/Finnhub API 拉取 → append                  | ownership: external-vendor, mutability: mutable-with-history, reconstructability: can-be-rebuilt, retention: 1-year, sensitivity: public, serving: online |
| 31  | 宏观经济指标                 | EconomicIndicator          | Market Intelligence Module | FRED/FMP API 拉取 → append                     | ownership: external-vendor, mutability: immutable-append-only, reconstructability: can-be-rebuilt, retention: permanent, sensitivity: public, serving: analytics |

### Data Architecture v0.2 — Layer B (Event Log)

| #   | 事实域                       | Canonical Object(s)        | Owner Module               | 写权限边界                                   | 治理标签 |
| --- | ---------------------------- | -------------------------- | -------------------------- | -------------------------------------------- | -------- |
| 32  | 领域事件持久化               | DomainEvent                | Audit & Ops Module         | PersistingEventBus 自动写入，append-only      | ownership: system-generated, mutability: immutable-append-only, reconstructability: cannot-be-reconstructed, retention: permanent, sensitivity: internal, serving: compliance+analytics |

### Data Architecture v0.2 — Layer C (Derived / Materialized)

| #   | 事实域                       | Canonical Object(s)        | Owner Module               | 写权限边界                                   | 治理标签 |
| --- | ---------------------------- | -------------------------- | -------------------------- | -------------------------------------------- | -------- |
| 33  | 投资组合快照                 | PortfolioSnapshot          | Portfolio & Execution Module | 每日定时任务计算写入                         | ownership: system-generated, mutability: immutable-append-only, reconstructability: can-be-rebuilt, retention: permanent, sensitivity: financial-sensitive, serving: analytics |
| 34  | 向量嵌入                     | Embedding                  | AI Orchestration Module    | AI 生成 → 按 entity 更新                     | ownership: system-generated, mutability: mutable-with-history, reconstructability: can-be-rebuilt, retention: 90-days, sensitivity: internal, serving: RAG |

### Data Architecture v0.2 — Layer E (Operational / Config)

| #   | 事实域                       | Canonical Object(s)        | Owner Module               | 写权限边界                                   | 治理标签 |
| --- | ---------------------------- | -------------------------- | -------------------------- | -------------------------------------------- | -------- |
| 35  | Prompt 版本历史              | PromptVersion              | AI Orchestration Module    | Admin 创建新版本 → 激活/停用                  | ownership: admin-managed, mutability: immutable-append-only, reconstructability: cannot-be-reconstructed, retention: permanent, sensitivity: internal, serving: online |
| 36  | 特性开关                     | FeatureFlag                | Audit & Ops Module         | Admin 切换 enabled 状态                       | ownership: admin-managed, mutability: mutable-with-history, reconstructability: safe-to-drop, retention: permanent, sensitivity: internal, serving: online |

---

## 2. Read Models / Projections（不是事实源）

| Read Model          | 投影来源                                         | 消费方         | 说明                                     |
| ------------------- | ------------------------------------------------ | -------------- | ---------------------------------------- |
| Dashboard Overview  | Portfolio + Task + Strategy + MarketSnapshot      | Web App        | 聚合展示，不拥有任何数据                 |
| Chat Session        | 各 Module API 调用结果的记录                     | Web App        | 是交互记录，不是业务真源                 |
| Leaderboard         | Community Module + Strategy + Report             | Web App        | 是排名投影，不是策略真源                 |
| Report UI           | Report + ReportVersion                           | Web App        | 渲染层，不拥有报告数据                   |
| Task Calendar View  | DailyTask                                        | Web App        | 日历视图投影                             |
| Portfolio Summary   | Position + MarketSnapshot                        | Web App / API  | 实时聚合，不单独存储                     |
| Chat Intent Route   | PromptSpec (chat.respond) + ChatContext           | Chat BFF       | 意图分类→域路由→子意图的逻辑投影，非持久化数据（见 CC-11） |
| Personalized Ranking | UserPreferenceVector + StrategyFeatureVector      | Community BFF  | RankingService 实时计算的排序投影，非持久化（见 CC-16 §6-8） |
| Memory Summary       | UserMemoryProfile + MemoryEvent                   | Chat BFF       | MemoryService.retrieve() 生成的自然语言摘要，注入 ChatContext.user_memory_summary（见 CC-17 §4-6） |
| Chat State Mirror  | ConversationMessage.sessionState + setupState   | Web App (ChatStateMachine) | 服务端状态的客户端镜像，非持久化 |
| Eval Dashboard     | EvalRun + EvalResult aggregation                 | Web App / API              | 聚合投影，不拥有数据 |
| Portfolio History Chart | PortfolioSnapshot time series               | Web App                    | 从 portfolio_snapshots 聚合的图表数据投影 |
| Company Overview   | CompanyProfile + StockQuote + AnalystRating      | Web App / Chat             | 多源聚合，不拥有数据 |
| Earnings Calendar View | EarningsCalendarEntry                        | Web App                    | 日历视图投影 |

---

## 3. 缓存与快照（非权威数据）

| 缓存/快照               | 上游事实源               | 刷新策略           | 说明                           |
| ------------------------ | ------------------------ | ------------------ | ------------------------------ |
| 前端 Zustand store       | API 响应                 | 请求时刷新         | 纯 UI cache，不是事实源        |
| L1 内存 LRU (MarketCache) | L2/L3 数据源           | TTL 过期刷新 (60s~24h) | 不可作为交易决策的唯一依据 |
| L2 SQLite 缓存 (StockQuote/Indicator/Sector/Mover) | L3 外部 API | upsert 覆盖 | 持久化缓存，跨重启存活 |
| Broker 账户缓存          | ConnectorAccount         | 用户操作时刷新     | 连接状态可能过期               |
| AI 响应缓存              | AIRun                    | 不缓存 / TTL 短    | 每次请求应重新生成             |

---

## 4. 跨模块数据流向规则

### 4.1 允许的流向

```
Strategy Module ──read──> Market Intelligence Module    (读取市场状态)
Task Module ──read──> Strategy Module                   (读取当前策略)
Task Module ──read──> Market Intelligence Module         (读取市场状态用于任务生成)
Chat BFF ──read──> Market Intelligence Module            (ChatContext.market_summary)
Task Module ──read──> Portfolio Module                   (读取当前持仓)
Reporting Module ──read──> Portfolio Module              (读取持仓数据)
Reporting Module ──read──> Task Module                   (读取任务完成情况)
Reporting Module ──read──> Market Intelligence Module    (读取市场快照)
Reporting Module ──read──> AI Orchestration Module       (触发 AI 生成)
Portfolio Module ──read──> Connector Hub Module          (读取 Broker 数据)
AI Orchestration Module ──read──> Prompt Registry        (读取 prompt 定义)
Community Module ──read──> Identity Module                 (读取 UserProfile 用于 UserPreferenceVector 显式偏好)
Community Module ──read──> Reporting Module                (读取 report_performance 用于 StrategyFeatureVector)
MemoryService ──read──> Identity Module                    (读取 UserProfile 用于 MemoryProfileWorker 对比分析)
MemoryService ──read──> CC-15 EmotionSignal                (读取 ChatResponse.metadata.emotion_signal 用于 emotion_detected 事件)
Chat BFF ──read──> MemoryService                           (ChatContext.user_memory_summary)
Audit Module ──write <── ALL Modules                     (接收审计事件)
```

### 4.2 禁止的流向

```
❌ Dashboard ──write──> Portfolio Module        (Dashboard 是 read model)
❌ Chat Session ──write──> Strategy Module       (Chat 必须通过 Strategy API)
❌ Reporting Module ──write──> Task Module       (Report 不能修改任务)
❌ Web App ──write──> Database directly           (必须通过 API 层)
❌ AI Orchestrator ──write──> Strategy Module     (AI 只建议，不直接写入)
❌ ANY Module ──write──> Audit Module (delete)    (审计记录不可删除)
```

---

## 5. 冲突解决规则

| 场景                             | 解决策略                                           |
| -------------------------------- | -------------------------------------------------- |
| Broker 数据与手动输入冲突        | Broker 数据为权威，手动输入标记为 `user_override`  |
| AI 建议与用户修改冲突            | 用户修改为权威，AI 建议仅供参考                    |
| 多个 AI 运行结果不一致           | 最新一次 AIRun 为当前有效结果                      |
| 市场数据刷新中断                 | 保留最近有效 snapshot，标记 `stale`                 |
| 策略版本回滚                     | 创建新 StrategyVersion（指向旧内容），不删除旧版本 |

---

## 6. Owner Module 职责声明（MOD-203）

SSOT 表（§1）中每个 Owner Module 必须满足以下职责：

| 职责 | 说明 |
|------|------|
| **Write Authority** | 仅 Owner Module 的代码可执行 INSERT/UPDATE/DELETE |
| **Schema Authority** | Owner Module 定义并维护 canonical object 的 JSON Schema |
| **Validation Authority** | Owner Module 负责写入前的业务规则校验 |
| **Event Authority** | Owner Module 负责在状态变更后发出 domain event |
| **Read Contract** | Owner Module 通过 public query 接口暴露数据，消费方不直接查表 |

> **Cross-cutting Owner**：§1 中 #19/#20/#21 的 Owner 为 "Cross-cutting"，表示该数据由多个模块协作产生。此时 **写入入口仍是唯一的**（如 MemoryService 是唯一写入 MemoryEvent 的组件），但数据来源跨模块。

## 7. 数据一致性 SLO（MOD-212）

| 一致性类型 | SLO | 适用场景 | 说明 |
|-----------|-----|---------|------|
| **强一致** | 实时 | 同一事务内（如 OrderRequest + Position 更新） | 数据库事务保证 |
| **因果一致** | < 1s | 事件驱动的跨模块同步（如 strategy.version.created → PublishedStrategy.is_outdated） | EventBus in-process 传播 |
| **最终一致** | < 5min | 缓存失效后的数据刷新（如 Leaderboard 预计算结果） | 定时 Scheduler |
| **尽力** | < 15min | AuditEvent 写入（fire-and-forget + fallback 回补） | 回补机制保证 |

> v3 初期全部模块在同一进程中，因果一致性可通过进程内 EventEmitter 实现 < 1ms。当模块拆分为独立服务时，需升级为持久化事件队列（见 OQ-14-01）。

---

## 8. 验证检查清单

在添加新功能或修改数据流时，必须回答以下问题：

- [ ] 这个数据的 canonical owner 是谁？
- [ ] 我是在写入 canonical object 还是 read model？
- [ ] 如果是写入 canonical object，我是否在正确的 owner module 内？
- [ ] 如果是读取，我是否通过 owner module 的 public contract 读取？
- [ ] 是否需要写入 AuditEvent？
- [ ] 前端是否只在做 UI state 管理，而不是拼装 canonical data？
