# IntelliInvestment v3 — Open Questions Registry

> 统一追踪所有文档中的 Open Questions。每条 OQ 在源文档中定义，本表提供跨文档视图。

### 关联文档

| 文档 | 路径 |
|------|------|
| CC-11 Chat Intent Routing | [cc/cc-chat-intent-routing.md](cc/cc-chat-intent-routing.md) |
| CC-12 Chat Risk Evaluation | [cc/cc-chat-risk-evaluation.md](cc/cc-chat-risk-evaluation.md) |
| CC-13 Chat Structured Output | [cc/cc-chat-structured-output.md](cc/cc-chat-structured-output.md) |
| CC-14 Notification Strategy | [cc/cc-notification-strategy.md](cc/cc-notification-strategy.md) |
| CC-15 Chat Emotion Adaptive | [cc/cc-chat-emotion-adaptive.md](cc/cc-chat-emotion-adaptive.md) |
| CC-16 Community ML Ranking | [cc/cc-community-ml-ranking.md](cc/cc-community-ml-ranking.md) |
| CC-17 User Memory RAG | [cc/cc-user-memory-rag.md](cc/cc-user-memory-rag.md) |
| ADR-006 Prompt Evaluation | [adr/ADR-006-prompt-evaluation.md](adr/ADR-006-prompt-evaluation.md) |
| ADR-007 AI Streaming | [adr/ADR-007-ai-streaming.md](adr/ADR-007-ai-streaming.md) |
| ADR-008 Token Budget | [adr/ADR-008-token-budget.md](adr/ADR-008-token-budget.md) |
| CC-18 API Endpoint Registry | [cc/cc-api-endpoint-registry.md](cc/cc-api-endpoint-registry.md) |
| ALLOC-01 Deployment Allocation | [allocation/alloc-deployment.md](allocation/alloc-deployment.md) |

---

## Open Questions（未决）

| OQ-ID | 来源 | 问题 | 当前立场 | 预计评估时间 |
|-------|------|------|----------|-------------|
| OQ-11-01 | CC-11 §11 | D5 帮助知识是否需要 RAG 支持（平台文档量增长后） | v3 使用 PromptSpec 预置文本 | M2+ |
| OQ-11-02 | CC-11 §11 | 是否需要域级别的 Token Budget 分配 | v3 统一使用 chat.respond 预算（1,300 tokens） | M2+ |
| OQ-12-01 | CC-12 §7 | 是否需要持久化 RiskEvaluation 用于历史审计 | v3 不持久化（仅存在于 chat_messages AI 回复中） | M2+ |
| OQ-13-01 | CC-13 §12 | 是否需要域级别的 Markdown 模板校验 | v3 不校验 Markdown 格式（只校验 ChatResponse schema） | M2+ |
| OQ-14-01 | CC-14 §10 | 通知路由引擎是否需要独立持久化队列（Redis Queue）还是 in-process EventEmitter 足够 | v3 使用 in-process EventEmitter；M2+ 评估持久化队列 | M2+ |
| OQ-14-02 | CC-14 §10 | Email digest 是否需要个性化推荐内容（如"本周市场回顾"） | v3 仅汇总事件列表；不包含 AI 生成内容 | M3+ |
| OQ-14-03 | CC-14 §10 | 是否需要支持第三方通知渠道（Slack / Telegram） | v3 不支持；M3+ 通过 M-09 Connector Hub 扩展 | M3+ |
| OQ-06-01 | ADR-006 §8 | 是否需要 A/B 测试框架（同时运行两个 Prompt 版本并比较） | v3 不支持 A/B；灰度发布替代 | M3+ |
| OQ-06-02 | ADR-006 §8 | 评估数据集是否开源或与社区共享 | v3 私有；后续评估 | M3+ |
| OQ-07-01 | ADR-007 §10 | 是否需要支持客户端"继续生成"（resume interrupted stream） | v3 不支持；断连后需重新请求 | M3+ |
| OQ-07-02 | ADR-007 §10 | Streaming lock 是否需要持久化（Redis）还是 in-memory 足够 | v3 单实例 in-memory；多实例部署时需 Redis | M2+ |
| OQ-08-01 | ADR-008 §9 | 是否需要按用户等级分配不同 Token 预算 | v3 统一额度；后续可引入 tier 机制 | M3+ |
| OQ-08-02 | ADR-008 §9 | Provider 定价变动时是否自动调整成本估算 | v3 手动维护 pricing table；后续评估 API 获取 | M2+ |
| OQ-08-03 | ADR-008 §9 | 并发请求的 Token Budget 扣减竞态处理 | v3 允许略微超额（eventual consistency）；多实例部署时需原子操作 | M2+ |
| OQ-15-01 | CC-15 §10 | 是否需要持久化 EmotionSignal 用于用户情绪趋势分析 | v3 不持久化（仅存在于 ChatResponse.metadata）；后续可从 AIRun 日志提取 | M3+ |
| OQ-15-02 | CC-15 §10 | 是否需要用户可配置情绪敏感度（如关闭冷静期提示） | v3 提供简单开关（Settings → 情绪感知提示 on/off）；不提供粒度控制 | M2+ |
| OQ-15-03 | CC-15 §10 | euphoric 状态下隐藏 trade_propose 是否过于保守 | v3 仅在 intensity=strong 时隐藏；moderate 时保留但附加提示 | M2+ |
| OQ-16-01 | CC-16 §11 | v3 fallback 规则排序中 personalization_boost 的权重（当前 0.3）是否合适 | 0.3 作为初始值，M4+ 通过 A/B test 优化 | M4+ |
| OQ-16-02 | CC-16 §11 | 是否需要实现协同过滤（"相似用户也喜欢"） | v3 不实现；M4+ 评估数据量是否足够 | M4+ |
| OQ-16-03 | CC-16 §11 | UserBehaviorEvent 是否需要更细粒度（如滚动深度、hover 等） | v3 采集基础事件；M4+ 根据模型需要扩展 | M4+ |
| OQ-16-04 | CC-16 §11 | ML 模型的在线推理部署方式（Cloudflare Workers AI vs 外部推理服务） | 待技术评估 | M4 |
| OQ-17-01 | CC-17 §11 | MemoryProfileWorker 与 UserPreferenceWorker 是否可合并为统一的用户画像计算管线 | v3 分离（职责不同：CC-16 社区排序 vs CC-17 对话记忆）；M3+ 评估合并 | M3+ |
| OQ-17-02 | CC-17 §11 | pgvector 嵌入维度选择（1536 vs 768 vs 384）及嵌入模型选型 | v3 不实现向量检索；M3+ 根据 Neon pgvector 性能测试决定 | M3+ |
| OQ-17-03 | CC-17 §11 | MemoryEvent 90 天 TTL 是否足够长（用户长期投资行为模式可能需要更长窗口） | 90 天作为初始值；M3+ 根据数据分析调整 | M3+ |
| OQ-17-04 | CC-17 §11 | 是否需要支持用户选择性清除记忆（按类型/时间段）而非全量清除 | v3 仅支持全量清除；M3+ 评估粒度控制 | M3+ |
| OQ-18-01 | CC-18 §8 | 是否需要引入 GraphQL 或字段选择机制减少 overfetching | v3 不支持；M3+ 评估 | M3+ |
| OQ-18-02 | CC-18 §8 | 是否需要 WebSocket 端点用于实时 Portfolio/Market 数据推送 | v3 使用 SSE + polling；M3+ 评估 WebSocket | M3+ |
| OQ-18-03 | CC-18 §8 | OpenAPI spec 是否需要在生产环境暴露（供第三方集成） | v3 仅 dev/staging；M3+ 评估公开 API 计划 | M3+ |
| OQ-18-04 | CC-18 §8 | 是否需要 API Gateway 层统一管理版本路由、限流、认证 | v3 由 Fastify 内置处理；多服务部署时需评估 | M2+ |
| OQ-A1-01 | ALLOC-01 §7/§8 | 是否需要支持多租户/多工作区隔离（数据隔离、配额隔离、计费隔离） | v3 单租户架构；多租户需评估数据库 schema（shared vs isolated）、身份层扩展、配额分配策略 | M5+ |

---

## Resolved Questions（已决）

| OQ-ID | 来源 | 问题 | 决议 |
|-------|------|------|------|
| OQ-12-02 | CC-12 §7 | market_stale 时是否应强制 risk_level=high | 采用 ≥medium 保底策略；避免过度保守 |
| OQ-13-02 | CC-13 §12 | 再生成方案的差异化是否需要显式约束 | 依赖 PromptSpec 指令，不做程序化去重 |
| OQ-13-03 | CC-13 §12 | 调仓涉及 >3 个操作时的交互方案 | AI 列出全部操作，附带前 3 个 trade_propose action + 提示 |

---

## 统计

- **Open**: 30 条（M2+: 10 条，M3+: 15 条，M4+: 4 条，M5+: 1 条）
- **Resolved**: 3 条
- **总计**: 33 条
