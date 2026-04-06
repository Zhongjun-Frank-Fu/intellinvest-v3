# Module: Reporting (M-07)

> **关联文档**: [Charter §12.7](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-07 Report Generation Flow](../cc/cc-report-generation-flow.md) · [CC-05 AI Orchestration Flow](../cc/cc-ai-orchestration-flow.md) · [M-02 Identity](module-identity-access.md) · [M-03 Strategy](module-strategy.md) · [M-04 Task](module-tactic-task.md) · [M-05 Portfolio](module-portfolio-execution.md) · [M-06 Market](module-market-intelligence.md) · [M-08 AI Orchestration](module-ai-orchestration.md)

## 1. Purpose

基于用户的持仓、任务执行、市场状态与策略上下文，生成结构化的定期报告与策略调优建议，使用户能够系统性复盘并优化投资行为。

## 2. Responsibilities

- 定期报告生成调度（日报 / 周报 / 月报）
- 报告数据聚合（从 Portfolio, Task, Market, Strategy 模块收集输入）
- 调用 AI Orchestrator 生成报告内容（分析、解释、建议）
- Report / ReportVersion 的版本化管理（每次生成为新版本）
- 报告输入快照记录（确保可追溯）
- 策略调优建议生成
- 报告就绪通知触发

## 3. Non-Responsibilities

- **不**拥有持仓数据（从 Portfolio Module 读取）
- **不**拥有任务数据（从 Task Module 读取）
- **不**拥有市场数据（从 Market Intelligence 读取）
- **不**拥有策略数据（从 Strategy Module 读取）
- **不**执行策略调优（只生成建议，用户通过 Strategy Module 修改）
- **不**负责报告的 UI 展示（Web Experience 消费 report content）

## 4. Owned Canonical Objects

| Entity         | 描述                       | Schema                          |
| -------------- | -------------------------- | ------------------------------- |
| Report         | 报告容器（类型、周期、状态）| domain/report.schema.json      |
| ReportVersion  | 报告版本（不可变内容快照） | domain/report-version.schema.json |

## 5. Read Models / Projections

| Projection          | 数据来源                    | 消费方               |
| ------------------- | --------------------------- | -------------------- |
| ReportList          | Report (sorted by date)     | Web App              |
| LatestReport        | Report + latest ReportVersion | Dashboard          |
| PerformanceTrend    | ReportVersion 跨期对比      | Dashboard (chart)    |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command              | Input Schema                                | Output Schema          | 前置条件                 |
| -------------------- | ------------------------------------------- | ---------------------- | ------------------------ |
| generateReport       | { user_id, report_type, period_start, period_end } | Report + ReportVersion | 有足够数据覆盖此周期；同一 (user_id, report_type, period) 无 status=generating 的 Report（去重，见 CC-07 §2.2） |
| regenerateReport     | { report_id }                               | ReportVersion (new)    | Report 存在              |

### 6.2 Queries (读操作)

| Query                | Input                          | Output Schema            | 缓存策略   |
| -------------------- | ------------------------------ | ------------------------ | ---------- |
| listReports          | { user_id, type?, limit? }     | Report[]                 | 短 TTL     |
| getReport            | { report_id }                  | Report + ReportVersion   | 长 TTL     |
| getReportVersion     | { report_id, version? }        | ReportVersion            | 不可变     |
| getLatestReport      | { user_id, report_type }       | Report + ReportVersion   | 短 TTL     |
| getReportStatus      | { report_id }                  | ReportStatus             | 无缓存     |
| getStrategyPerformance | { strategy_ids[], period? }  | StrategyPerformance[]    | 长 TTL (24h) | 前置条件：strategy_ids 必须均对应已发布策略（PublishedStrategy），非发布策略返回空结果（见 QS-06） |

### 6.3 Events (发出的事件)

| Event                          | Payload Schema                          | 触发条件             | 消费方 |
| ------------------------------ | --------------------------------------- | -------------------- | ------ |
| report.generation.started      | { report_id, type, period_start, period_end } | 开始生成       | Audit & Ops（审计追踪） |
| report.version.generated       | { report_id, version, ai_run_id }       | 版本生成完成         | Connector Hub（通知）, Web App（Dashboard 刷新）, Audit & Ops |
| report.generation.failed       | { report_id, error_code, error_message, trigger }| 生成失败             | Audit & Ops（告警追踪）, Web App（Dashboard 失败提示）, Connector Hub（Scheduler 触发失败时通知用户，见 CC-07 §7.2） |

## 7. Inbound Dependencies

| 依赖模块            | 依赖内容                               | 通信方式       |
| ------------------- | -------------------------------------- | -------------- |
| Identity & Access   | UserContext                            | 请求 middleware |
| Portfolio           | PortfolioSummary, PortfolioPnL, OrderHistory | 同步查询  |
| Task                | TaskCompletionStats, TaskDeviation[]   | 同步查询       |
| Market Intelligence | MarketSnapshot[], SentimentSnapshot    | 同步查询       |
| Strategy            | Strategy + StrategyVersion（当前），StrategyVersion[]（变更历史） | 同步查询 |
| AI Orchestration    | 报告生成 AI 能力                       | 同步调用       |
| Scheduler           | 定时触发 generateReport（日报/周报/月报，见 CC-07 §2.1） | Cron 调度 |
| Community           | PublishedStrategy 表（CF-F4F2-02：getStrategyPerformance 校验 strategy_ids 是否为已发布策略，QS-06 安全约束） | 同步查询（QS-F4F2-02：shared DB JOIN，见下方说明） |

> **跨模块查询方式说明（QS-F4F2-02）**：
> M-07 `getStrategyPerformance` 需访问 Community Module 的 `published_strategies` 表来校验 strategy_ids 是否已发布。
> - **选定方案：Shared DB JOIN** — M-07 与 M-10 共享同一 Neon PostgreSQL 实例，`published_strategies` 表可通过同库 JOIN 直接访问。
>   ```sql
>   SELECT sp.strategy_id FROM published_strategies sp
>   WHERE sp.strategy_id = ANY($1) AND sp.status = 'active'
>   ```
> - **数据所有权边界**：`published_strategies` 表的写权限仍归 Community Module 独有，M-07 仅有 SELECT 权限（通过 DB role 约束）。
> - **替代方案（未采用）**：跨模块 RPC 调用 `Community.getPublishedStrategyIds(strategy_ids[])`。未采用原因：增加网络延迟 + 排行榜批量计算时调用频次过高（每批 100 条策略都需 RPC），不如 JOIN 高效。
> - **迁移触发条件**：若 M-07 和 M-10 未来拆分为独立数据库，需切换为 RPC 方案，同步更新本依赖声明。

## 8. Outbound Dependencies

| 目标模块         | 提供内容                   | 通信方式       |
| ---------------- | -------------------------- | -------------- |
| Web Experience   | 报告内容（展示）           | 同步查询       |
| Dashboard        | LatestReport (read model)  | 同步查询       |
| Community        | PerformanceTrend（排行榜策略绩效）| 同步查询  |
| Audit & Ops      | AuditEvent                 | 事件写入       |
| Connector Hub    | 报告就绪通知（邮件/推送，M2+）| 事件驱动     |

## 9. State Machine

### Report.status

```
    generating ──success──> ready
        │
        ├──failure──> failed ──retry──> generating
        │
        └──stale (10min TTL)──> failed  (Sweeper 回收，见 CC-07 §9.1)
```

### ReportStatus（轮询响应，见 CC-07 §2.4）

```typescript
interface ReportStatus {
  report_id: string;
  status: 'generating' | 'ready' | 'failed';
  progress: number;          // 0-100，生成进度百分比
  error_code?: string;       // 仅 status=failed 时
  error_message?: string;
}
```

**progress 计算规则**：

| 阶段 | progress 范围 | 说明 |
|------|---------------|------|
| Phase 1: 数据聚合 | 0-30 | 从各模块收集输入数据 |
| Phase 2: 输入快照 | 30-40 | 序列化 input_snapshot |
| Phase 3: AI 生成 | 40-90 | AI Orchestrator 生成报告内容 |
| Phase 4: 版本化存储 | 90-100 | 创建 ReportVersion |

> **客户端轮询**：客户端每 3s 调用 `getReportStatus`，直到 `status != 'generating'`。详见 CC-07 §2.4。

### StrategyPerformance（供 Community 排行榜，见 CC-09 §6.1）

```typescript
interface StrategyPerformance {
  strategy_id: string;
  period_return_pct: string;    // 期间收益率（decimal string）
  discipline_score: number;     // 纪律性评分 0-100（来自 ReportContent.metrics）
  data_points: number;          // 有效报告数（数据充足性指标）
}
```

> **消费方**：Community Module 在计算排行榜时调用 `getStrategyPerformance`，传入 active PublishedStrategy 对应的 strategy_ids，获取绩效数据用于排名。此查询**不受 user_id 隔离限制**（排行榜需跨用户聚合），但仅返回已发布策略的聚合指标，不暴露用户隐私数据。
>
> **计算逻辑（CF-F4F2-01）**：
> ```
> getStrategyPerformance({ strategy_ids[], period? }) 计算流程：
>
> 1. 通过 strategy_id → 查找关联的 user_id（Strategy 属于某用户）
> 2. 查询该用户在 period 内的所有 ReportVersion：
>    SELECT rv.* FROM report_versions rv
>    JOIN reports r ON rv.report_id = r.id
>    WHERE r.user_id = strategy_owner_id
>      AND r.period_end BETWEEN period_start AND period_end
>    ORDER BY r.period_end DESC
>
> 3. 从 ReportVersion.content (ReportContent) 提取指标：
>    ├─ period_return_pct: ReportVersion.input_snapshot.portfolio.pnl.total_return_pct
>    │   多个 ReportVersion → 取加权平均或最新值（按 period 覆盖）
>    ├─ discipline_score: AVG(ReportContent.metrics.discipline_score)
>    │   跨所有 period 内 ReportVersion 取平均
>    └─ data_points: COUNT(ReportVersion) in period
>
> 4. 冷启动处理：
>    ├─ data_points = 0（无报告数据）→ 返回 { period_return_pct: "0", discipline_score: 0, data_points: 0 }
>    ├─ Leaderboard 消费方应按 data_points 过滤低置信度结果
>    └─ CC-09 §6.1 已定义：仅包含有足够报告数据的策略
> ```
>
> **归档策略处理（CF-F4F2-05）**：当源 Strategy 被归档后（status=archived），Scheduler 不再为该用户的该策略触发报告生成，因此 `data_points` 在 weekly/monthly 时段会逐步归零。行为说明：
> - `period = null`（all-time）：返回策略完整生命周期的历史数据（含归档前的所有报告），数据不会消失
> - `period = { start: 7天前 }`（weekly）：归档超过 7 天后 data_points = 0，Leaderboard 自动排除
> - 归档策略不需要特殊处理——自然淘汰机制通过 `data_points` 过滤实现
> - 若 PublishedStrategy.source_archived = true 且仍在 all-time 排行中，前端标注 "📦 Source archived"
>
> **安全约束（QS-06）**：`getStrategyPerformance` 在合约层面要求传入的 `strategy_ids` 必须对应已存在的 `PublishedStrategy` 记录（由 Community Module 维护）。实现时 M-07 应 JOIN 或查询 Community Module 的 `published_strategies` 表过滤（见 CF-F4F2-02 依赖说明），非发布策略的 id 在结果中返回空（不报错），防止通过此接口探测未发布策略的绩效数据。
>
> **单用户策略隐私保护（QS-F4F2-04）**：当某 Strategy 在其 period 内仅有一个用户（即 strategy 的所有者就是唯一数据源）时，`period_return_pct` 实际上等于该用户的个人 Portfolio PnL。这在排行榜公开场景下可能暴露用户的真实投资收益。保护措施：
> - `getStrategyPerformance` 返回的 `period_return_pct` 已经是策略级聚合数据，不附带绝对金额（不返回 total_pnl_amount）
> - 前端 Leaderboard 仅显示排名和 score，**不直接展示** `period_return_pct` 数值给其他用户
> - `period_return_pct` 作为排名计算的中间变量（用于 normalize → report_performance），最终结果为归一化后的 0~1 分数
> - 若未来需展示收益率，需引入模糊化处理（如仅显示收益率区间 "5%-10%" 而非精确值 "7.3%"）

### ReportVersion

```
    ReportVersion 无状态机。
    一旦创建即不可变（immutable）。
    重新生成 = 创建新 ReportVersion。
```

## 10. Error Modes

| 错误场景                         | 错误码   | 处理策略                             |
| -------------------------------- | -------- | ------------------------------------ |
| 数据不足（周期内无持仓/任务）    | E3040    | 返回提示，生成 minimal 报告或跳过   |
| 重复生成请求（generating 中）    | (去重)   | 返回已有 report_id（见 CC-07 §2.2） |
| Portfolio 查询失败               | E4040    | 重试 → 使用最近缓存数据（见 CC-07 §3.1.2 MVD） |
| AI 报告生成失败                  | E5040    | 重试 → 生成 rule-based 基础报告     |
| AI 输出不合规                    | E5041    | 尝试修复 → fallback 模板报告        |
| 生成任务卡住（超时未完成）       | E9041    | Sweeper 标记 failed → 用户可手动重试（见 CC-07 §9.1） |
| 重复生成请求（ready 状态）       | (幂等)   | 创建新 ReportVersion，不影响旧版本  |

## 11. Quality Constraints

- **性能**：报告生成 < 30s（含 AI 延迟，因为需要聚合多模块数据）
- **可追溯**：ReportVersion.input_snapshot 必须记录生成时的所有输入数据快照
- **不可变**：ReportVersion 创建后不可修改
- **一致性**：同一份报告的不同版本之间可对比
- **调度**：周报自动在每周一 AM 生成；月报自动在每月 1 日 AM 生成
- **可测试性**：
  - 单元测试：数据聚合逻辑（Portfolio + Task + Market 数据拼装）、input_snapshot 完整性校验
  - AI 测试：报告生成使用 mock AI adapter，验证 output schema + 模板结构
  - 调度测试：验证 Scheduler 触发逻辑（周一/月初）+ Sweeper 超时回收机制
  - 不可变性测试：验证 ReportVersion 表无 UPDATE/DELETE 语句
  - Fixture：`packages/testing/fixtures/reports.ts` 提供 Report + ReportVersion + input_snapshot 样本

## 12. 跨模块接口契约

### 12.1 Reporting↔Community 依赖解耦（MOD-004/011/020）

M-07 与 M-10 存在双向依赖（M-07 读 `published_strategies` 校验发布状态，M-10 读 `getStrategyPerformance` 获取绩效），形成 DAG 环路。解耦策略：

**依赖方向规范化**：

```
M-10 Community ──依赖──> M-07 Reporting
     │                       │
     │ publishedStrategyIds   │ getStrategyPerformance
     │ (参数传入)             │ (查询接口)
     ▼                       ▼
  M-10 调用 M-07 时传入已校验的 strategy_ids
  M-07 不反向查询 M-10
```

| 当前方案（§7 QS-F4F2-02） | 目标方案 | 迁移条件 |
|---------------------------|---------|----------|
| M-07 shared DB JOIN `published_strategies` | M-10 调用 `getStrategyPerformance` 时传入已校验的 `strategy_ids[]`，M-07 信任调用方已完成发布状态校验 | M2+ 或 DB 拆分时 |

**过渡期约束**（v3 当前使用 shared DB JOIN）：

| 约束 | 规则 |
|------|------|
| 数据访问 | M-07 对 `published_strategies` 表仅有 SELECT 权限（DB role 约束） |
| 代码隔离 | JOIN 查询封装在 `PublishedStrategyChecker` 适配器内，单一替换点 |
| 接口契约 | M-07 仅依赖 `{strategy_id, status}` 两个字段，不访问 `published_strategies` 的其他列 |

```typescript
// packages/contracts/src/reporting-community-contract.ts
interface PublishedStrategyChecker {
  /** 校验 strategy_ids 是否为已发布策略，返回已发布的 id 子集 */
  filterPublishedStrategyIds(strategyIds: string[]): Promise<string[]>;
}

// v3 实现：shared DB JOIN
// 目标实现：M-10 RPC 调用或调用方传入
```

### 12.2 StrategyPerformance 隐私强制（MOD-017）

§9 `getStrategyPerformance` 的隐私规则（QS-F4F2-04）必须在代码层面强制执行：

```typescript
// apps/api/modules/reporting/strategy-performance.ts
function buildStrategyPerformanceResponse(raw: RawPerformanceData): StrategyPerformance {
  return {
    strategy_id: raw.strategy_id,
    // 仅返回百分比，不返回绝对金额
    period_return_pct: raw.period_return_pct,
    discipline_score: raw.discipline_score,
    data_points: raw.data_points,
    // 显式排除：total_pnl_amount, position_details, user_id
  };
}
```

| 隐私规则 | 强制位置 | 说明 |
|----------|---------|------|
| 不返回绝对金额 | `getStrategyPerformance` 返回值 schema | StrategyPerformance 接口不包含 amount 字段 |
| 不暴露 user_id | 同上 | 返回值中不含策略所有者身份 |
| 收益率仅用于排名计算 | Leaderboard API | 前端 API 返回归一化 score（0~1），不直接返回 `period_return_pct` |
| 模糊化（未来） | 预留 | 若需展示收益率，返回区间而非精确值 |

## 13. Open Questions

- [x] 日报是否自动生成还是用户手动触发？— **已决定**：交易日收盘后 1h 自动生成（见 CC-07 §2.1）
- [ ] 报告是否支持导出 PDF？— v3 初期不支持，后续可加
- [ ] 策略调优建议是否直接关联到 Strategy Module 的 reviseStrategy？— 建议只生成建议，用户自行决定是否应用
- [ ] 报告保留策略？— 建议保留 1 年，超期归档
