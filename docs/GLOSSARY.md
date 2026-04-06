# IntelliInvestment v3 — Glossary

> 本文档定义项目中所有领域术语的唯一含义。所有文档、代码、API 命名必须与此 glossary 一致。

## 关联文档

| 文档 | 路径 | 关系 |
|------|------|------|
| Project Charter | [PROJECT_CHARTER_v3.md](project/PROJECT_CHARTER_v3.md) | 术语在 Charter §6 领域模型中引用 |
| SSOT Matrix | [SSOT_MATRIX.md](project/SSOT_MATRIX.md) | 定义各术语的 Canonical Owner |
| Module Spec Index | [modules/MODULE_SPEC_INDEX.md](modules/MODULE_SPEC_INDEX.md) | 各 Module 拥有的 Canonical Object 详情 |
| C&C Spec Index | [cc/CC_SPEC_INDEX.md](cc/CC_SPEC_INDEX.md) | 跨模块通信中术语的使用 |
| JSON Schema Registry | [JSON_SCHEMA_REGISTRY.md](project/JSON_SCHEMA_REGISTRY.md) | 术语对应的 JSON Schema 定义 |
| Alignment Analysis | [MODULE_CC_ALIGNMENT_ANALYSIS.md](quality/MODULE_CC_ALIGNMENT_ANALYSIS.md) | 术语一致性检查记录 |

## 领域术语

| 术语                   | 定义                                                                                   | Canonical Owner          |
| ---------------------- | -------------------------------------------------------------------------------------- | ------------------------ |
| **User**               | 平台注册用户，拥有唯一身份标识                                                         | Identity Module          |
| **UserProfile**        | 用户的偏好、风险承受能力、投资经验等静态属性集合                                       | Identity Module          |
| **UserGoal**           | 用户声明的财务目标（如"5 年内积累 $100k 退休金"）                                      | User Planning Module     |
| **Strategy**           | 为达成某个 UserGoal 而制定的投资方法论框架（如"价值投资 + 定期定额"）                    | Strategy Module          |
| **StrategyVersion**    | Strategy 的版本化快照；每次修改生成新版本，旧版本保留不可变                             | Strategy Module          |
| **Tactic**             | Strategy 的可操作子计划（如"每月买入 $500 的 VOO"）                                     | Tactic Module            |
| **Task**               | Tactic 的具体执行项（如"在 3 月 15 日前完成 VOO 买入"）                                 | Task Module              |
| **DailyTask**          | Task 实例化到某一天的可执行项，包含当日应做的具体动作                                   | Task Module              |
| **TaskExecutionLog**   | 记录某个 DailyTask 的执行结果（完成/跳过/失败/部分完成）                               | Task Module              |
| **TaskDeviation**      | 任务执行偏差记录，从 DailyTask + TaskExecutionLog 投影，供 Reporting 消费（见 CC-07 §3.2） | Task Module              |
| **Portfolio**          | 用户在某个 Broker 账户下的持仓集合                                                     | Portfolio Module         |
| **Position**           | Portfolio 中的单个持仓（标的、数量、成本基准、当前市值）                                | Portfolio Module         |
| **ExecutionIntent**    | 系统或 AI 提出的交易意图，尚未经用户审批                                               | Portfolio Module         |
| **OrderRequest**       | 经用户审批后提交给 Broker 的订单请求                                                   | Portfolio Module         |
| **OrderResult**        | Broker 返回的订单执行结果                                                              | Portfolio Module         |
| **MarketSnapshot**     | 某一时刻的市场状态快照（指数、价格、成交量等）                                         | Market Intelligence      |
| **NewsItem**           | 从外部源拉取的单条财经新闻                                                             | Market Intelligence      |
| **SentimentSnapshot**  | 某一时刻的市场情绪量化快照                                                             | Market Intelligence      |
| **Report**             | 系统生成的结构化报告（日报/周报/月报/策略调优）                                        | Reporting Module         |
| **ReportVersion**      | Report 的版本化快照                                                                    | Reporting Module         |
| **PromptSpec**         | Prompt Registry 中的一条 prompt 定义，含版本、schema、约束                              | AI Orchestration         |
| **AIRun**              | 一次 AI 调用的完整记录（输入、输出、模型、延迟、token 用量）                           | AI Orchestration         |
| **AuditEvent**         | 不可篡改的系统级审计事件                                                               | Audit Module             |
| **PublishedStrategy**  | 发布到社区工坊的策略快照，基于 StrategyVersion 创建                                    | Community Module         |
| **StrategyReview**     | 用户对社区策略的评分与文字评价                                                         | Community Module         |
| **CloneRecord**        | 用户克隆他人社区策略的记录（含 source → target 关系）                                  | Community Module         |
| **ConnectorAccount**   | 用户连接的外部服务账户（Broker、Gmail 等）                                             | Connector Hub            |
| **ConnectorAction**    | 通过 Connector 执行的一次外部动作（发邮件、下单等）                                    | Connector Hub            |

## 系统术语

| 术语                     | 定义                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------ |
| **Canonical Object**     | 某个领域概念的唯一权威实体表示，只有其 owner module 有写权限                         |
| **Canonical Owner**      | 对某个 canonical object 拥有写权限的唯一模块                                         |
| **Read Model**           | 从一个或多个 canonical object 派生的只读投影，不是事实源                              |
| **Projection**           | 同 Read Model                                                                       |
| **SSOT**                 | Single Source of Truth — 单一事实源                                                  |
| **Contract**             | 跨边界通信的 typed JSON schema 定义                                                  |
| **Envelope**             | API 或 AI 请求/响应的外层包装结构                                                    |
| **Prompt Registry**      | 集中管理所有 AI prompt 版本、schema、约束的注册中心                                  |
| **AI Orchestrator**      | 统一调度 AI 调用的中间层，隔离业务模块与 LLM provider                                |
| **Provider Adapter**     | 将特定 LLM 供应商 API 适配为统一 AI Orchestrator 接口的适配器                        |
| **Connector Hub**        | 统一管理所有外部服务连接的模块                                                       |
| **ChatContext**          | Chat BFF 在每次请求时组装的上下文结构，含 active_strategy_summary、portfolio_summary、today_tasks_summary、pending_approvals_count、market_summary（见 CC-05 §8.1） |
| **ChatAction**           | AI 返回的可操作项，含 action_type（task_modify / trade_propose / strategy_revise / navigate）和 typed payload；BFF 增强后添加 action_id（见 CC-05 §8.2、M-01 §25.5） |
| **ChatSession**          | 用户聊天会话记录（非 canonical business object），单用户一个 session，30 天 TTL，200 条消息上限（见 M-01 §25.2） |
| **BusinessDomain**       | Chat 意图路由的逻辑分组单元。5 个域：D1=策略/战术/任务、D2=报告、D3=社区、D4=行情/新闻/数据、D5=应用帮助。域不替代底层 Module，仅为 Chat 视角的路由层（见 CC-11） |
| **IntentClassification** | Chat 消息的意图分类过程。用户消息经 PromptSpec 系统提示词指令分类到 BusinessDomain，再匹配该域下的子意图（如 strategy_create, backtest_request），用于路由 AI 响应策略（见 CC-11 §3） |
| **RiskEvaluation**       | 跨切面风险评估标注。所有 D1（策略/战术/任务）AI 输出附带的 advisory 风险信息，含 risk_level / risk_types[] / rationale / recommended_action。区别于 CC-08 的强制合规策审（见 CC-12） |
| **EmotionSignal**        | Chat 用户情绪识别结果。含 primary_emotion（6 类）/ intensity / confidence / triggers / recommended_tone。由 PromptSpec 驱动 LLM 同步识别，影响响应语气、风险评估权重和 ChatAction 可见性（见 CC-15） |
| **EmotionType**          | 用户情绪分类枚举：neutral / anxious / euphoric / frustrated / impulsive / confused。对应投资场景中的理性、焦虑、狂热、挫败、冲动、困惑六种状态（见 CC-15 §2） |
| **ToneType**             | AI 响应语气类型枚举：standard / calming / grounding / encouraging / pedagogical。由 EmotionSignal.recommended_tone 驱动（见 CC-15 §4.1） |
| **AdaptiveResponse**     | 情绪自适应响应机制。根据 EmotionSignal 调整 4 个维度：(1)响应语气 (2)风险评估权重 (3)ChatAction 过滤 (4)推荐行为建议（见 CC-15 §4） |
| **UserBehaviorEvent**    | 用户行为事件。记录用户在社区中的浏览、克隆、评分、分享、搜索点击等行为，用于个性化排序特征提取。v3 开始采集，30 天 TTL（见 CC-16 §2） |
| **StrategyFeatureVector** | 策略侧特征向量。包含静态特征（tags/risk_level/asset_class）和动态特征（rating/clones/trends/freshness/author_reputation），供 RankingService 排序使用（见 CC-16 §3） |
| **UserPreferenceVector** | 用户侧偏好向量。包含显式偏好（risk_tolerance/experience_level/preferred_tags，来自 UserProfile）和隐式偏好（标签分布/停留时长/活跃度，来自行为聚合），供个性化排序使用（见 CC-16 §4） |
| **PersonalizedRanking**  | 个性化排序机制。根据 UserPreferenceVector 和 StrategyFeatureVector 为每个用户生成不同的策略排序结果。v3 使用 fallback 规则排序，M4+ 接入 ML 模型（见 CC-16 §5-6） |
| **RankingService**       | 排序服务接口。接收 PersonalizedRankingRequest + UserPreferenceVector + StrategyFeatureVector[]，返回 PersonalizedRankingResponse。v3 实现 fallback（base_score×0.7 + personalization_boost×0.3），M4+ 接入 LTR 模型（见 CC-16 §6） |
| **MemoryEvent**          | 用户记忆事件。记录用户在聊天和使用过程中产生的情绪信号和行为模式（7 种事件类型：emotion_detected / decision_pattern / risk_behavior_deviation / topic_interest / strategy_attitude / task_completion_pattern / knowledge_gap），90 天 TTL（见 CC-17 §2） |
| **UserMemoryProfile**    | 用户记忆画像。从 MemoryEvent 聚合计算的结构化用户画像，包含情绪画像（dominant_emotions / emotion_triggers / volatility_score）和行为画像（actual_risk_tolerance / decision_speed / strategy_adoption_rate / top_interests / knowledge_gaps），由 MemoryProfileWorker 每日计算（见 CC-17 §3） |
| **MemoryService**        | 记忆服务接口。提供 record()（异步记录 MemoryEvent）、retrieve()（检索用户记忆注入 ChatContext）、clearMemory()（用户清除记忆）三个方法。v3 使用 profile 模式（模板摘要），M3+ 升级为 semantic 模式（pgvector 语义检索）（见 CC-17 §5） |
| **MemoryRetrievalRequest** | 记忆检索请求。包含 user_id / query_context / retrieval_mode（profile / semantic / hybrid）/ max_tokens（默认 150），用于从 MemoryService 检索用户记忆摘要注入 ChatContext（见 CC-17 §4） |
| **SemanticRetrieval**    | 语义检索。M3+ 使用嵌入向量（pgvector）对 MemoryEvent 进行语义相似度搜索，返回与当前对话上下文最相关的历史记忆事件。v3 不实现，使用 profile 模式替代（见 CC-17 §5） |
| **PortfolioPnL**         | 投资组合盈亏读模型，含 total_return / realized_pnl / unrealized_pnl，由 M-05 计算供 Reporting 消费（见 M-05 §6.2、CC-07 §3.1） |
| **StrategySetupResult**  | Chat→Strategy 参数提取结果。由 `strategy-setup` PromptSpec 返回，含 ready / parameters / missing / clarification_question / confidence。ready=true 时触发自动 Goal 创建 + 策略生成（见 STRATEGY_CHAT_WORKFLOW §4） |
| **CommandIntent**        | Chat 命令意图。intent.category="command" 时表示用户要求执行操作而非查询。含 target_module（如 "strategy"）和 target_command（如 "generate"），由 chat-respond Prompt 检测（见 CC-20 §2） |
| **StrategySetupFormData** | `strategy_setup_form` 卡片数据结构。含 fields（7 个表单字段定义）、collected（已收集参数）、missing（缺失参数列表）。用于多轮参数收集状态展示（见 CC-20 §5.1） |
| **StrategySetupResultData** | `strategy_setup_result` 卡片数据结构。含 strategy_id、goal_id、methodology、asset_allocation、risk_parameters、rationale、profile。策略生成成功后展示完整概览 + action buttons（见 CC-20 §5.2） |
| **APIEndpointRegistry**  | API 端点注册表。面向客户端的全部 HTTP 端点的统一目录，定义路径、方法、请求/响应 Schema、鉴权要求和 Rate Limit 层级，是 OpenAPI spec 生成的架构真相源（见 CC-18） |
| **WebhookContract**      | Webhook 合约。定义外部系统异步回调端点的 payload 信封、签名验证（HMAC-SHA256）、时间戳校验和幂等处理规则（见 CC-18 §5） |
| **APIVersionStrategy**   | API 版本策略。采用 URL Path 版本（/api/v3/），定义 breaking/non-breaking change 规则、双版本并行期和 Sunset header 退役流程（见 CC-18 §2） |
| **Trace ID**             | 唯一标识一次请求或操作链路的 UUID，用于跨模块追踪                                    |
| **告警规则 (Alerting Rule)** | 定义监控指标阈值与触发条件的规则，匹配后按升级路径发送通知（见 QAR §QA-08-A）       |
| **升级路径 (Escalation Path)** | 告警从自动处理到人工介入的 4 级响应链路：auto-resolve → developer → team-lead → emergency（见 QAR §QA-08-A） |
| **日志聚合 (Log Aggregation)** | 将分布式服务的结构化日志统一收集、存储、查询的基础设施能力（见 TECH_SPEC §10）      |
| **水平扩展 (Horizontal Scaling)** | 通过增加服务实例数量而非单机资源来提升系统容量的扩展策略（见 TECH_SPEC §11）     |
| **成本预测 (Cost Forecasting)** | 基于用户增长模型估算外部 API 调用量与费用的分析方法（见 ADR-008 §9、M-09 §14）   |
| **敏感性分析 (Sensitivity Analysis)** | 评估关键变量（用户数、调用频率、token 用量）变化对总成本影响程度的量化分析（见 ADR-008 §9.2） |
| **DR 演练 (DR Drill)**   | 按预定频率执行的灾难恢复验证操作，验证备份恢复、故障切换等流程的有效性（见 ADR-004 §15） |
| **PredictedConflict**    | 策略激活前冲突预检的预测结果，含 type（direction/overlap/budget）、severity（block/warn）和冲突双方策略信息（见 CC-06 §2.5） |
| **ActionableRecommendation** | 报告建议的可操作扩展结构，附加 action_type（strategy_revise/rebalance/pause_strategy/navigate）+ typed payload，使文本建议可直接触发前端操作（见 CC-07 §11.1，Canonical Owner: Reporting Module） |
| **auto_activate**        | `activateStrategy` 命令的可选布尔参数，仅由 BFF 在 Onboarding 首策略场景注入，跳过用户手动激活步骤（见 CC-06 §2.6） |
| **Context Banner**       | Chat→页面导航时显示的瞬态上下文横幅 UI 组件，展示聊天建议摘要，提供"忽略"按钮，session 级生命周期（见 M-01 §27.2） |

## 架构术语

| 术语                     | 定义                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------ |
| **Module**               | 具有明确职责边界的代码与数据组织单元                                                 |
| **Package**              | pnpm workspace 中的一个独立包（如 `packages/domain`）                                |
| **App**                  | pnpm workspace 中的一个可部署应用（如 `apps/web`）                                   |
| **Island**               | Astro 架构中的 React 交互区域（partial hydration）                                   |
| **BFF**                  | Backend for Frontend — 为前端定制的 API 聚合层                                       |
| **Edge Layer**           | 运行在 CDN 边缘节点的逻辑（Cloudflare Workers / Pages Functions）                    |
| **Container Origin**     | 运行在 Cloudflare Containers 上的 Fastify 后端服务                                   |
| **CardPlan**             | CTIE v2 输出的卡片调度计划，分为 SingleCardPlan（单卡）和 CompositeCardPlan��复合卡），定义 Resolver 类型、参数和布局（见 FEAT-15） |
| **CardOrchestrator**     | 卡片管线核心调度引擎，接收 CardPlan 并按 merge_strategy 调度 Resolver 执行，输出 AsyncIterable<CardEvent>（见 FEAT-15） |
| **CardEvent**            | 卡片管线输出的事件流类型，包含 shell / composite_shell / slot_loading / slot_partial / slot_ready / card_ready / card_error 等事件（见 FEAT-15） |
| **CardResolver**         | 卡片数据解析器接口（ICardResolver），5 种基础类型：UD（用户数据）/ LF（实时表单）/ MK（市场数据）/ CH（图表）/ AN（分析指标）（见 FEAT-15） |
| **FormCage**             | 表单隔离容器，管理表单从创建到提交的完整生命周期（caged → active → paused → published / expired），含草稿持久化和 TTL 过期机制（见 FEAT-15） |
| **FormStore**            | FormCage 持久化接口（IFormStore），支持 session 级草稿保存和跨 session 历史表单检索，双实现：InMemory（开发）/ DB（生产）（见 FEAT-15） |
| **CompositeCard**        | 复合卡片，由多个 CardSlot 组成，支持 4 种布局：comparison（对比）/ dashboard（仪表盘）/ drill_down（钻取）/ timeline（时间轴）（见 FEAT-15） |
| **MergeStrategy**        | 复合卡片的 Resolver 调度策略：parallel（并行）/ sequential（顺序）/ waterfall（瀑布，前序输出作为后序输入）（见 FEAT-15） |
| **AnalysisPipeline**     | 分析计算管线接口（IAnalysisPipeline），插件模式注册，初始实现 BacktestPipeline（回测），后续扩展 risk_assessment / performance_attribution 等（见 FEAT-15） |
| **MarketDataLayer**      | 统一市场数据接口（IMarketDataLayer），封装多 API 源路由（FMP/TwelveData/Finnhub/StockTwits），含主备降级和缓存（见 FEAT-15） |

## 数据架构术语 (v0.2)

| 术语                     | 定义                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------ |
| **OHLCV**                | Open-High-Low-Close-Volume — 标准金融时序数据格式，用于图表和回测                     |
| **OhlcvBar**             | 一条 OHLCV 时序记录，按 symbol + bar_date + timeframe 唯一标识（Layer A）             |
| **FinancialStatement**   | 公司财报数据（损益表、资产负债表、现金流量表），按 symbol + type + period + date 唯一标识 |
| **CompanyProfile**       | 公司基本信息（行业、CEO、员工数等），按 symbol 唯一标识（Layer A）                     |
| **AnalystRating**        | 分析师/机构对个股的评级和目标价，append-only 记录（Layer A）                           |
| **EarningsCalendarEntry** | 盈利发布日历条目，包含 EPS 预估/实际值和收入数据（Layer A）                           |
| **EconomicIndicator**    | 宏观经济指标记录（如 CPI、GDP、失业率），来自 FRED 等数据源（Layer A）                 |
| **DomainEvent (persisted)** | 持久化的领域事件，包含 occurred_at / recorded_at / processed_at 三时间戳（Layer B）  |
| **PortfolioSnapshot**    | 投资组合每日快照，记录总价值、损益和持仓明细的物化视图（Layer C）                       |
| **Embedding**            | 文本的向量表示，用于语义搜索和 RAG，按 entity_type + entity_id + chunk + model 唯一标识 |
| **PromptVersion**        | Prompt 模板的版本化记录，支持回滚和 A/B 测试（Layer E）                               |
| **FeatureFlag**          | 动态特性开关，支持全局和用户级别的功能控制（Layer E）                                   |
| **Authoritative Data (Layer A)** | 五层数据模型的事实层，系统唯一事实来源，不可由缓存替代                         |
| **Event Log (Layer B)**  | 五层数据模型的事件层，记录"发生过什么"，append-only，三时间戳                          |
| **Derived Data (Layer C)** | 五层数据模型的派生层，由 A+B 计算得出，可重建                                        |
| **Ephemeral State (Layer D)** | 五层数据模型的运行态，短生命周期，不承载真相                                       |
| **Config Data (Layer E)** | 五层数据模型的配置层，控制系统行为，需版本化和回滚                                    |

## 市场数据术语

| 术语                     | 定义                                                                                 | Canonical Owner          |
| ------------------------ | ------------------------------------------------------------------------------------ | ------------------------ |
| **TechnicalIndicator**   | 技术指标数据结构。含 name（指标名称）、value（`number \| string`，需用 `safeFixed()` 防御性格式化）、signal（信号文本：buy/sell/neutral/bullish/bearish/overbought/oversold）、description（可选说明）。用于 StockAnalysisCard 和 Chat 卡片渲染。**注意：API 返回的 value 可能为 string 类型（来自 JSON 序列化），前端必须使用 `safeFixed()` 而非直接 `.toFixed()`**（见 domain/technical-indicator.schema.json） | Market Intelligence      |
| **IndicatorData**        | 技术分析计算结果。含 sma_20 / sma_50 / sma_200（`number`）、rsi_14（`number`，0-100）、macd（`{ value: number \| string, signal: number \| string, histogram: number \| string }`）。从 FMP/TwelveData API 获取后存储为 `text('indicator_data', { mode: 'json' }).$type<Record<string, unknown>>()`，**无 schema 级类型保证**，消费端必须做类型防御（见 `packages/domain/src/schema/` 中的 indicators 表定义） | Market Intelligence      |
| **safeFixed()**          | 防御性数值格式化工具函数。签名：`(v: unknown, digits?: number) => string`。处理 number、string、null/undefined 输入，避免 `.toFixed() is not a function` 运行时错误。**所有前端渲染 API 数值型字段时必须使用此函数，禁止直接调用 `.toFixed()`** | 前端工具函数（跨组件共享） |
| **Quote**                | 实时股票报价结构。含 symbol / price / change / changePct / volume / marketCap / peRatio / dayHigh / dayLow / open / previousClose。所有价格字段为 `string` 类型（保留精度），volume 为 `number` | Market Intelligence      |

## 市场研究术语

| 术语                     | 定义                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------ |
| **Trend Bias**           | 市场趋势偏向判断：bullish / neutral / bearish                                        |
| **Volatility Regime**    | 市场波动状态分类：low / normal / high / extreme                                      |
| **Sentiment Regime**     | 市场情绪状态分类：fear / neutral / greed                                             |
| **Confidence Band**      | AI 对其判断的置信区间                                                                |
| **Key Drivers**          | 影响当前市场状态的关键因素列表                                                       |
| **Market State Estimation** | 对市场当前状态的综合评估（不做点位预测）                                          |

## 缩写

| 缩写     | 全称                                   |
| -------- | -------------------------------------- |
| ADR      | Architecture Decision Record           |
| API      | Application Programming Interface      |
| BFF      | Backend for Frontend                   |
| C&C      | Communication & Control                |
| CDN      | Content Delivery Network               |
| CSR      | Client-Side Rendering                  |
| JTBD     | Jobs To Be Done                        |
| LLM      | Large Language Model                   |
| SSOT     | Single Source of Truth                  |
| SSG      | Static Site Generation                 |
| SSR      | Server-Side Rendering                  |
| ORM      | Object-Relational Mapping              |
| P&L      | Profit and Loss                        |
| PnL      | Profit and Loss（代码命名形式）        |
| OAS      | OpenAPI Specification                  |
| SLA      | Service Level Agreement                |
| SSE      | Server-Sent Events                     |
| TTL      | Time To Live                           |
| UUID     | Universally Unique Identifier          |
| MTTR     | Mean Time to Recovery                  |
| MTTD     | Mean Time to Detect                    |
| RPO      | Recovery Point Objective               |
| RTO      | Recovery Time Objective                |
| FMP      | Financial Modeling Prep (市场数据 API)  |
| SMA      | Simple Moving Average (简单移动平均线)  |
| RSI      | Relative Strength Index (相对强弱指标)  |
| MACD     | Moving Average Convergence Divergence (移动平均收敛散度) |
| CTIE     | Card Type Inference Engine (卡片类型推断引擎) |

---

## 目录命名规范（Internal Naming）

**根目录文件**:
- 治理/注册表类：`UPPER_SNAKE_CASE.md`（如 `SSOT_MATRIX.md`、`JSON_SCHEMA_REGISTRY.md`）
- 项目章程：`PROJECT_CHARTER_v3.md`（含版本号）

**Module Specs** (`modules/`):
- 格式：`module-{kebab-name}.md`
- 编号：M-{NN}，两位数字，顺序递增
- 示例：`module-web-experience.md` (M-01)、`module-strategy.md` (M-03)

**C&C Specs** (`cc/`):
- 格式：`cc-{kebab-name}.md`
- 编号：CC-{NN}，两位数字，顺序递增
- 示例：`cc-ai-orchestration-flow.md` (CC-05)、`cc-chat-intent-routing.md` (CC-11)

**ADR** (`adr/`):
- 格式：`ADR-{NNN}-{kebab-name}.md`
- 编号：ADR-{NNN}，三位数字，顺序递增
- 示例：`ADR-001-deployment-topology.md`、`ADR-004-database-strategy.md`

**JSON Schema**:
- 格式：`{domain}/{kebab-name}.schema.json`
- 示例：`domain/strategy.schema.json`、`ai/chat-respond.response.schema.json`

## 保留词（Reserved Words）

| 词 | 在本目录中的特殊含义 |
|---|---|
| `已写` | INDEX 文件中表示文档已存在且有实质内容 |
| `待写` | INDEX 文件中表示文档已规划但尚未创建 |
| `Canonical` | SSOT 权威数据源，仅由 Owner Module 可写 |
| `Owner` | 对某个 Canonical Object 具有独占写入权的模块 |
| `Cross-cutting` | 横切关注点，跨越多个模块边界的共享逻辑 |
| `PromptSpec` | AI Orchestration 中的提示词规格，定义 use_case 的输入/输出/系统提示 |
| `BusinessDomain` | Chat 意图路由中的逻辑分组单元 (D1-D5) |

## 共享接口（Shared Interfaces）

**Inputs**（本目录接收的外部输入）:
- 产品需求变更 → 触发 Module/CC Spec 更新
- 技术选型决策 → 触发新 ADR
- QAR 差距分析 → 触发 QAR_IMPROVEMENT_PLAN 更新
- 代码实现反馈 → 触发 Open Questions 或 Spec 修正

**Outputs**（本目录产出的外部输出）:
- JSON Schema → 供 `packages/` 代码生成 TypeScript 类型
- Module Spec API 定义 → 供后端实现
- CC Spec 流程定义 → 供前后端联调
- ADR 决策 → 约束后续技术选择
