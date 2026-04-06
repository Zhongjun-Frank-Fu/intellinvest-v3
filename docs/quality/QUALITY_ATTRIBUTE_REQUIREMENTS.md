# IntelliInvestment v3 — Quality Attribute Requirements (QAR)

> 本文档是系统质量属性的统一定义文档。所有模块 spec、C&C 文档、ADR 中散落的质量约束在此汇总、分级、量化。
>
> **用途：作为架构评审、Code Review、验收测试的单一质量基线。**

> **关联文档**: [Charter §17](PROJECT_CHARTER_v3.md) · [GLOSSARY](GLOSSARY.md) · [QAR Gap Analysis](QAR_GAP_ANALYSIS.md) · [QAR Improvement Plan](QAR_IMPROVEMENT_PLAN.md) · [Testing Strategy](TESTING_STRATEGY.md)

| 字段     | 值                          |
| -------- | --------------------------- |
| 状态     | Proposed                    |
| 版本     | 0.1.0                       |
| 创建日期 | 2026-03-12                  |
| 关联     | PROJECT_CHARTER_v3.md §17, CC-10, 各 Module Spec §11 |

---

## 1. 质量属性总览

| #  | Quality Attribute    | 中文       | 优先级   | 主要利益方           |
| -- | -------------------- | ---------- | -------- | -------------------- |
| QA-01 | Performance       | 性能       | P0       | End User             |
| QA-02 | Reliability       | 可靠性     | P0       | End User, Ops        |
| QA-03 | Security          | 安全性     | P0       | End User, Compliance |
| QA-04 | Auditability      | 可审计性   | P0       | Compliance, Ops      |
| QA-05 | Modifiability     | 可修改性   | P1       | Dev Team             |
| QA-06 | Testability       | 可测试性   | P1       | Dev Team, QA         |
| QA-07 | Usability         | 可用性     | P1       | End User             |
| QA-08 | Observability     | 可观测性   | P1       | Ops, Dev Team        |
| QA-09 | Scalability       | 可伸缩性   | P2       | Ops                  |
| QA-10 | Deployability     | 可部署性   | P2       | Dev Team, Ops        |
| QA-11 | Cost Efficiency   | 成本效率   | P2       | Business             |
| QA-12 | Accessibility     | 无障碍     | P2       | End User             |

---

## 2. 详细定义 — P0 质量属性

### QA-01: Performance（性能）

> **定义**：系统对用户操作的响应速度满足预期阈值。

#### QA-01-S: Scenario 表

| ID | 激励源 | 激励 | 环境 | 制品 | 响应 | 响应度量 |
|----|--------|------|------|------|------|----------|
| QA-01-S01 | 用户 | 打开 Dashboard | 正常负载 | Web Experience | SSR 渲染完成 | LCP < 2.5s (SSG), < 3.5s (SSR) |
| QA-01-S02 | 用户 | 查询持仓列表 | 正常负载 | Portfolio Module | 返回 JSON | < 100ms p95 |
| QA-01-S03 | 用户 | 查询今日任务 | 正常负载 | Task Module | 返回 JSON | < 100ms p95 |
| QA-01-S04 | 用户 | 发起策略生成 | 正常负载 | AI Orchestrator | 流式返回 → 最终 JSON | streaming first chunk < 2s, 完整 < 15s p95 |
| QA-01-S05 | 用户 | 发起报告生成 | 正常负载 | Reporting Module | 数据聚合 + AI 生成 | 数据聚合 < 5s, AI < 25s, 端到端 < 30s |
| QA-01-S06 | 用户 | 登录 | 正常负载 | Identity Module | JWT 签发 | < 300ms p95 |
| QA-01-S07 | 用户 | 审批执行意图 | 正常负载 | Portfolio Module | 状态变更 | < 200ms p95 |
| QA-01-S08 | 系统 | 写入审计事件 | 正常负载 | Audit Module | 异步写入 | < 10ms p95（fire-and-forget） |
| QA-01-S09 | 用户 | 浏览社区策略 | 正常负载 | Community Module | 列表返回 | < 200ms p95 |
| QA-01-S10 | 用户 | 页面首次加载 | 正常网络 | Web Experience | 可交互 | FID < 100ms, initial JS < 100KB gzipped |
| QA-01-S11 | 用户 | 查看排行榜 | 正常负载 | Community Module | 预计算缓存返回 | < 300ms p95（缓存命中），< 1s p95（缓存未命中 fallback stale） |
| QA-01-S12 | 用户 | 查看社区策略详情 | 正常负载 | Community Module | 返回 JSON（含 reviews 分页首页） | < 300ms p95 |
| QA-01-S13 | 用户 | 查询最新市场快照 | 正常负载 | Market Intelligence | 缓存返回 | < 50ms p95 |
| QA-01-S14 | 用户 | 查询单个资产报价 | 正常负载 | Market Intelligence | 缓存返回 | < 100ms p95 |
| QA-01-S15 | 系统 | 批量资产报价（50 symbols） | 正常负载 | Market Intelligence | 批量缓存返回 | < 500ms p95 |

#### QA-01-M: 度量基线汇总

| 度量类型 | 目标 | 告警阈值 | 危急阈值 |
|----------|------|----------|----------|
| 非 AI 查询 API p95 | < 200ms | > 500ms | > 2s |
| AI 生成 API p95 | < 15s | > 20s | > 30s |
| AI Orchestrator overhead | < 50ms | > 100ms | > 200ms |
| Connector Hub overhead | < 100ms | > 200ms | > 500ms |
| Frontend LCP (SSG) | < 2.5s | > 3s | > 5s |
| Frontend LCP (SSR) | < 3.5s | > 4.5s | > 6s |
| Frontend FID | < 100ms | > 200ms | > 300ms |

---

### QA-02: Reliability（可靠性）

> **定义**：系统在故障条件下维持正确运行的能力。

#### QA-02-S: Scenario 表

| ID | 激励源 | 激励 | 环境 | 制品 | 响应 | 响应度量 |
|----|--------|------|------|------|------|----------|
| QA-02-S01 | LLM API | 返回 500 | 运行时 | AI Orchestrator | retry → fallback provider → fallback schema | 用户不感知中断, 最终返回结果（可降级） |
| QA-02-S02 | Broker API | 连接超时 | 运行时 | Connector Hub | 指数退避重试 3 次 → circuit breaker open | 用户看到明确错误状态, 不产生重复订单 |
| QA-02-S03 | Market Data API | 返回 503 | 运行时 | Market Intelligence | 使用缓存快照 + 降级标记 | 功能继续, degraded flag = true |
| QA-02-S04 | 数据库 | 写入失败 | 运行时 | 业务模块 | 重试 2 次 → 返回错误 | 用户看到明确错误, 数据不损坏 |
| QA-02-S05 | 审计写入 | 失败 | 运行时 | Audit Module | fallback 写入本地 → 告警 | 业务流程不中断, 审计数据最终一致 |
| QA-02-S06 | 用户 | 重复点击"提交订单" | 运行时 | Portfolio Module | idempotency_key 去重 | 只产生一条 OrderRequest |
| QA-02-S07 | 系统 | 并发更新同一 Task | 运行时 | Task Module | optimistic locking (version) | 后到请求返回 409, 用户重新加载 |
| QA-02-S08 | 部署 | 新版本发布 | 部署 | 所有服务 | 蓝绿/滚动部署 | 零停机 |

#### QA-02-M: 度量基线汇总

| 度量类型 | 目标 | 告警阈值 | 危急阈值 |
|----------|------|----------|----------|
| API 错误率 (5min 窗口) | < 1% | > 5% | > 15% |
| AI 调用失败率 | < 5% | > 10% | > 25% |
| Circuit breaker 触发 | 0 | 任何一个 open | — |
| 审计写入失败 | 0 | 任何一次 | — |
| 幂等冲突率 | 无要求 | > 10% (异常重试) | — |

#### QA-02-SLA: 服务等级目标

| 指标 | 目标 | 说明 |
|------|------|------|
| 可用性 (Uptime) | ≥ 99.5% (月度) | 排除计划维护窗口；等价于 ≤ 3.65 小时/月不可用 |
| MTTR (Mean Time to Recovery) | < 30 min | 从检测到故障到恢复服务的平均时间 |
| MTTD (Mean Time to Detect) | < 5 min | 从故障发生到告警触发的平均时间 |
| RPO (Recovery Point Objective) | < 1 hour | 最大可接受数据丢失窗口（Neon PITR 支撑） |
| RTO (Recovery Time Objective) | < 1 hour | 从灾难性故障到完整恢复的最大时间 |
| 计划维护窗口 | 无 | Cloudflare 零停机部署，不需要维护窗口 |

**SLA 排除项**：
- Cloudflare 平台级别故障（受上游 SLA 约束）
- 第三方 LLM/Broker API 不可用（由 Fallback 链覆盖）
- 用户端网络问题

#### QA-02-DR: 灾难恢复

| 场景 | RTO | RPO | 恢复方式 |
|------|-----|-----|----------|
| 数据库故障 | < 30 min | < 1 hour | Neon PITR 恢复到最近 checkpoint |
| API 服务不可用 | < 5 min | N/A | Cloudflare Containers 自动重启 + 滚动部署回滚 |
| 前端不可用 | < 2 min | N/A | Cloudflare Pages instant rollback |
| LLM Provider 全量故障 | < 1 min | N/A | Fallback provider 自动切换（→ QA-02-F） |
| Broker API 全量故障 | 即时 | N/A | Circuit breaker open + 用户提示 + 待恢复重试 |
| 密钥泄露 | < 1 hour | N/A | Secrets 轮换 + JWT 强制失效 + 审计追踪 |

**DR 演练计划**：
- **季度演练**：每季度执行一次数据库恢复演练（Neon PITR → staging 环境）
- **半年演练**：模拟 LLM provider 全量故障，验证 fallback 链路切换时间
- **年度演练**：全栈灾难恢复（DB + API + 前端），记录实际 RTO/RPO 并更新目标

#### QA-02-R: Retry / Fallback 矩阵

| 外部系统 | 连接超时 | 读取超时 | 最大重试 | 退避策略 | Circuit Breaker |
|----------|----------|----------|----------|----------|-----------------|
| LLM API | 5s | 30s | 2 | 固定 2s | 50% failure / 30s cooldown |
| Broker API | 3s | 10s | 3 | 指数 1s/2s/4s | 50% failure / 30s cooldown |
| Market Data | 3s | 5s | 2 | 指数 1s/2s | 50% failure / 30s cooldown |
| News API | 3s | 5s | 1 | 无 | 50% failure / 60s cooldown |
| Messaging API | 3s | 10s | 2 | 指数 1s/2s | 50% failure / 30s cooldown |
| DB writes | — | 500ms | 2 | 固定 50ms | 无 |
| Audit writes | — | 1s | 3 | 固定 100ms | 无 |

#### QA-02-F: Fallback 链

| 场景 | Primary | Fallback 1 | Fallback 2 | 最终降级 |
|------|---------|------------|------------|----------|
| 策略生成 | Claude → GPT-4o | 重试 primary | 返回 fallback schema (basic template) | error + 用户手动重试 |
| 报告生成 | Claude → GPT-4o | 重试 primary | rule-based template report | minimal report (数据 only) |
| 市场解读 | Claude → GPT-4o | 重试 primary | 前一次快照 + degraded flag | 仅展示 raw data |
| Broker 下单 | Broker API | 重试 3 次 | — | error + 用户手动重试 |
| 市场数据 | Market API | 重试 2 次 | 缓存快照 (< 4h) | degraded UI + last known data |

---

### QA-03: Security（安全性）

> **定义**：系统抵御未经授权的访问、数据泄露和恶意操作的能力。

#### QA-03-S: Scenario 表

| ID | 激励源 | 激励 | 环境 | 制品 | 响应 | 响应度量 |
|----|--------|------|------|------|------|----------|
| QA-03-S01 | 攻击者 | 伪造 JWT | 运行时 | Identity Module | 拒绝请求 | 返回 401, 记录 AuditEvent |
| QA-03-S02 | 攻击者 | XSS payload 注入社区内容 | 运行时 | Community Module | DOMPurify 过滤 | 恶意代码不执行 |
| QA-03-S03 | 攻击者 | 绕过审批直接下单 | 运行时 | Portfolio Module | middleware 校验 actor_type=user | 拒绝请求 E1030 |
| QA-03-S04 | 攻击者 | 尝试读取他人持仓 | 运行时 | Portfolio Module | user_id 隔离过滤 | 返回 403 |
| QA-03-S05 | 内部 | 凭证泄露 | 运行时 | Connector Hub | credentials_ref (不存明文) | 凭证不可被读取 |
| QA-03-S06 | 攻击者 | CSRF 攻击 | 运行时 | Web Experience | CSRF token 校验 | 请求被拒绝 |

#### QA-03-P: 安全策略

| 策略 | 实现方式 | 覆盖范围 |
|------|----------|----------|
| 认证 | JWT (httpOnly cookie), Argon2id hash | 全局 |
| 授权 | user_id 隔离, actor_type 校验 | 全局 |
| 传输安全 | HTTPS only, HSTS | 全局 |
| 输入验证 | JSON Schema validation (Ajv) | 全部 API 入口 |
| 输出过滤 | DOMPurify, CSP headers | 前端 |
| 密钥管理 | credentials_ref → Secrets Manager | Connector Hub |
| 审计 | AuditEvent (append-only, 不可删) | 全局 |
| Human-in-Loop | Approve command 仅 user actor 可执行 | 所有资金操作 |
| 数据隔离 | 所有查询必须 filter by user_id | 全局 |

---

### QA-04: Auditability（可审计性）

> **定义**：系统所有关键业务操作可追踪、不可篡改、可回溯。

#### QA-04-S: Scenario 表

| ID | 激励源 | 激励 | 环境 | 制品 | 响应 | 响应度量 |
|----|--------|------|------|------|------|----------|
| QA-04-S01 | 审计员 | 追踪一笔交易的全链路 | 事后 | Audit Module | 通过 trace_id 关联所有事件 | 完整链: Intent → Approval → Order → Result |
| QA-04-S02 | 审计员 | 查看策略变更历史 | 事后 | Strategy Module | StrategyVersion 不可变序列 | 每个版本保留完整快照 |
| QA-04-S03 | 审计员 | 查看报告生成依据 | 事后 | Reporting Module | ReportVersion.input_snapshot | 输入快照包含 portfolio+market+tasks |
| QA-04-S04 | 审计员 | 查看 AI 决策依据 | 事后 | AI Orchestration | AIRun.input_hash + prompt_version | 可定位 prompt + 输入 hash（不存原文） |

#### QA-04-P: 审计策略

| 策略 | 实现方式 |
|------|----------|
| 不可变记录 | AuditEvent append-only, 禁止 UPDATE/DELETE |
| trace 贯穿 | X-Trace-Id → AsyncLocalStorage → DomainEvent.trace_id |
| 版本化实体 | StrategyVersion, ReportVersion (immutable) |
| 输入快照 | ReportVersion.input_snapshot, AIRun.input_hash |
| 保留策略 | AuditEvent: 2 年, 系统日志: 90 天, 指标: 1 年 |
| 覆盖率 | 所有 Command 操作（Generate/Update/Approve/Execute/Sync）必须产生 AuditEvent |

---

## 3. 详细定义 — P1 质量属性

### QA-05: Modifiability（可修改性）

> **定义**：系统在成本和时间可控的前提下接纳变更的能力。

#### QA-05-S: Scenario 表

| ID | 激励 | 制品 | 响应度量 |
|----|------|------|----------|
| QA-05-S01 | 新增 LLM provider (e.g. Gemini) | AI Orchestration | 仅新增 ProviderAdapter, 不改动业务模块 (< 1 人天) |
| QA-05-S02 | 新增 Connector (e.g. Schwab) | Connector Hub | 仅新增 ProviderAdapter, 不改动 strategy/report/task (< 2 人天) |
| QA-05-S03 | 修改策略生成 prompt | Prompt Registry | 仅修改 prompt 文件 + meta.json, 不改代码 (< 1 小时) |
| QA-05-S04 | 新增 AI use case | AI Orchestration | 新增 PromptSpec + input/output schema + 注册, 不改 orchestrator core (< 2 人天) |
| QA-05-S05 | 新增前端页面 | Web Experience | 新增 Astro page + 消费现有 API, 不改后端模块 (< 3 人天) |
| QA-05-S06 | 修改 domain entity 字段 | contracts package | 修改 schema → 重新生成 types → 编译器定位所有影响点 |

#### QA-05-P: 可修改性策略

| 策略 | 实现方式 |
|------|----------|
| 模块边界隔离 | 10 个 bounded context, 通过 service interface 交互 |
| Provider Adapter 模式 | AI 和 Connector 均用 adapter 抽象 |
| Contract-first | JSON Schema → TypeScript types → 编译器强制约束 |
| Prompt 外化 | Prompt 存放在文件系统, 有独立版本, 不编码在业务逻辑中 |
| 依赖方向约束 | 只允许向下调用 (Web → Business → Platform → Infra) |
| 禁止循环依赖 | 最大调用深度 3 层, 不可回调上层 |

---

### QA-06: Testability（可测试性）

> **定义**：系统支持高效发现缺陷的能力。

#### QA-06-S: Scenario 表

| ID | 激励 | 制品 | 响应度量 |
|----|------|------|----------|
| QA-06-S01 | 开发者修改一个模块 | 单元测试 | 该模块的测试可独立运行 < 30s |
| QA-06-S02 | CI 运行全量测试 | 测试套件 | 全部通过 < 5 min |
| QA-06-S03 | 测试 AI 输出质量 | AI Orchestration | 使用 schema validation + snapshot test, 无需实际调用 LLM |
| QA-06-S04 | 测试外部 API 集成 | Connector Hub | 使用 mock adapter, 不依赖真实 API |

#### QA-06-P: 可测试性策略

| 策略 | 实现方式 |
|------|----------|
| 依赖注入 | Service interface → 可替换为 mock |
| Schema 断言 | Ajv validator 可用于测试 AI 输出格式 |
| packages/testing | 共享 mock factories, test fixtures |
| Contract test | 生产者和消费者共享同一 schema, CI 验证一致性 |
| AI 快照测试 | 录制 AIRun → 回放验证 output schema 合规 |

---

### QA-07: Usability（可用性）

> **定义**：用户完成目标任务的效率和满意度。

#### QA-07-S: Scenario 表

| ID | 激励 | 制品 | 响应度量 |
|----|------|------|----------|
| QA-07-S01 | 新用户首次进入 | Onboarding flow | 在一次 session 内完成 Goal → Strategy → Task 生成 |
| QA-07-S02 | 用户审批执行意图 | ApprovalBanner | 从看到建议到完成审批 ≤ 3 步操作 |
| QA-07-S03 | 用户查看任务进度 | Task Tracker | 一屏展示当日所有任务及状态 |
| QA-07-S04 | 短暂断网 | Web Experience | 用户输入不丢失, 恢复后自动同步 |
| QA-07-S05 | 用户切换设备 | Responsive UI | Mobile (375px+), Tablet (768px+), Desktop (1280px+) 均可用 |

---

### QA-08: Observability（可观测性）

> **定义**：系统运行状态可从外部数据推断的能力。

#### QA-08-M: 关键指标矩阵

| 指标分类 | 指标名 | 采集方式 | 告警阈值 |
|----------|--------|----------|----------|
| Request | API p95 latency | Fastify hook | > 2s (warn) |
| Request | API error rate | Fastify hook | > 5% (warn), > 15% (crit) |
| AI | AI call p95 latency | AIRun.latency_ms | > 20s (warn) |
| AI | AI failure rate | AIRun.output_valid=false rate | > 10% (warn) |
| AI | Token usage (daily) | sum(AIRun.token_input+token_output) | > budget * 1.2 (warn) |
| External | Circuit breaker open events | Circuit breaker callback | 任何一个 (warn) |
| External | Connector action failure rate | ConnectorAction.status=failed rate | > 10% (warn) |
| Audit | Audit write failures | Audit Module error counter | > 0 (warn) |
| Frontend | LCP | Web Vitals API | > 3s SSG / > 4.5s SSR (warn) |
| Report | report.phase1.duration_ms | Phase 1 数据聚合计时 | > 4000ms (warn), > 5000ms (crit) |
| Report | report.phase3.duration_ms | Phase 3 AI 生成计时 | > 24000ms (warn), > 30000ms (crit) |
| Report | report.e2e.duration_ms | 端到端生成计时 (Phase 1-4) | > 28000ms (warn), > 30000ms (crit) |
| Report | report.stale_job.recovered | Sweeper 回收卡住任务计数 | > 0 (warn) |
| Report | report.generation.failure_rate | 生成失败率 (7d rolling) | > 10% (warn), > 25% (crit) |
| Report | scheduler.missed_count | 漏触发报告数 (7d rolling) | > 0 (warn) |
| Chat | chat.context_assembly.duration_ms | 上下文组装耗时 (Promise.allSettled 完成) | > 2500ms (warn), > 4000ms (crit) |
| Chat | chat.context.degraded_count | 上下文降级数据源数 (per request) | > 3 (warn，超半数数据源缺失) |
| Chat | chat.streaming.success_rate | 流式传输成功率 (7d rolling) | < 95% (warn), < 85% (crit) |
| Chat | chat.streaming.e2e_duration_ms | 流式端到端耗时 (首个 chunk 到 done) | > 30s (warn), > 60s (crit) |
| Chat | chat.action.execution_rate | ChatAction 用户确认执行率 (7d rolling) | < 5% (warn，AI 建议可能不相关) |
| Chat | chat.lock.active_count | 当前活跃 streaming 并发锁数 | > 100 (warn，系统负载高) |
| Market | market.sync.success_rate | 市场数据同步成功率 (7d rolling) | < 95% (warn), < 80% (crit) |
| Market | market.data.staleness_minutes | 最新 MarketSnapshot 陈旧度 | > 60 (warn), > 240 (crit) |
| Market | market.news.ingest_count | 每次 syncNews 入库条数 | = 0 连续 3 次 (warn，数据源可能异常) |
| Market | market.data-source.healthy_count | 健康数据源数量 | < 2 (warn), < 1 (crit) |
| Market | market.sentiment.generation_latency_ms | 情绪分析端到端延迟 | > 15000 (warn), > 25000 (crit) |
| Market | market.news.dedup_rate | 新闻去重过滤比例 (per sync) | > 80% (warn，源可能重复推送) |
| Community | community.leaderboard.latency_ms | Leaderboard API 计时 | > 300ms (warn), > 1000ms (crit) |
| Community | community.clone.compensation_triggered | 克隆事务补偿触发计数 | > 0 (warn) |
| Community | community.report.storm_detected | 举报风暴检测触发计数 | > 0 (warn，需人工审核) |
| Community | community.reconciliation.drift_count | 周度一致性校准修正记录数 | > 10 (warn，数据漂移异常) |
| Community | community.ai_review.fallback_rate | AI 内容审核降级率 (7d rolling) | > 20% (warn), > 50% (crit) |
| Business | Pending approval count | ExecutionIntent.status=proposed | > 10 / user (warn, 可能通知堆积) |
| Business | Task completion rate | DailyTask stats | < 30% (7d avg, warn) |

#### QA-08-A: 告警规则与升级路径

**告警分级**：

| 级别 | 响应时限 | 通知方式 | 升级条件 |
|------|----------|----------|----------|
| **Critical** | < 5 min | 即时推送（邮件 + Webhook） | 影响用户核心功能（交易、登录、数据一致性） |
| **Warning** | < 30 min | 通知聚合（每 15 min 摘要） | 指标接近阈值或降级运行中 |
| **Info** | 下次工作时段 | Dashboard 可视化 | 趋势偏移、容量预警 |

**告警规则表**：

| 规则 ID | 指标 | 条件 | 级别 | 响应动作 |
|---------|------|------|------|----------|
| ALERT-001 | API error rate (5min) | > 15% | Critical | 检查部署 → 考虑回滚 |
| ALERT-002 | API error rate (5min) | > 5% | Warning | 检查日志定位错误源 |
| ALERT-003 | Circuit breaker open | 任何一个 | Critical | 检查外部服务状态 → 手动恢复 |
| ALERT-004 | AI failure rate (1h) | > 25% | Critical | 检查 provider 状态 → 切换 fallback |
| ALERT-005 | AI failure rate (1h) | > 10% | Warning | 监控趋势 → 准备切换 |
| ALERT-006 | Audit write failure | > 0 | Warning | 检查 DB 连接 → fallback 队列 |
| ALERT-007 | Token daily budget | > 95% | Critical | 自动降级 → 关闭非核心 AI 功能 |
| ALERT-008 | Token daily budget | > 80% | Warning | 通知 → 评估消耗模式 |
| ALERT-009 | DB connection pool | > 80% 使用率 | Warning | 检查慢查询 → 扩容连接池 |
| ALERT-010 | API p95 latency | > 2s | Warning | 检查慢端点 → 优化 |
| ALERT-011 | Frontend LCP | > 5s (SSG) / > 6s (SSR) | Critical | 检查 CDN + bundle size |
| ALERT-012 | Report stale job | > 0 recovered | Warning | 检查 sweeper 日志 → 排查卡住原因 |
| ALERT-013 | Market data staleness | > 240 min | Critical | 检查数据源健康 → 手动 sync |
| ALERT-014 | Community report storm | detected | Warning | 人工审核举报内容 |

**升级路径**：
```
Level 1: 自动化（告警触发 → Dashboard 标记 → 自动恢复尝试）
  ↓ 5 min 未恢复
Level 2: 开发者介入（通知 on-call → 手动诊断 + 修复）
  ↓ 30 min 未恢复
Level 3: 团队升级（多人协作 → 考虑回滚或降级运行）
  ↓ 1 hour 未恢复
Level 4: 紧急决策（产品 + 工程 → 决定停机修复或降级公告）
```

#### QA-08-L: 日志策略

| 日志类别 | 格式 | 保留期 | 存储 |
|----------|------|--------|------|
| 应用日志 (request/response) | 结构化 JSON | 90 天 | Cloudflare Workers Logs |
| 审计日志 (AuditEvent) | 结构化 JSON | 2 年 | Neon PostgreSQL (append-only) |
| AI 调用日志 (AIRun) | 结构化 JSON | 1 年 | Neon PostgreSQL |
| 外部 API 日志 (Connector) | 结构化 JSON | 90 天 | Cloudflare Workers Logs |
| 前端错误日志 | 结构化 JSON | 30 天 | Cloudflare Analytics |
| 系统指标 (metrics) | 时序数据 | 1 年 | Cloudflare Analytics Engine |

**日志级别规范**：

| 级别 | 用途 | 示例 |
|------|------|------|
| ERROR | 需要介入的异常 | DB 连接失败、外部 API 5xx、数据一致性异常 |
| WARN | 可自愈但需关注 | 重试成功、fallback 触发、接近阈值 |
| INFO | 关键业务操作 | 用户登录、策略生成完成、订单提交 |
| DEBUG | 开发调试（生产默认关闭） | SQL 查询、AI prompt 组装、缓存命中/未命中 |

**结构化日志格式**：
```json
{
  "timestamp": "ISO8601",
  "level": "info|warn|error|debug",
  "trace_id": "uuid",
  "user_id": "uuid|system",
  "module": "strategy|task|portfolio|...",
  "action": "generateStrategy|updateTask|...",
  "duration_ms": 123,
  "metadata": {}
}
```

#### QA-08-P: Observability 三支柱

| 支柱 | 实现方式 |
|------|----------|
| Logging | 结构化 JSON 日志, trace_id 关联 |
| Metrics | 关键指标采集 + 阈值告警 (AlertRule) |
| Tracing | X-Trace-Id → AsyncLocalStorage → DomainEvent → AIRun → AuditEvent |

---

## 4. 详细定义 — P2 质量属性

### QA-09: Scalability（可伸缩性）

| ID | Scenario | 目标 |
|----|----------|------|
| QA-09-S01 | 用户数从 100 → 10,000 | API 层水平扩展 (Cloudflare Containers), 数据库读写分离待 ADR |
| QA-09-S02 | 社区策略从 100 → 100,000 | 排行榜预计算 + 缓存, 分页查询 |
| QA-09-S03 | AI 调用量 * 10 | Provider 负载均衡 + rate limit 管理 |

**当前定位**：v3 初期为小规模运营（< 1,000 用户），不做极端高并发设计。架构预留伸缩点但不提前实现。

---

### QA-10: Deployability（可部署性）

| ID | Scenario | 目标 |
|----|----------|------|
| QA-10-S01 | 代码合并到 main | CI < 10 min (typecheck + test + build) |
| QA-10-S02 | 推送到生产 | 零停机部署 (Cloudflare Pages atomic deploy) |
| QA-10-S03 | 回滚 | Cloudflare Pages 内置 instant rollback |
| QA-10-S04 | schema 变更 | generate:types → 编译器检查 → 全自动 |

---

### QA-11: Cost Efficiency（成本效率）

| 成本项 | 控制策略 |
|--------|----------|
| AI Token 消耗 | 按 use_case 追踪, 设每日/每月上限, 短 prompt 优先 |
| LLM API 调用次数 | 缓存 market.interpret 结果 (TTL), 避免重复生成 |
| 带宽 | Cloudflare CDN 边缘缓存 SSG, 只 SSR 必要页面 |
| 数据库存储 | AuditEvent 2年保留 → 冷归档, 临时数据定期清理 |

---

### QA-12: Accessibility（无障碍）

| 标准 | 要求 |
|------|------|
| WCAG 2.1 AA | 所有交互组件符合 |
| 键盘导航 | 所有功能可键盘完成 |
| 屏幕阅读器 | ARIA labels 覆盖所有交互元素 |
| 色彩对比 | 文字与背景对比度 ≥ 4.5:1 |

---

## 5. 质量属性 → 架构策略映射

| Quality Attribute | 关键架构策略 | 实现文档 |
|-------------------|-------------|----------|
| Performance | Astro Islands (partial hydration), SSG/SSR 混合, 异步审计写入 | ADR-001, M-01 spec |
| Reliability | Retry + Circuit Breaker + Fallback Chain, 幂等性 | CC-10, CC-04 |
| Security | JWT + user_id 隔离 + Human-in-Loop + credentials_ref | M-02 spec, CC-08 |
| Auditability | AuditEvent (append-only) + trace_id + immutable versions | M-11 spec, CC-03 |
| Modifiability | Bounded Contexts + Provider Adapter + Contract-first + 依赖方向约束 | CC-04, ADR-002, ADR-003 |
| Testability | DI + Schema validation + Mock adapters + packages/testing | 各 Module Spec |
| Usability | 3-step max, onboarding in single session, responsive | M-01 spec |
| Observability | Structured logging + metrics + trace_id 三支柱 | M-11 spec, CC-10 |
| Scalability | Cloudflare edge + precomputed projections + 读写分离(预留) | ADR-001 |
| Deployability | pnpm monorepo + turbo + Cloudflare atomic deploy | ADR-001 |
| Cost Efficiency | Token tracking per use_case + CDN caching + retention policy | M-08 spec, M-11 spec |
| Accessibility | WCAG 2.1 AA + ARIA + keyboard nav | M-01 spec |

---

## 6. 验证检查清单

在架构评审或 Milestone 验收时，使用此清单：

### P0 必须通过

- [ ] QA-01: 所有 API p95 < 200ms (非 AI), AI < 15s
- [ ] QA-02: 所有外部 API 有 retry + fallback, idempotency_key 去重生效
- [ ] QA-02-SLA: 月度可用性 ≥ 99.5%, MTTR < 30min
- [ ] QA-02-DR: 季度 DB 恢复演练已执行并记录
- [ ] QA-03: user_id 隔离 100% 覆盖, Approve 仅 user actor
- [ ] QA-04: 所有 Command 产生 AuditEvent, trace_id 贯穿

### P1 应当通过

- [ ] QA-05: 新增 LLM provider / connector 不改业务模块
- [ ] QA-06: 模块可独立测试, CI < 10 min
- [ ] QA-07: Onboarding 一次 session 完成
- [ ] QA-08: 所有告警指标有采集 + 阈值配置
- [ ] QA-08-A: 14 条告警规则已配置，升级路径文档化
- [ ] QA-08-L: 结构化 JSON 日志 + trace_id 关联已实现

### P2 建议通过

- [ ] QA-09: API 可水平扩展
- [ ] QA-10: 零停机部署
- [ ] QA-11: Token 消耗按 use_case 可追踪
- [ ] QA-12: WCAG 2.1 AA
