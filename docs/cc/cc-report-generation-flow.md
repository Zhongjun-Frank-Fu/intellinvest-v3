# CC-07: Report Generation Flow

> **关联文档**: [Charter §5.3](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [M-07 Reporting](../modules/module-reporting.md) · [M-03 Strategy](../modules/module-strategy.md) · [M-04 Task](../modules/module-tactic-task.md) · [M-05 Portfolio](../modules/module-portfolio-execution.md) · [M-06 Market](../modules/module-market-intelligence.md) · [M-08 AI Orchestration](../modules/module-ai-orchestration.md) · [CC-05 AI Orchestration Flow](cc-ai-orchestration-flow.md) · [Alignment Analysis](../quality/MODULE_CC_ALIGNMENT_ANALYSIS.md)

> 本文档定义报告生成的端到端流程，包括数据聚合、AI 生成、版本化管理与调度策略。

---

## 1. 流程总览

```
Trigger (Scheduler / User)
    │
    ▼
┌─────────────────────────────────────────────────┐
│  Phase 1: 数据聚合                               │
│  Reporting Module 从各模块收集输入                │
│                                                   │
│  ├─ Portfolio Module → 持仓、P&L、交易历史       │
│  ├─ Task Module     → 任务完成率、偏差数据       │
│  ├─ Market Intel.   → 市场快照、情绪数据         │
│  ├─ Strategy Module → 策略版本（当前 + 历史）    │
│  └─ Previous Report → 上期对比基准               │
└─────────────────────┬───────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────┐
│  Phase 2: 输入快照                               │
│  保存所有输入数据的不可变快照                     │
│  (ReportVersion.input_snapshot)                   │
└─────────────────────┬───────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────┐
│  Phase 3: AI 报告生成                            │
│  调用 AI Orchestrator (report.generate)           │
│  生成分析、解释、建议                             │
└─────────────────────┬───────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────┐
│  Phase 4: 版本化存储                             │
│  创建 Report + ReportVersion (immutable)         │
│  emit: report.version.generated                   │
└─────────────────────┬───────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────┐
│  Phase 5: 通知与展示                             │
│  通知用户 → Web App 展示报告                     │
└─────────────────────────────────────────────────┘
```

---

## 2. 触发机制

### 2.1 自动调度

| 报告类型   | 调度频率           | 触发时间                | 前置条件               |
| ---------- | ------------------ | ----------------------- | ---------------------- |
| 日报       | 每个交易日         | 收盘后 1h（US: 5pm ET） | 当日有持仓或任务活动   |
| 周报       | 每周一次           | 每周一 AM               | 本周有任何活动         |
| 月报       | 每月一次           | 每月 1 日 AM            | 本月有任何活动         |

#### 调度身份（QS-07）

Scheduler 触发的报告生成，`actor_id` 固定为 `"system:scheduler"`，区别于用户手动触发的 `user_id`。

```typescript
// Scheduler 触发时的 trace_meta
{
  trace_id: generateUUID(),
  actor_id: "system:scheduler",     // 非用户触发
  actor_type: "system",
  source_module: "reporting",
  trigger: "scheduled"              // 区分 "manual" | "scheduled"
}
```

#### 调度可靠性（QS-05）

> **问题**：Cron 平台故障（如 Cloudflare Cron Triggers 丢失触发）会导致报告静默丢失，用户无感知。

**Catch-up 机制**：

```
应用启动时 / 每日健康检查（每 6h 运行一次）
    │
    ├─ 对每个活跃用户，检查：
    │   ├─ 日报：上一个交易日是否有 Report (type=daily)?
    │   ├─ 周报：上一周期是否有 Report (type=weekly)?
    │   └─ 月报：上一周期是否有 Report (type=monthly)?
    │
    ├─ 若缺失：
    │   ├─ 触发 generateReport (actor_id: "system:catch-up")
    │   └─ 记录 AuditEvent { action: 'missed_report_catch_up' }
    │
    └─ 若存在：跳过

Scheduler 健康指标:
    ├─ scheduler.last_trigger_at (按 report_type)
    ├─ scheduler.missed_count (滚动 7 天)
    └─ 告警: missed_count > 0 → warn
```

### 2.2 手动触发

```
User (via Web App)
    │
    │ generateReport { report_type, period_start, period_end }
    ▼
Reporting Module
    │
    ├─ 去重检查（QS-03）：
    │   │ 查询 Report WHERE user_id AND report_type AND period
    │   │                 AND status = 'generating'
    │   ├─ 存在 → 返回已有 { report_id, status: "generating" }
    │   │         （复用进行中的生成任务，不创建新 Report）
    │   └─ 不存在 → 继续
    │
    ├─ 校验：period 内是否有足够数据
    │   ├─ 不足 → 返回 E3040 (insufficient data)
    │   └─ 足够 → 继续
    │
    ├─ 立即返回 { report_id, status: "generating" }
    │   （非阻塞：客户端通过轮询获取进度和结果）
    │
    └─ 后台进入 Phase 1
```

> **去重语义（QS-03）**：同一用户对同一 `(report_type, period_start, period_end)` 的并发请求（如 Scheduler 触发 + 用户手动触发同时发生），若已有 `status=generating` 的 Report，直接返回该 report_id，不创建新的重复 Report。若已有 `status=ready` 的 Report，则执行 `regenerateReport` 语义（创建新 ReportVersion）。

> **Chat 与报告生成的关系（D-01/D-04/D-05）**：Chat AI **不直接触发** `generateReport`。报告生成是异步操作（≤30s，Async Job + Polling），与 Chat ActionCard 的同步确认模式不兼容。Chat 的报告相关交互路径为：
> 1. 用户在 Chat 中询问报告相关问题 → AI 回复中包含 `navigate` action（`path: "/reports/latest"` 或 `"/reports"`）→ 用户跳转至报告页面后通过 Web App UI 触发生成。
> 2. `report.version.generated` / `report.generation.failed` 事件由 Web App (Dashboard) 消费并通知用户，Chat 不订阅报告事件。
>
> 此设计确保：(a) 报告生成的进度展示由报告页面（轮询模式）统一处理；(b) 避免在 Chat UI 中引入与 SSE streaming 不一致的异步轮询模式。

### 2.4 客户端交互模式

> 报告生成端到端耗时 < 30s（见 §10），超出客户端默认 HTTP 超时。采用 Async Job + Polling 模式（见 CC-04 §1.4）。

```
Client                          API
  │                               │
  │ POST /api/reports/generate    │
  ├──────────────────────────────►│
  │                               │── 创建 Report (status=generating)
  │◄──────────────────────────────┤
  │ { report_id, status }         │── 后台启动 Phase 1-4
  │                               │
  │ GET /api/reports/{id}/status  │
  ├──────────────────────────────►│ (每 3s 轮询)
  │◄──────────────────────────────┤
  │ { status: "generating",       │
  │   progress: 40 }             │
  │                               │
  │ GET /api/reports/{id}/status  │
  ├──────────────────────────────►│
  │◄──────────────────────────────┤
  │ { status: "ready" }          │
  │                               │
  │ GET /api/reports/{id}         │
  ├──────────────────────────────►│
  │◄──────────────────────────────┤
  │ Report + ReportVersion        │
  │                               │
```

### 2.3 重新生成

```
User
    │
    │ regenerateReport { report_id }
    ▼
Reporting Module
    │
    ├─ 查找 Report
    ├─ 重新执行 Phase 1-4（重新收集当前数据）
    ├─ 创建新 ReportVersion (version + 1)
    │   旧 version 保留不变
    │   emit: report.version.generated
    └─ 返回新版本
```

> **重新生成语义**：`regenerateReport` 始终**重新收集最新数据**（Phase 1），而非复用原 `input_snapshot`。这意味着若原报告周期为上月，重新生成时 Portfolio 数据可能因新交易而变化——这是预期行为，因为用户选择"重新生成"的意图通常是获取更准确或修正后的分析。原 `input_snapshot` 保留在旧 `ReportVersion` 中，可通过 `getReportVersion` 查阅原始数据对比。

---

## 3. Phase 1: 数据聚合（详细）

### 3.1 数据收集矩阵

> **多 Portfolio 聚合**：用户可能拥有多个 Portfolio。Phase 1 首先调用 `listPortfolios(user_id)` 获取所有 active Portfolio，再逐个查询 Summary/PnL/Orders 后在 M-07 内聚合。

#### 3.1.1 并行化策略（QS-01）

Phase 1 涉及 3N+9 次查询（N = Portfolio 数量），必须并行化以满足 5s 预算。

```
Phase 1 并行化执行模型:

Group A — Portfolio 相关（依赖 listPortfolios 返回）:
  listPortfolios(user_id)
    │
    ▼ (获取 portfolio_ids[])
  Promise.allSettled([
    ...portfolio_ids.map(id => getPortfolioSummary(id)),
    ...portfolio_ids.map(id => getPortfolioPnL(id, start, end)),
    ...portfolio_ids.map(id => getOrderHistory(id, range)),
  ])
  每个子查询独立超时: 3s

Group B — 非 Portfolio 相关（与 Group A 并行启动）:
  Promise.allSettled([
    getTaskCompletionStats(user_id, period),        // 超时 3s
    getDailyTasksRange(user_id, start, end),        // 超时 3s
    getTaskDeviations(user_id, start, end),          // 超时 3s
    getSnapshotRange(start, end),                    // 超时 3s
    getLatestSentiment(),                             // 超时 2s
    getStrategy(strategy_id),                         // 超时 2s
    getStrategyHistory(strategy_id),                  // 超时 2s
    getLatestReport(user_id, type),                   // 超时 2s
  ])

整体 Phase 1 超时: 4s hard limit（预留 1s 给聚合逻辑）
```

**超时处理**：使用 `Promise.allSettled`（非 `Promise.all`）确保部分查询失败不阻断整体流程。超时或失败的数据源按 §3.1.2 MVD 规则降级处理。

#### 3.1.2 最低可行数据集（MVD, Minimum Viable Dataset）（QS-02）

| 数据源 | 必需/可选 | 降级策略 |
|--------|-----------|----------|
| Portfolio Summary | **必需** | 无 Portfolio 数据 → 中止生成（E3040） |
| Portfolio PnL | **必需** | 查询失败 → 使用缓存（< 4h）→ 无缓存则中止 |
| Order History | 可选 | 失败 → `orders: []`，报告标记 "交易数据不完整" |
| Task Completion Stats | 可选 | 失败 → `tasks.total: 0, completion_rate: null`，跳过任务分析 |
| Daily Tasks Range | 可选 | 失败 → `tasks.deviations: []` |
| Task Deviations | 可选 | 失败 → `tasks.deviations: []` |
| Market Snapshots | 可选 | 失败 → 使用缓存快照 + `market.degraded: true` |
| Market Sentiment | 可选 | 失败 → `sentiment: null, sentiment_stale: true` |
| Strategy (当前) | **必需** | 无策略 → 中止生成（E3040） |
| Strategy History | 可选 | 失败 → `version_changes: null` |
| Previous Report | 可选 | 失败 → `previous_report: null`（无环比数据） |

> **MVD 规则**：Portfolio Summary + Portfolio PnL + Strategy（当前）为必需数据。三者中任一不可获取，则中止报告生成并返回 E3040。其余数据源失败时降级处理，AI 生成时在 prompt 中注明哪些数据不完整。

| 数据源             | 查询接口                              | 获取数据                       |
| ------------------ | ------------------------------------- | ------------------------------ |
| Portfolio Module   | `listPortfolios(user_id)`             | 所有活跃 Portfolio ID 列表     |
| Portfolio Module   | `getPortfolioSummary(portfolio_id)`   | 持仓明细、总市值               |
| Portfolio Module   | `getOrderHistory(portfolio_id, range)`| 期间交易记录                   |
| Portfolio Module   | `getPortfolioPnL(portfolio_id, period_start, period_end)` | 期间盈亏（total_return, realized/unrealized PnL）|
| Task Module        | `getTaskCompletionStats(user_id, period)` | 完成率统计                 |
| Task Module        | `getDailyTasksRange(user_id, start, end)` | 每日任务详情              |
| Task Module        | `getTaskDeviations(user_id, period_start, period_end)` | 执行偏差列表（TaskDeviation[]） |
| Market Intelligence| `getSnapshotRange(start, end)`        | 期间市场状态                   |
| Market Intelligence| `getLatestSentiment()`                | 最新市场情绪                   |
| Strategy Module    | `getStrategy(strategy_id)`            | 当前策略及当前版本             |
| Strategy Module    | `getStrategyHistory(strategy_id)`     | 策略版本变更历史（StrategyVersion[]）|
| Reporting Module   | `getLatestReport(user_id, type)`      | 上期报告（对比用）             |

> **指数期间收益率计算**（IA-03）：`market.period_return.sp500/nasdaq` 由 M-07 在聚合阶段自行计算——从 `getSnapshotRange` 返回的快照序列中取首尾交易日的指数价格，计算 `(end_price - start_price) / start_price`。M-06 不提供预计算的期间收益率接口。
>
> **策略变更次数**（IA-04）：`strategy.version_changes` 由 M-07 调用 `getStrategyHistory(strategy_id)` 获取 `StrategyVersion[]`，过滤 `created_at` 在 period 范围内的版本后取 `count` 即得。
>
> **Stale 数据处理**（IA-09）：自动调度日报在收盘后 1h 生成，此时市场数据可能处于 Off-hours 低频刷新阶段。若 `getLatestSentiment()` 返回的 `is_stale = true`，M-07 在 ReportInput 中标记 `market.sentiment_stale = true`，AI 生成时可在 market_context 中注明"情绪数据截至 X 时间，仅供参考"。不阻断报告生成。

### 3.2 聚合后的 ReportInput 结构

```typescript
interface ReportInput {
  user_id: string;
  report_type: 'daily' | 'weekly' | 'monthly';
  period: {
    start: string;  // ISO date
    end: string;
  };

  portfolio: {
    summary: PortfolioSummary;
    positions: Position[];
    pnl: {
      total_return: string;        // decimal string
      total_return_pct: string;
      realized_pnl: string;
      unrealized_pnl: string;
    };
    orders: OrderHistoryEntry[];
  };

  tasks: {
    total: number;
    completed: number;
    skipped: number;
    deferred: number;
    completion_rate: number;       // 0.0 - 1.0
    deviations: TaskDeviation[];   // 偏差列表
  };

  market: {
    snapshots: MarketSnapshot[];
    sentiment: SentimentSnapshot;
    sentiment_stale: boolean;      // true = sentiment 数据超过刷新阈值
    period_return: {
      sp500: string;               // 由 M-07 从快照首尾计算
      nasdaq: string;              // 由 M-07 从快照首尾计算
    };
  };

  strategy: {
    current_version: StrategyVersion;
    version_changes: number;       // 期间变更次数
  };

  previous_report?: {
    period_return: string;
    completion_rate: number;
  };
}
```

---

## 4. Phase 2: 输入快照

```
ReportInput 数据聚合完成
    │
    ▼
序列化为 JSON → 存储为 input_snapshot
    │
    ├─ 不可变：快照一旦创建不可修改
    ├─ 可追溯：未来可以从快照重建报告
    └─ 与 ReportVersion 一一对应
```

---

## 5. Phase 3: AI 报告生成

### 5.1 AI 请求

```
Reporting Module
    │
    │ AIRequest {
    │   use_case: "report.generate",
    │   context: ReportInput,
    │   trace_meta: { trace_id, actor_id, source_module: "reporting" }
    │ }
    │
    ▼
AI Orchestrator
    │
    ├─ 使用 "report-generate" prompt
    ├─ 输出 schema: ai-response-report.schema.json
    │
    ▼
AIResponse<ReportContent>
```

### 5.2 AI 输出结构

```typescript
interface ReportContent {
  summary: string;                  // 概览摘要
  performance_analysis: {
    portfolio_return: string;       // 收益率分析
    benchmark_comparison: string;   // 对标比较
    top_performers: string[];       // 表现最好的持仓
    underperformers: string[];      // 表现最差的持仓
  };
  task_analysis: {
    execution_summary: string;      // 执行总结
    completion_assessment: string;  // 完成率评估
    deviation_analysis: string;     // 偏差分析
  };
  market_context: {
    market_summary: string;         // 市场概况
    sentiment_assessment: string;   // 情绪评估
    key_events: string[];           // 关键事件
  };
  recommendations: {
    strategy_adjustments: string[]; // 策略调优建议
    task_improvements: string[];    // 任务改进建议
    risk_alerts: string[];          // 风险提醒
  };
  metrics: {
    overall_score: number;          // 综合评分 0-100
    discipline_score: number;       // 纪律性评分
    performance_score: number;      // 业绩评分
  };
}
```

### 5.3 AI 失败 Fallback

```
AI 生成失败
    │
    ├─ 重试 (max 2)
    │   ├─ 成功 → 正常流程
    │   └─ 失败 → 继续
    │
    ├─ Fallback: 生成 rule-based 基础报告
    │   │
    │   ├─ 使用模板填充数值数据
    │   ├─ summary = "本期收益率 X%，任务完成率 Y%"
    │   ├─ recommendations = []  (无 AI 建议)
    │   └─ 标记 report.ai_generated = false
    │
    └─ emit: report.generation.failed (如完全失败)
```

---

## 6. Phase 4: 版本化存储

```
ReportContent 生成完成
    │
    ▼
创建/更新 Report 记录
    │
    ├─ 首次：创建 Report { type, period, status: "ready" }
    │
    └─ 重新生成：Report 已存在，更新 status
    │
    ▼
创建 ReportVersion (immutable)
    │
    ├─ version_number:  递增
    ├─ content:         ReportContent (JSON)
    ├─ input_snapshot:  ReportInput (JSON)
    ├─ ai_run_id:       关联 AI 调用
    ├─ ai_generated:    true/false
    ├─ created_at:      ISO8601
    │
    ├─ emit: report.version.generated
    │
    └─ 旧版本保留不变，可查阅对比
```

---

## 7. Phase 5: 通知与展示

### 7.1 成功通知

```
report.version.generated 事件
    │
    ├──> Web App: 在 Dashboard 显示报告就绪提示
    │
    ├──> (可选) Connector Hub: 发送邮件通知用户
    │
    └──> Audit & Ops: 记录审计事件
```

### 7.2 失败通知（QS-10）

> **问题**：`report.generation.failed` 事件原仅消费方为 Audit & Ops（告警追踪），用户不会收到通知。如果用户已导航离开页面，轮询中断，则用户完全无感知报告失败。

```
report.generation.failed 事件
    │
    ├──> Audit & Ops: 记录审计事件 + 运维告警
    │
    ├──> Web App: 在 Dashboard 显示生成失败提示
    │    （用户下次访问 Dashboard 时展示 banner，
    │      含"重新生成"按钮 → regenerateReport）
    │
    └──> (可选) Connector Hub: 发送失败通知
         （仅当 Scheduler 触发的报告失败时，因用户未主动等待）
         通知内容: "您的 {report_type} 报告生成失败，请手动重试。"
```

> **用户体验**：手动触发的报告失败，客户端轮询会直接获取到 `status=failed`，用户在当前页面即可看到错误并重试。Scheduler 触发的报告失败时，用户可能不在线，需通过 Connector Hub（邮件/推送）通知。

---

## 8. 报告类型差异

| 维度           | 日报                   | 周报                   | 月报                   |
| -------------- | ---------------------- | ---------------------- | ---------------------- |
| 数据范围       | 当日                   | 过去 7 天              | 过去 30 天             |
| 重点内容       | 任务完成情况、市场变动 | 周期表现、趋势分析     | 全面复盘、策略评估     |
| AI 生成深度    | 简要                   | 中等                   | 详细                   |
| 推荐建议       | 明日关注点             | 下周调整建议           | 策略调优建议           |
| 对标比较       | 无                     | 简要                   | 详细（含基准对比）     |
| 预计 AI tokens | ~1000                  | ~2000                  | ~4000                  |

### 8.1 新增报告类型扩展清单（QS-09）

> 当需要新增报告类型（如季报 `quarterly`）时，按以下清单逐项完成：

| # | 变更项 | 文件/位置 | 说明 |
|---|--------|-----------|------|
| 1 | 类型枚举 | `ReportInput.report_type` union type | 新增 `'quarterly'` |
| 2 | 调度配置 | CC-07 §2.1 调度表 | 新增调度频率和触发时间 |
| 3 | 数据范围 | CC-07 §8 报告类型差异表 | 新增一列，定义数据范围和 AI 深度 |
| 4 | Prompt 注册 | Prompt Registry `report-generate` | 新增或复用 prompt variant |
| 5 | MVD 规则 | CC-07 §3.1.2 | 确认 MVD 是否因更长周期需调整 |
| 6 | 性能预算 | CC-07 §10 | 评估更大数据量是否超出 timeout |
| 7 | Catch-up | CC-07 §2.1 Catch-up 机制 | 新增周期缺失检测规则 |
| 8 | Schema | `domain/report.schema.json` | `report_type` enum 新增值 |
| 9 | 测试 | E2E test + AI snapshot test | 新增报告类型的集成测试 |
| 10 | 文档 | M-07, CC-07 | 更新相关文档 |

---

## 9. 错误处理

| 异常场景                     | 处理策略                                 |
| ---------------------------- | ---------------------------------------- |
| Portfolio 查询失败           | 重试 → 使用最近缓存数据（见 §3.1.2 MVD） |
| Task 查询失败                | 重试 → 标记 "任务数据不完整"（可选数据源降级） |
| Market 查询失败              | 重试 → 使用最近缓存数据（可选数据源降级） |
| 数据不足（无持仓/无任务）   | 生成 minimal 报告或跳过                  |
| AI 生成超时                  | 重试 → fallback 模板报告                |
| AI 输出 schema 不合规        | 尝试修复 → fallback 模板报告            |
| 重复生成同一周期（generating）| 返回已有 report_id（去重，见 §2.2）     |
| 重复生成同一周期（ready）    | 创建新 ReportVersion，不影响旧版本      |
| Report 状态异常              | 重置为 generating → 重试                |

### 9.1 卡住任务恢复（QS-04）

> **问题**：若后台生成进程崩溃，Report.status 可能永久停留在 `generating`，无法通过正常流程恢复。

```
定时 Sweeper（每 5 min 运行一次）
    │
    ├─ 查询 Report WHERE status = 'generating'
    │                 AND updated_at < NOW() - 10 min
    │
    ├─ 对每个卡住的 Report:
    │   ├─ 标记 status = 'failed'
    │   ├─ error_code = 'E9041' (stale_job_timeout)
    │   ├─ emit: report.generation.failed
    │   └─ 记录 AuditEvent { action: 'stale_job_recovered' }
    │
    └─ 用户可通过 regenerateReport 手动重试
```

**配置参数**：

| 参数 | 值 | 说明 |
|------|-----|------|
| SWEEPER_INTERVAL | 5 min | Sweeper 运行间隔 |
| STALE_JOB_TTL | 10 min | generating 状态最大存活时间 |

> **注意**：端到端生成正常耗时 < 30s，10 min TTL 预留了充足缓冲，避免误杀正在运行的正常任务。

---

## 10. 性能约束

| 指标                       | 目标                     | 备注                     |
| -------------------------- | ------------------------ | ------------------------ |
| Phase 1: 数据聚合          | < 4s                     | 含并行查询 + 聚合逻辑    |
| Phase 2: 输入快照          | < 0.5s                   | JSON 序列化 + 写入       |
| Phase 3: AI 生成           | < 24s                    | 含重试（最多 2 次）      |
| Phase 4: 版本化存储        | < 0.5s                   | DB 写入                  |
| 端到端生成耗时             | < 30s                    | Phase 1-4 总和 + 缓冲    |
| 报告查询延迟               | < 100ms p95              |                          |
| 并发生成能力               | 每用户串行，跨用户并行   |                          |

> **Timeout Budget 分配（QS-01）**：4s + 0.5s + 24s + 0.5s = 29s，保留 1s 缓冲用于事件发布和日志写入。各阶段设独立 hard timeout，超时直接失败进入错误处理（不等待其他阶段）。

#### 10.1 全局超时协调

```typescript
// Phase 级别的 timeout 协调
const PHASE_TIMEOUTS = {
  PHASE_1_DATA_AGGREGATION: 4_000,   // 4s
  PHASE_2_INPUT_SNAPSHOT:    500,     // 0.5s
  PHASE_3_AI_GENERATION:  24_000,    // 24s
  PHASE_4_VERSIONED_STORE:   500,    // 0.5s
  GLOBAL_HARD_LIMIT:      30_000,    // 30s (安全阀)
} as const;

// 全局 AbortController：无论当前在哪个 Phase，到 30s 一律中止
```

---

## 11. Recommendation → Action 闭环

> 报告的核心价值在于驱动用户行动。将 AI 建议转化为可执行操作，闭合"复盘→行动"循环。
>
> **前端消费**: M-01 §28（RecommendationList 组件、Action 行为映射）。**空状态**: 无报告时的 CTA 导流见 M-01 §29.1。

### 11.1 Actionable Recommendation 扩展

扩展 §5.2 `ReportContent.recommendations`，AI 可为每条建议生成可选的 action 元数据：

```typescript
interface ActionableRecommendation {
  text: string;                    // 建议文案（AI 生成）
  action?: {
    action_type: "strategy_revise" | "rebalance" | "pause_strategy" | "navigate";
    label: string;                 // 按钮文案
    payload: Record<string, unknown>;
    severity: "info" | "warning";
  };
}

// ReportContent.recommendations 更新为：
interface ReportRecommendations {
  strategy_adjustments: ActionableRecommendation[];
  task_improvements: ActionableRecommendation[];
  risk_alerts: ActionableRecommendation[];
}
```

### 11.2 Action 类型语义

| action_type | 语义 | 前端行为 | 安全约束 |
|-------------|------|---------|---------|
| `strategy_revise` | 建议修改策略配置 | 跳转 Strategy Workspace + 预填修订建议（M-01 §27） | 仅预填，不自动修订 |
| `rebalance` | 建议调整持仓 | 确认对话框 → `proposeExecution` → CC-08 审批流 | Human-in-the-Loop 审批 |
| `pause_strategy` | 建议暂停策略 | 确认对话框 → `pauseStrategy` | 用户确认后执行 |
| `navigate` | 引导查看更多信息 | 客户端路由跳转 | 无（只读操作） |

### 11.3 AI Prompt 指令

`report.generate` PromptSpec 输出 schema 扩展：

```
指令：
  "For each recommendation, if it maps to a concrete user action
   (revise strategy allocation, rebalance a position, pause/adjust strategy),
   include an 'action' object with action_type and a short label.
   Only attach actions to specific, quantifiable recommendations —
   generic advice (e.g. 'maintain discipline') should NOT have actions."
```

### 11.4 向后兼容

- 旧版报告的 `recommendations` 仍为 `string[]` 格式，前端降级为纯文本展示（无 action 按钮）
- 新版报告使用 `ActionableRecommendation[]`，前端检测 `typeof item === 'string'` 或 `item.text` 区分

> **前端组件**：RecommendationList 的详细交互规范见 M-01 §28。
