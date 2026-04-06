# CC-09: Community Publication Flow

> **关联文档**: [Charter §5.5](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [M-10 Community](../modules/module-community.md) · [M-03 Strategy](../modules/module-strategy.md) · [M-07 Reporting](../modules/module-reporting.md) · [CC-16 Community ML Ranking](cc-community-ml-ranking.md)

> 本文档定义策略发布、浏览、评分、克隆与排名的完整流程。

---

## 1. 流程总览

```
┌──────────────────────────────────────────────────────────────┐
│  Flow A: 策略发布                                             │
│  User → publishStrategy → PublishedStrategy                   │
│  emit: community.strategy.published                           │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│  Flow B: 策略浏览与搜索                                       │
│  User → browseStrategies → StrategyGallery                    │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│  Flow C: 策略评分                                             │
│  User → reviewStrategy → StrategyReview                       │
│  emit: community.strategy.reviewed                            │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│  Flow D: 策略克隆                                             │
│  User → cloneStrategy → CloneRecord + new Strategy            │
│  emit: community.strategy.cloned                              │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│  Flow E: 排行榜                                               │
│  Scheduler → 计算排名 → Leaderboard (read model)             │
└──────────────────────────────────────────────────────────────┘
```

---

## 2. Flow A: 策略发布

### 2.1 流程步骤

```
User (via Strategy Workspace)
    │
    │ publishStrategy {
    │   strategy_version_id,
    │   title: "Conservative ETF Growth",
    │   description: "Long-term ETF accumulation ...",
    │   tags: ["etf", "long-term", "conservative"]
    │ }
    ▼
Community Module
    │
    ├─ 1. 校验 StrategyVersion 存在且属于当前用户
    │     (查询 Strategy Module)
    │     ├─ 不存在 → E3050
    │     └─ 不属于当前用户 → 403
    │
    ├─ 1.5 校验源 Strategy 状态（CF-02）
    │     (通过 StrategyVersion → Strategy 反查)
    │     ├─ Strategy.status = archived → E3055 "已归档策略不可发布"
    │     └─ Strategy.status ∈ {draft, active, paused} → 继续
    │
    ├─ 2. 校验未重复发布
    │     (同一 strategy_version_id 未发布过)
    │     ├─ 已发布 → E3051
    │     └─ 未发布 → 继续
    │
    ├─ 3. 内容审核
    │     ├─ 审核范围（QS-F4F1-06）：
    │     │   ├─ title, description, tags — 用户输入字段
    │     │   └─ strategy_content 中的自由文本字段：
    │     │       investment_approach, asset_allocation[].rationale,
    │     │       entry_rules[], exit_rules[], constraints[]
    │     │   （虽然 strategy_content 由 AI 生成，但 reviseStrategy 允许
    │     │    user_adjustments 修改内容，需防止 XSS 注入）
    │     ├─ 基础规则：XSS 过滤、敏感词检测（同步，< 50ms）
    │     ├─ (可选 M4+) AI 审核：调用 AI Orchestrator
    │     │   { use_case: "community.review_content" }
    │     │   ├─ 超时: 10s（短于标准 AI 30s，因为仅文本审核）
    │     │   ├─ AI 超时/不可用 → fallback: 仅基础规则通过即允许发布
    │     │   │   响应中标记 content_review: "basic_only"
    │     │   │   后台异步队列补审（补审不通过 → 通知作者 + 标记 under_review）
    │     │   └─ 前端: 发布按钮点击后显示 "正在审核内容..." loading
    │     │
    │     │   **ContentReviewResult**：完整 Schema 定义见 CC-05 §5（CF-F4F3-05 权威定义）
    │     │   - `approved = false`（含 block 级 risk_flag）→ 返回 risk_flags[].detail 给前端显示
    │     │   - `approved = true` 且 `review_method = 'basic_only'` → 发布成功，后台异步补审
    │     │   - `confidence < 0.7` 且 `approved = true` → 仍允许发布，但标记 under_review 待人工复核
    │     │
    │     ├─ 通过 → 继续
    │     └─ 不通过 → 返回审核不通过原因（ContentReviewResult.risk_flags[].detail）
    │
    ├─ 4. 创建 PublishedStrategy
    │     ├─ status: "active"
    │     ├─ visibility: "public" (默认) 或 "unlisted"
    │     ├─ clone_count: 0
    │     ├─ rating_avg: null
    │     ├─ rating_count: 0
    │     └─ published_at: now()
    │
    ├─ 5. emit: community.strategy.published
    │     { published_strategy_id, author_id, title }
    │
    └─ 6. 写入 AuditEvent
```

### 2.2 下架流程

```
User
    │
    │ unpublishStrategy { published_strategy_id }
    ▼
Community Module
    │
    ├─ 校验：属于当前用户
    ├─ 更新 status → "removed"
    ├─ emit: community.strategy.unpublished
    └─ 写入 AuditEvent
```

---

## 3. Flow B: 策略浏览

### 3.1 Gallery 查询

```
User (via Community Workshop)
    │
    │ browseStrategies {
    │   sort_by: "rating" | "clones" | "recent" | "recommended",
    │   tags: ["etf"],
    │   search: "growth",
    │   limit: 20,
    │   offset: 0
    │ }
    ▼
Community Module
    │
    ├─ 过滤：status = "active", visibility = "public"
    ├─ 搜索：title / description 全文搜索
    ├─ 标签过滤：tags 匹配
    ├─ 排序：按指定字段（"recommended" 调用 RankingService，见 CC-16 §6-7）
    ├─ 分页
    │
    └─ 返回 PublishedStrategy[]
         每条包含：
         ├─ title, description, tags
         ├─ author display_name (不暴露 email)
         ├─ rating_avg, rating_count
         ├─ clone_count
         └─ published_at
```

### 3.2 策略详情

```
User
    │
    │ getPublishedStrategy { published_strategy_id }
    ▼
Community Module
    │
    ├─ 返回 PublishedStrategy 详情
    │   ├─ 策略内容（from StrategyVersion via Strategy Module）
    │   ├─ 作者信息（display_name only）
    │   ├─ 评分列表（StrategyReview[]）
    │   ├─ 统计数据（clone_count, rating_avg）
    │   └─ 相关策略推荐（同 tags）
    │
    └─ 注意：不暴露作者的完整 UserProfile 或私有数据
```

---

## 4. Flow C: 策略评分

### 4.1 提交评分

```
User
    │
    │ reviewStrategy {
    │   published_strategy_id,
    │   rating: 4,          // 1-5
    │   comment: "Clear and well-structured approach"
    │ }
    ▼
Community Module
    │
    ├─ 1. 校验：不能评价自己的策略
    │     ├─ 自己的 → E3052
    │     └─ 他人的 → 继续
    │
    ├─ 2. 校验：未重复评价
    │     ├─ 已评价 → E3053 (建议 updateReview)
    │     └─ 未评价 → 继续
    │
    ├─ 3. 创建 StrategyReview
    │     ├─ user_id, published_strategy_id
    │     ├─ rating, comment
    │     └─ created_at
    │
    ├─ 4. 更新 PublishedStrategy
    │     ├─ rating_avg = 重新计算平均分
    │     └─ rating_count += 1
    │
    ├─ 5. emit: community.strategy.reviewed
    │     { review_id, published_strategy_id, rating }
    │
    └─ 6. 写入 AuditEvent
```

### 4.2 修改 / 删除评分

```
updateReview { review_id, rating?, comment? }
    ├─ 校验：review 属于当前用户
    ├─ 更新字段
    └─ 重新计算 rating_avg

deleteReview { review_id }
    ├─ 校验：review 属于当前用户
    ├─ 删除 review
    ├─ 重新计算 rating_avg, rating_count
    └─ 写入 AuditEvent
```

---

## 5. Flow D: 策略克隆

### 5.1 克隆流程

```
User (via Community Workshop)
    │
    │ cloneStrategy { published_strategy_id, goal_id }
    ▼
Community Module
    │
    ├─ 0. 校验：goal_id 存在且属于当前用户 (from Strategy Module: getGoal)
    │     ├─ goal 不存在 → E3001
    │     ├─ goal 不属于用户 → E1010
    │     └─ goal 已有 active strategy → 提示用户先 pause/archive 旧策略
    │
    ├─ 1. 校验：PublishedStrategy status = "active"
    │     ├─ removed → E3054
    │     └─ active → 继续
    │
    ├─ 2. 读取原始 StrategyVersion (from Strategy Module)
    │
    ├─ 2.5 兼容性提示（非阻断）：
    │     读取克隆用户的 UserGoal.risk_tolerance
    │     读取原始策略的 strategy_content.risk_level
    │     ├─ 风险偏好不匹配（如 conservative 用户克隆 aggressive 策略）
    │     │   → 返回 warning（不阻断）："此策略风险等级高于您的偏好设置"
    │     └─ 匹配 → 继续
    │
    ├─ 3. 调用 Strategy Module: importStrategy { goal_id, strategy_content, origin: "clone", source_published_strategy_id }
    │     ├─ 基于原始 StrategyVersion 内容创建新 Strategy
    │     ├─ 新 Strategy 属于克隆用户，关联到指定 Goal
    │     ├─ Strategy.cloned_from = published_strategy_id
    │     └─ Strategy.status = "draft" (用户可修改后 activate)
    │
    ├─ 4. 创建 CloneRecord
    │     ├─ source_published_id → 来源
    │     ├─ target_strategy_id → 克隆生成的策略
    │     ├─ cloned_by → 克隆者 user_id
    │     └─ created_at
    │
    ├─ 5. 更新 PublishedStrategy.clone_count += 1
    │
    ├─ 6. emit: community.strategy.cloned
    │     { clone_record_id, source_id, cloned_by }
    │
    ├─ 7. 写入 AuditEvent
    │
    └─ 8. 返回 CloneRecord + new Strategy
         用户可以：
         ├─ 修改克隆的策略内容（reviseStrategy）
         ├─ 直接激活（activateStrategy）
         └─ 查看原始来源（通过 CloneRecord 追溯）
```

### 5.2 克隆事务补偿机制

> **覆盖 QAR Gap**: QS-01 (克隆跨模块事务一致性)

克隆操作涉及跨模块写入（Community + Strategy Module），需要补偿机制保障一致性：

```
cloneStrategy 事务边界：
    │
    ├─ Phase 1: 校验（只读，无副作用）
    │     步骤 0~2.5：校验 + 读取，失败直接返回
    │
    ├─ Phase 2: 跨模块写入（需补偿）
    │     步骤 3: Strategy Module.importStrategy → 获取 new_strategy_id
    │     步骤 4: 创建 CloneRecord（引用 new_strategy_id）
    │     步骤 5: 更新 clone_count += 1
    │
    │     补偿规则：
    │     ├─ 步骤 3 失败 → 直接返回错误（无需补偿）
    │     ├─ 步骤 4 失败 → 调用 Strategy Module.deleteStrategy(new_strategy_id)
    │     │   ├─ 补偿成功 → 返回错误 "克隆失败，请重试"
    │     │   └─ 补偿失败 → 标记为 orphan，写入 AuditEvent(severity=warn)
    │     │                 返回错误 + 后台异步清理
    │     └─ 步骤 5 失败 → clone_count 不一致
    │           ├─ 不影响业务（clone_count 为统计字段）
    │           ├─ 定期校准任务会修复（见 §6.3）
    │           └─ 写入 AuditEvent(severity=info)
    │
    └─ Phase 3: 事件 + 审计（best-effort）
          步骤 6-7: emit event + AuditEvent
          失败不影响业务结果，仅告警
```

**实现建议**：步骤 3-5 优先使用数据库事务（如果 Strategy Module 与 Community Module 共享同一数据库）。如果跨数据库，则使用上述补偿模式。

### 5.3 克隆后的关系

```
PublishedStrategy (原始)
    │
    ├─ CloneRecord ──> Strategy (克隆品 A, user_1)
    ├─ CloneRecord ──> Strategy (克隆品 B, user_2)
    └─ CloneRecord ──> Strategy (克隆品 C, user_3)

克隆品与原始策略之间：
    ├─ 引用关系通过 CloneRecord 保留
    ├─ 克隆品可独立修改，不影响原始
    ├─ 原始下架不影响已克隆的策略
    └─ 克隆品不自动同步原始的更新
```

---

## 6. Flow E: 排行榜

### 6.1 计算逻辑

```
Scheduler (每日计算, 03:00 UTC)
    │
    ├─ 触发方式: Cloudflare Cron Trigger (0 3 * * *)
    ├─ 超时: 5 分钟
    ├─ 重试: 失败后 30min 自动重试，最多 2 次
    ├─ 并发控制: 同一时刻仅允许 1 个计算实例
    │
    ▼
Community Module: 计算排行榜
    │
    ├─ 获取所有 active PublishedStrategy
    │
    ├─ 计算综合评分：
    │   score = rating_avg * 0.4
    │         + normalize(clone_count) * 0.3
    │         + report_performance * 0.3
    │
    │   其中 report_performance 从 Reporting Module 获取：
    │   ├─ 调用 M-07 getStrategyPerformance({ strategy_ids[], period })
    │   │   （CF-04：通过 PublishedStrategy.strategy_id 冗余字段直接查询）
    │   │
    │   │   period 映射关系（CF-F4F2-03）：
    │   │   ├─ weekly  Leaderboard → period = { start: 7天前, end: 今日 }
    │   │   ├─ monthly Leaderboard → period = { start: 30天前, end: 今日 }
    │   │   └─ all-time Leaderboard → period = null（不传，M-07 返回全生命周期数据）
    │   │   三个时段分别调用一次 getStrategyPerformance，结果独立缓存
    │   │
    │   ├─ 策略的平均投资收益率
    │   ├─ 仅包含 data_points ≥ 2 的策略（有足够报告数据）
    │   │   data_points < 2 的策略不参与排行（避免单次报告偏差）
    │   └─ report_performance = normalize(period_return_pct) * 0.6 + normalize(discipline_score) * 0.4
    │   ├─ 批量查询: 每批 100 条，避免单次查询过大
    │   ├─ 单批超时: 3s → 该批所有策略 report_performance = 0
    │   └─ 批量总超时降级（QS-F4F1-03）:
    │       ├─ 总超时上限: 30s（所有批次累计）
    │       ├─ 超过 30s → 停止后续批次查询，已完成批次保留结果
    │       │   未查询的策略 report_performance = 上一次计算结果（若有）或 0
    │       ├─ 超时批次占比 > 50% → 告警 ops.alert.triggered(warn)
    │       │   Leaderboard 仍更新但标记 data_quality: "partial"
    │       └─ 连续 3 天 partial → 升级为 ops.alert.triggered(error)
    │
    ├─ 过滤低置信度: data_points < 2 的策略不参与排名
    │
    ├─ 按 score 降序排列
    │
    ├─ 缓存为 Leaderboard read model
    │     ├─ top 100 策略
    │     ├─ 分时段：weekly / monthly / all-time
    │     ├─ source_archived 策略在 weekly/monthly 中自然淘汰（CF-F4F2-05：
    │     │   归档后无新报告 → data_points 归零 → 被过滤）
    │     │   在 all-time 中保留但前端标注 "📦 Source archived"
    │     └─ TTL: 24h
    │
    └─ 容错：
          ├─ 计算失败 → 保留上一次 Leaderboard（stale but valid）
          ├─ Leaderboard 超过 48h 未更新 → 触发 ops.alert.triggered
          ├─ M-07 完全不可用时的降级（QS-F4F2-03）：
          │     场景：getStrategyPerformance 所有批次均超时/失败
          │     ├─ 策略：使用上一次成功计算的 StrategyPerformance 数据（cached_performance）
          │     │   cached_performance 存储在 Leaderboard KV 缓存中，每次成功计算后更新
          │     ├─ 排名公式不变，但 report_performance 使用 stale 数据
          │     ├─ Leaderboard 标记 data_quality: "stale_performance"
          │     │   前端 LeaderboardPanel 显示提示: "排名数据可能有延迟"
          │     ├─ 连续 2 天 stale_performance → 告警 ops.alert.triggered(warn)
          │     └─ 首次计算（无 cached_performance）→ report_performance = 0
          │         仅用 rating_avg * 0.4 + normalize(clone_count) * 0.3 排名
          └─ 写入指标: leaderboard.computation.duration_ms
```

### 6.2 数据一致性校准

> **覆盖 QAR Gap**: QS-14 (clone_count 一致性)

```
Scheduler (每周一 04:00 UTC, 在排行榜计算后)
    │
    ├─ 校准 clone_count:
    │     SELECT published_strategy_id, COUNT(*) as actual
    │     FROM clone_records GROUP BY published_strategy_id
    │     WHERE actual != published_strategies.clone_count
    │     → UPDATE published_strategies SET clone_count = actual
    │
    ├─ 校准 rating_avg / rating_count:
    │     SELECT published_strategy_id, AVG(rating), COUNT(*)
    │     FROM strategy_reviews GROUP BY published_strategy_id
    │     WHERE avg != published_strategies.rating_avg
    │        OR count != published_strategies.rating_count
    │     → UPDATE 不一致的记录
    │
    ├─ 写入 AuditEvent (每次校准)
    │     { action: "community.data.reconciled", corrections_count }
    │
    └─ 告警: corrections_count > 10 → ops.alert.triggered (warn)
```

### 6.3 排行榜数据结构

```typescript
interface LeaderboardEntry {
  rank: number;
  published_strategy_id: string;
  title: string;
  author_display_name: string;
  rating_avg: number;
  clone_count: number;
  score: number;
  tags: string[];
  source_archived?: boolean;  // CF-F4F2-05: true 时前端标注 "📦 Source archived"
}

// QS-F4F2-05: getLeaderboard 响应包装
interface LeaderboardResponse {
  period: "weekly" | "monthly" | "all-time";
  data_quality: "fresh" | "partial" | "stale_performance";
  computed_at: string;       // ISO 8601 时间戳
  entries: LeaderboardEntry[];
}
```

---

## 7. 举报与审核

### 7.1 举报流程

```
User
    │
    │ reportStrategy {
    │   published_strategy_id,
    │   reason: "misleading" | "inappropriate" | "spam" | "other"
    │ }
    ▼
Community Module
    │
    ├─ 记录举报
    │
    ├─ 累计举报数 >= 阈值（如 3）
    │   ├─ 自动标记 status → "under_review"
    │   └─ 通知管理员审核
    │
    ├─ emit: community.strategy.reported
    │   { published_strategy_id, reporter_id, reason }
    │
    └─ 管理员审核后：
        ├─ approve → status 回到 "active"
        └─ remove  → status → "removed"
```

---

## 8. 跨模块交互图

```
Community Module
    │
    ├─ 读取 ──> Strategy Module
    │           (StrategyVersion 内容)
    │
    ├─ 写入 ──> Strategy Module
    │           (克隆时 importStrategy)
    │
    ├─ 读取 ──> Identity Module
    │           (作者 display_name)
    │
    ├─ 读取 ──> Reporting Module
    │           (策略表现数据，排行榜用)
    │
    ├─ 写入 ──> Audit & Ops
    │           (AuditEvent)
    │
    └─ 提供 ──> Web Experience
                (StrategyGallery, Leaderboard)
```

---

## 9. 安全与隐私

| 规则                                     | 实施方式                       |
| ---------------------------------------- | ------------------------------ |
| 作者信息仅展示 display_name              | 查询时过滤 email 等私有字段    |
| 发布内容经过 XSS 过滤                    | DOMPurify + 服务端过滤         |
| 克隆不暴露原作者的 UserProfile           | CloneRecord 仅存 published_id  |
| 评分不可伪造                             | 一个用户对一个策略仅一条 review |
| 举报需登录                               | 认证中间件                     |

---

## 10. 错误处理

| 异常场景                     | 错误码   | 处理策略                     |
| ---------------------------- | -------- | ---------------------------- |
| 策略版本不存在               | E3050    | 404                          |
| 重复发布                     | E3051    | 409 + 提示已发布             |
| 评价自己的策略               | E3052    | 403                          |
| 重复评价                     | E3053    | 409 + 建议 updateReview      |
| 克隆已下架策略               | E3054    | 410 + 提示策略已不可用       |
| 排行榜数据不足               | (降级)   | 返回空排行榜或提示           |
