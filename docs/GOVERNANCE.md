# GOVERNANCE

## 1. Governance Objective

确保 `docs/` 目录作为架构单一真相源（SSOT）的完整性、一致性和可演进性。

## 2. Change Rules

- **新增文件**：必须满足以下之一才可新增——(a) 新模块需要 Module Spec；(b) 新跨模块流程需要 CC Spec；(c) 关键技术决策需要 ADR；(d) QAR 差距分析识别出新文档需求
- **新增后必须更新**：对应 INDEX 文件（CC_SPEC_INDEX / MODULE_SPEC_INDEX / ADR_INDEX）的清单行 + README.md 的统计数字
- **修改现有文件**：修改 Module/CC/ADR 内容后，必须检查 GLOSSARY 术语是否需更新、SSOT_MATRIX 归属是否受影响、JSON_SCHEMA_REGISTRY 是否需同步
- **冗余文件处理**：禁止直接删除；先在 INDEX 中标记 `Deprecated → 替代文档`，保留 30 天后归档

## 3. Review Rules

**需要审查的变更**:
- 新增或删除 Module / CC / ADR 文档
- 修改 SSOT_MATRIX 中的归属关系
- 修改 JSON_SCHEMA_REGISTRY 中已标记为 `✅ 完成` 的 schema
- 修改 CHARTER.md 的 Scope 或 Boundary Notes
- 修改任何 INDEX 文件中的编号或状态字段

**可直接操作**:
- 修正拼写错误、格式问题
- 更新 OQ_REGISTRY（添加/解决 Open Questions）
- 在现有文档内补充缺失的交叉引用
- 更新 README.md 导航链接

## 4. Naming and Structure

**文件命名**:
- 根目录文件：`UPPER_SNAKE_CASE.md`（治理/注册表类）或 `Title_Case.md`（项目章程）
- Module Specs：`module-{kebab-name}.md`（M-01 ~ M-11）
- CC Specs：`cc-{kebab-name}.md`（CC-01 ~ CC-18）
- ADR：`ADR-{NNN}-{kebab-name}.md`（三位数字编号）

**必须存在的文件**: CHARTER.md, GLOSSARY.md, GOVERNANCE.md, CLOUD.md, README.md

**子目录规则**: 每个子目录必须有 INDEX 文件（`*_INDEX.md` 或 `*_SPEC_INDEX.md`）

## 5. Versioning（MOD-209 增强）

- **版本更新触发**: 新增/删除模块、新增/删除子目录、Scope 变更、治理规则变更
- **版本记录方式**: 在 PROJECT_CHARTER_v3.md 的 `last_updated` 字段更新日期；重大变更在 GOVERNANCE.md 底部的变更日志中记录

### 5.1 架构文档版本化策略

| 文档类型 | 版本化方式 | Breaking Change 定义 |
|----------|-----------|---------------------|
| Module Spec | 文档顶部 `last_updated` 字段 | Public Contract 变更（新增/删除/修改 Command/Query/Event） |
| CC Spec | 文档顶部 `last_updated` 字段 | 跨模块协议变更 |
| ADR | 状态字段（Proposed → Accepted → Superseded） | 决策被推翻 |
| JSON Schema | semver（`"version": "1.2.0"`） | 删除必需字段、修改字段类型 |
| Event Payload | frozen（CC-03 §9） | 任何变更均为 breaking |

### 5.2 Breaking Change 流程

```
1. 提交变更 PR → 标注 [BREAKING] 标签
2. 列出所有受影响的消费方模块
3. 消费方模块 Owner 审批
4. 更新 SSOT_MATRIX（如归属变更）
5. 更新所有受影响文档的交叉引用
```

### 变更日志

| 日期 | 变更 | 执行者 |
|------|------|--------|
| 2026-03-13 | 初始化 Planning Archetype 治理结构（CHARTER/GOVERNANCE/CLOUD） | AI |
| 2026-03-13 | 新增 ADR_INDEX.md / OQ_REGISTRY.md / README.md | AI |
| 2026-03-13 | CC_SPEC_INDEX 登记 CC-14；GLOSSARY 扩展命名规范节 | AI |
| 2026-03-13 | 新增 CC-14 / ADR-006 / ADR-007 / ADR-008 文档；OQ_REGISTRY 扩展至 17 条 | AI |
| 2026-03-13 | 新增 CC-15 Chat 用户情绪识别与自适应响应；GLOSSARY 新增 4 术语；OQ_REGISTRY 扩展至 20 条；CC-12/CC-13 添加情绪联动引用 | AI |
| 2026-03-13 | 新增 CC-16 策略社区 ML 个性化排序协议；GLOSSARY 新增 5 术语；OQ_REGISTRY 扩展至 24 条；CC-09/M-10 添加 sort_by="recommended" 扩展 | AI |
| 2026-03-13 | 新增 CC-17 用户记忆 RAG 协议；GLOSSARY 新增 5 术语（MemoryEvent/UserMemoryProfile/MemoryService/MemoryRetrievalRequest/SemanticRetrieval）；OQ_REGISTRY 扩展至 28 条；CC-15 OQ-15-01 标记为已解决；CC-05 ChatContext 新增 user_memory_summary；SSOT_MATRIX 新增 2 canonical objects + 1 read model + 3 data flows；JSON_SCHEMA_REGISTRY 新增 3 schemas | AI |
| 2026-03-13 | 架构质量验证 5 项改进：G1 M-11 新增 AuditReconciliationWorker（§12 审计补偿机制）；G2 ADR-008 新增 §6.3 失败调用 Token 计费规则；G3 ADR-007 新增 §5.3 客户端重连协议；G4 CC-06 新增 §10.1/10.2 FallbackTactic/FallbackTask Schema；G5 CC-10 新增 §2.5 Circuit Breaker 粒度定义 | AI |
| 2026-03-13 | 新增 CC-18 API Endpoint Registry & Contract（77 端点完整目录 + 版本策略 + Query 约定 + Webhook 合约 + OpenAPI 生成方案）；GLOSSARY 新增 4 术语；OQ_REGISTRY 扩展至 32 条 | AI |
| 2026-03-13 | 新增 allocation/ 子目录（3 份架构分配视图 ALLOC-01~03 + 索引）：Deployment Allocation（模块→基础设施）、Implementation Allocation（模块→代码包）、Work Assignment Allocation（模块→团队/阶段） | AI |
| 2026-03-13 | 可扩展性审计 14 项改进（S1~S14）：S1 CC-10 分布式状态同步策略（§2.6）；S2 CC-03 EventBus 抽象层（§5 重写）；S3 ALLOC-01 灾备与业务连续性（§7）；S4 ALLOC-01 容量规划与自动扩缩（§8）；S5 ADR-004 连接池饱和处理（§7.3）；S6 MODULE_SPEC_INDEX 容量指标概览（§7）；S7 ALLOC-03 新模块引入流程（§6）；S8 ADR-005 KV 容量评估（§10）；S9 ADR-005 Feature Flag 机制（§3.4）；S10 CC-03 Schema 演进策略（§6.1）；S11 CC-18 Webhook 扩展规划（§9）；S12 CC-18 批量操作端点（§10）；S13 ALLOC-02 构建管线与增量编译（§6）；S14 OQ_REGISTRY 多租户 OQ 登记（OQ-A1-01） | AI |
| 2026-03-13 | 可兼容性审计 20 项改进（I1~I20）：I1 M-11 OpenTelemetry 可观测性集成规范（§13）；I2 CC-18 GDPR 用户数据导出/删除端点（§4.1 新增 3 端点）；I3 ADR-004 凭证生命周期管理（§5.4）；I4 CC-03 CloudEvents v1.0 标准映射（§3.1）；I5 CC-10 分布式 Saga 与跨模块补偿（§7）；I6 CC-04 OAuth2/OIDC 联合认证协议（§8.4）；I7 M-09 Adapter 注册与扩展机制（§12）；I8 CC-18 数据导出格式规范（§11）；I9 TESTING_STRATEGY 合约测试框架（§12）；I10 ALLOC-01 部署钩子与环境管理（§9）；I11 CC-10 RFC 7807 Problem Details 兼容性（§8）；I12 CC-04 ISO 4217 金融数据精度规范（§4.4）；I13 CC-04 ISO 8601 时区标准化（§4.3）；I14 CC-18 API 发现 HATEOAS 超媒体链接（§12）；I15 CC-18 内容协商与请求限制（§13）；I16 CC-04 速率限制 Header 标准化（§10.2 增强）；I17 CC-18 OpenAPI 元数据增强（§14）；I18 CC-18 API 版本弃用治理（§15）；I19 CC-18 请求/响应大小限制（§13.2）；I20 CC-03 事件去重窗口规范（§4.1.1） | AI |
| 2026-03-13 | 安全审计 ~42 项修复：M-02 JWT 加固/账户锁定/枚举防护/Cookie SameSite/Admin 审计/账户删除安全/凭证泄露检测（§13-14）；CC-04 CSP nonce/OAuth PKCE/CORS 白名单/TLS 强制/日志脱敏（§8.2-9.5）；CC-18 输入验证/CSV 注入防护/Health Check 信息最小化（§15-16）；CC-03 Webhook 安全/事件处理器权限/金融事件去重/消费者审计（§3.1.1/§8）；CC-10 金融数据脱敏（§4.2）；CC-13 ChatAction 白名单校验/D5 Fallback 安全（§12）；CC-11 ChatContext 净化/Prompt Injection 防护（§11）；M-08 Eval dataset 威胁模型/Token budget 并发安全/Streaming lock TTL（§15）；M-05 审批身份验证/Policy 集中定义/Partial fill 原子性（§12）；M-10 举报机器人检测/XSS 服务端强制/AI 审核 fallback/Rate limit 分布式（§14）；ADR-001 DDoS-Bot 防护/供应链安全（§8）；ADR-004 凭证泄露检测/数据加密增强/DB 连接安全/备份安全（§12）；M-04 任务执行 Actor 验证（§12） | AI |
| 2026-03-13 | 模块化审计 45 项修复（MOD-001~MOD-214）：**CC 层**—CC-03 事件 Schema 契约注册（§9）+ 事件→通知 SSOT（§10）；CC-10 幂等性/重试 SSOT 声明 + KV Key 命名空间（§2.6.1）；CC-02 Execute→CC-08 交叉引用；CC-04 重试 SSOT 反向引用；CC-05 ChatContext SSOT + Prompt Registry 规范（§9）；CC-08 跨实体状态机并发规则（§13）；CC-14 通知触发 SSOT 迁移声明；CC-18 端点→命令类型映射（§17）。**模块层**—M-01 前端事件网关契约（§6.3.1）；M-02 Auth/Authz 边界声明（§12.2）；M-03 Strategy→Task 单向契约 + 修订策略声明（§12）；M-04 Strategy 依赖契约 + AI/用户操作边界（§12.2-12.3）；M-05 Policy 版本化审计（§12.3）；M-06 消费方定制查询视图 + Stale 数据运行时强制（§15）；M-07 Reporting↔Community 依赖解耦 + StrategyPerformance 隐私强制（§12）；M-08 Chat BFF 职责边界 + Token 按模块分配（§16）；M-09 Adapter 能力发现契约 + 健康检查契约（§13）；M-10 Community→Reporting DAG 合规 + 克隆/评价滥用检测（§15）；M-11 AuditEvent 投递保证 + 模块可观测性契约（§14）。**ADR 层**—ADR-001 模块部署隔离 + Vendor lock-in 缓解 + 部署回滚策略（§9-11）；ADR-002 业务模块 AI 独立性（§10）；ADR-004 跨模块数据隔离（§13）。**治理层**—ALLOC-01 部署粒度与回滚（§9）；ALLOC-02 进程内模块契约 + Import 卫生（§7）；SSOT_MATRIX Owner 职责声明 + 一致性 SLO（§6-7）；MODULE_SPEC_INDEX 依赖矩阵符号增强（§2）；GOVERNANCE 架构文档版本化策略（§5.1-5.2） | AI |
| 2026-03-13 | 子目录分型更新 + 架构→代码桥接层 + 性能验证规范（+18 文档，59→77）：**子目录治理**—adr/、cc/、modules/、allocation/ 各新增 CHARTER/GOVERNANCE/CLOUD/GLOSSARY 4 文件（共 16 文件）；**桥接层**—新增 TECH_SPEC_v3.md（9 章节：Fastify Bootstrap/Drizzle ORM/DI Container/Astro Islands/pnpm Workspace/环境管理/代码生成/开发工作流/部署管线）；**性能验证**—新增 PERFORMANCE_VERIFICATION.md（6 章节：Frontend Budget/API Benchmark/CI Gates/Load Test/AI Monitoring/测量基础设施） | AI |
| 2026-03-13 | 引用同步修复（sync-refs）：**断裂引用修复**—M-01 §24.2.1→§25.2.1、§24.3.1→§25.3.1（Chat 小节编号修正）；MODULE_CC_ALIGNMENT_ANALYSIS 20+ 处 Chat 相关 §24.x→§25.x（因 Community Workshop 插入为 §24 推移）；**注册中心补全**—CC-02 +17 命令（Goal CRUD/Strategy 状态/Task 操作/Portfolio 操作）；CC-03 +2 事件（daily-task.conflict.resolved、tactic.generation.failed）；CC-10 +3 错误码（E3055 发布归档策略/E5810 并发锁冲突/E9041 报告生成超时） | AI |
| 2026-03-13 | CLOUD 协议更新（5 文件）：**根 CLOUD.md**—§3 新增注册中心同步+章节重编号验证操作；§4 新增注册中心同步义务+重编号更新义务禁令；§5 工作流新增 Sync Registries 步骤+sync-refs 验证；§7 继承链补充 allocation/。**cc/CLOUD.md**—§3 新增 CC-02/03/10 注册中心更新操作；§4 新增注册表一致性禁令；§5 验证步骤升级为 sync-refs；新增 §6 Registry Sync 工作流。**modules/CLOUD.md**—§4 新增 CC 注册同步+章节重编号引用更新禁令；§5 步骤 6 新增 CC Registry Sync；新增 §6 章节变更工作流。**adr/CLOUD.md**—§4 新增 TECH_SPEC 一致性禁令；§5 新增 TECH_SPEC 检查步骤。**allocation/CLOUD.md**—§4 新增 TECH_SPEC §5 一致性禁令；§5 源文档新增 TECH_SPEC_v3.md | AI |
| 2026-03-13 | UX 业务逻辑优化（5 项）：**CC-06** 新增 §2.5 策略激活前冲突预检（PredictedConflict 结构 + 前端冲突预览对话框）+ §2.6 Onboarding 首策略自动激活（auto_activate 参数 + 新用户即时看到 DailyTask）；**CC-07** 新增 §11 报告 Recommendation→Action 闭环（ActionableRecommendation 结构 + 4 种 action_type 映射 + AI Prompt 扩展 + 向后兼容）；**M-01** 新增 §27 Chat→页面上下文传递（Context Query Parameter 协议 + Context Banner 组件 + 7 种页面×上下文映射）+ §28 报告建议→操作闭环前端组件（RecommendationList 交互 + action_type→行为映射）+ §29 空状态 CTA 交互定义（4 种空状态目标路由 + 策略创建 Wizard + Portfolio 分级处理）+ §17.3 Onboarding 完成行为更新（引用 CC-06 §2.6）；**FRONTEND_UX_OPTIMIZATION_ANALYSIS.md** 全量状态更新（22/22 项已解决 + 5 项后续优化记录） | AI |
| 2026-03-13 | sync-refs 引用完整性修复：**CC-02** activateStrategy 签名更新（+auto_activate/force 参数）；**JSON_SCHEMA_REGISTRY** 新增 3 schema（predicted-conflict/actionable-recommendation/conflict-pre-check-response）；**GLOSSARY** 新增 4 术语（PredictedConflict/ActionableRecommendation/auto_activate/Context Banner）；**M-01** §28.1 去重（ActionableRecommendation canonical 指向 CC-07 §11.1）+ §29.2 Wizard 错误处理补充；**CC-06** §2.2 新增 M-01 §29.2 前端入口反向引用；**CC-07** §11 新增 M-01 §28/§29.1 前端消费反向引用 | AI |
| 2026-03-13 | TECH_SPEC_v3.md 扩展（11→16 章节）：新增 §12 EventBus 与事件驱动架构（IEventBus 接口/DomainEvent 信封/双实现切换）；§13 Cloudflare 基础设施集成（两层缓存 L1+L2/KV 命名空间/5 队列/Cron Triggers）；§14 AI Orchestrator 配置与成本控制（PromptSpec 注册/Provider Adapter/SSE Streaming/Token Budget 三层模型/Pre-flight 预检）；§15 通信协议与安全 Headers（错误信封/trace_id 传播/超时重试矩阵/安全头/速率限制/CORS）；§16 性能验证工具链（size-limit/Lighthouse CI/autocannon/k6/OpenTelemetry）。关联文档表新增 CC-03/CC-05/ADR-008/PERFORMANCE_VERIFICATION；PROJECT_CHARTER TECH_SPEC 状态 待写→已写 | AI |
| 2026-03-13 | 质量属性补齐（QAR 审计后 7 项修复）：**QA-02 SLA**—QAR 新增 §QA-02-SLA（Uptime ≥99.5%/MTTR <30min/RPO <1h/RTO <1h）+ §QA-02-DR（6 场景灾难恢复矩阵 + 季度/半年/年度演练计划）；ADR-004 新增 §15 灾难恢复演练计划（4 类演练 + DB 恢复流程 + 记录模板）。**QA-08 告警**—QAR 新增 §QA-08-A（14 条告警规则 + 4 级升级路径）+ §QA-08-L（6 类日志保留策略 + 结构化日志格式规范）；TECH_SPEC 新增 §10 日志聚合策略（pino + Logpush + R2）+ §11 水平扩展策略（4 阶段扩展路径 + 触发条件 + 模块拆分优先级）。**QA-06 可测试性**—11 个模块规格（M-01~M-11）§11 Quality Constraints 统一补充"可测试性"条目（单元/集成/Mock/Fixture 指导）。**QA-11 成本**—M-09 新增 §14 外部 API 成本预算（6 类 API 预算 + 频率控制 + 成本告警）；ADR-008 新增 §9 成本预测与敏感性分析（5 级用户增长估算 + 优化触发条件 + Provider 定价风险）。**QA-07/QA-12 可用性+无障碍**—TESTING_STRATEGY §9.5 新增手动 Accessibility 审计计划（8 项检查 + 6 条核心旅程 + Milestone 审计记录模板）；M-01 新增 §26 UX 错误消息标准（设计原则 + 5 种展示组件 + 错误码→用户消息映射 + Loading 状态规范） | AI |

| 2026-03-17 | FEAT-1 Chat Rich Card Parameterization 完成：新增 card-data.schema.json（第 49 个 schema）；chat-respond-response.schema.json 新增 card_data 可选字段；chat-respond PromptSpec 升级至 v1.1（含 card_type 生成指令）；新增 14 个 React 卡片组件 + 6 个 SVG 图表组件（CardRenderer 分发）；新增 extractSymbols() 工具 + 25-symbol demo 市场数据表 + MarketDataResolver；ChatPanel 集成 CardRenderer 消费 card_data；JSON_SCHEMA_REGISTRY 更新 | AI |
| 2026-03-18 | FEAT-2 OpenAI 接入 + Demo 实时化：OpenAI GPT-4o provider 对接；demo chat 页面 auto-login（自动注册+JWT）；PromptSpec v1.2（9 个 few-shot example + 图表类型路由指南）；renderCardData() 扩展至 20 种卡片（+5 数据卡 news_impact/task_plan/compliance_check/rebalance_analysis/strategy_refine + 6 SVG 图表 candlestick/ohlc/renko/heikin_ashi/footprint/kagi）；server.ts .env 自动加载；config SQLITE_PATH file: 前缀修复 | AI |
| 2026-03-18 | FEAT-3 UX 优化：API 状态 badge（AI Live/Demo Mode/Connecting，3 路径覆盖 cookie+login+unavailable）；11 个建议按钮自动发送（onClick→fill→150ms→sendMessage）；模板预加载（requestIdleCallback）；sendMessage 全局暴露（window.__sendMessage） | AI |
| 2026-03-19 | FEAT-4 Chat Intent 引擎：27 个 intent 关键词路由（detectIntent 优先级规则 + 领域关键词防误吞）；COMPANY_NAMES 公司名→ticker 映射（24 条）；extractTicker() 多格式支持；getIntro() 上下文敏感回复（估值/技术面/经济/对比场景）；ACTION_MAP + FOLLOW_UP_MAP 全覆盖；10×10 语义审计 100/100 通过 | AI |
| 2026-03-19 | FEAT-5 Icon Hover 动画 + 新用户初始界面：design-tokens-v2.css nav-icon-wiggle/tab-icon-bounce 动画；ProdLayout.astro 侧栏 nav-icon-hover + Tab group-hover:scale+rotate；IS_NEW_USER mock-data 开关；EmptyState.astro 通用组件；Dashboard Getting Started（Welcome hero + 6 步 checklist + Quick Actions）；11 个页面空状态覆盖（goals/strategies/tasks/portfolio/reports/execution/activity/community/market/chat） | AI |
| 2026-03-20 | FEAT-6 真实数据 API 调研 + 接入计划：20+ 金融 API 横向对比（Tier 1/2/3 分类）；27 intent → API 映射表；推荐组合 FMP+Twelve Data+Finnhub+Alpaca+StockTwits ($19/mo)；5 阶段实现路线图（MarketDataService 抽象层 → FMP/Twelve Data/Finnhub Adapter → Chat 路由接入）；IMPLEMENTATION_STATUS + SPRINT_PLAN 状态同步 | AI |
| 2026-03-20 | FEAT-7 Chat→Strategy 连通设计：新增 STRATEGY_CHAT_WORKFLOW.md（工作流设计 + strategy-setup PromptSpec + JSON Schema + strategy-handler 伪代码 + 前端卡片设计 + 序列图 + Token 估算）；SPRINT_PLAN 新增 FEAT-7（CS-1~14, 3 Phase, ~4.5d）；IMPLEMENTATION_STATUS 新增 Section J + M9 里程碑 + strategy-setup AI 能力行；剩余工作估算 ~9.5d → ~14d | AI |
| 2026-03-20 | FEAT-7 专项文档体系（4 文档）：新增 FEAT7_SPRINT_PLAN.md（14 任务子 Sprint Plan + 验收标准 + 时间线）；新增 FEAT7_TECH_SPEC.md（PromptSpec 规格 + JSON Schema + strategy-handler 实现 + 卡片 HTML 结构 + AI 调用链 + 安全/性能约束）；新增 CC-20 cc-chat-strategy-command.md（命令意图检测 + 参数提取协议 + 执行流程图 + 卡片协议 + 事件扩展 + 幂等性 + Token 预算）；新增 module-chat-strategy-bridge.md（M-03/M-08 扩展 — 桥接层职责 + 契约 + 隐式状态机 + Quality Constraints）；CC_SPEC_INDEX 新增 CC-20；MODULE_SPEC_INDEX 新增 Bridge addendum；GLOSSARY 新增 StrategySetupFormData/StrategySetupResultData 术语 | AI |

## 6. Inheritance

- **Parent governance**: 无（`docs/` 是顶层文档目录）
- **子目录继承**: `adr/`、`cc/`、`modules/`、`allocation/` 继承本文件的命名规则和审查规则；各子目录通过自己的 GOVERNANCE.md 定义本地补充规则，但不可与本文件冲突
