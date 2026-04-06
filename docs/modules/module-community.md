# Module: Community (M-10)

> **关联文档**: [Charter §12.10](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-09 Community Publication Flow](../cc/cc-community-publication-flow.md) · [CC-16 Community ML Ranking](../cc/cc-community-ml-ranking.md) · [M-02 Identity](module-identity-access.md) · [M-03 Strategy](module-strategy.md) · [M-07 Reporting](module-reporting.md)

## 1. Purpose

提供策略工坊（Strategy Workshop）能力，允许用户发布、浏览、评分与克隆他人策略，形成投资策略的社区共创与知识共享生态。

## 2. Responsibilities

- PublishedStrategy 的发布、下架管理
- 策略浏览、搜索、筛选
- StrategyReview 评分与文字评价
- CloneRecord 的创建（克隆他人策略为自己的 Strategy）
- 策略排行榜计算（基于评分、克隆数、报告表现）
- 发布前的内容审核（基础规则 + 可选 AI 审核）
- 策略标签管理

## 3. Non-Responsibilities

- **不**拥有 Strategy / StrategyVersion 数据（从 Strategy Module 读取）
- **不**负责策略执行（克隆后由 Strategy Module 接管）
- **不**负责报告生成（Reporting Module 提供策略表现数据）
- **不**负责社交关系链（v3 不实现 follow / friend）
- **不**负责策略评估或回测（不在 v3 范围内）
- **不**负责用户身份管理（从 Identity & Access 读取）

## 4. Owned Canonical Objects

| Entity             | 描述                       | Schema                                    |
| ------------------ | -------------------------- | ----------------------------------------- |
| PublishedStrategy  | 发布到社区的策略           | domain/published-strategy.schema.json     |
| StrategyReview     | 用户对策略的评分与评价     | domain/strategy-review.schema.json        |
| CloneRecord        | 策略克隆记录               | domain/clone-record.schema.json           |

> **PublishedStrategy 关键字段补充（CF-03/CF-04）**：
> - `strategy_version_id`: string — 发布时的版本快照 ID（不可变）
> - `strategy_id`: string — 源 Strategy 的 ID（CF-04：冗余存储，用于 Leaderboard 查询 getStrategyPerformance 无需反查 StrategyVersion → Strategy）
> - `is_outdated`: boolean, default false — 当源 Strategy 产生新 StrategyVersion 时（消费 `strategy.version.created` 事件），标记为 true（CF-03：提示社区浏览者该发布内容可能非最新版本）
> - `source_archived`: boolean, default false — 当源 Strategy 被归档时（消费 `strategy.status.changed` new_status=archived），标记为 true（QS-F4F1-02：源策略已终止，作者应决定是否下架 PublishedStrategy）
> - `status`: "active" | "removed" | "under_review"
> - `clone_count`, `rating_avg`, `rating_count`, `published_at`, `visibility`

## 5. Read Models / Projections

| Projection              | 数据来源                                      | 消费方               |
| ----------------------- | --------------------------------------------- | -------------------- |
| StrategyGallery         | PublishedStrategy (filtered, sorted)          | Community Workshop   |
| Leaderboard             | PublishedStrategy + rating + clone_count + StrategyPerformance（via M-07） | Community Workshop   |
| StrategyDetail          | PublishedStrategy + StrategyReview[]          | Community Workshop   |
| MyPublishedStrategies   | PublishedStrategy (by author_id)              | Settings / Profile   |
| CloneHistory            | CloneRecord (by user_id)                      | Settings / Profile   |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command                | Input Schema                                        | Output Schema         | 前置条件                       |
| ---------------------- | --------------------------------------------------- | --------------------- | ------------------------------ |
| publishStrategy        | { strategy_version_id, title, description, tags[] } | PublishedStrategy     | StrategyVersion 存在且属于用户；源 Strategy.status ≠ archived（CF-02，见 CC-09 §2.1 步骤 1.5） |
| unpublishStrategy      | { published_strategy_id }                           | PublishedStrategy     | 属于当前用户                   |
| reviewStrategy         | { published_strategy_id, rating, comment? }         | StrategyReview        | 不能评价自己的策略             |
| updateReview           | { review_id, rating?, comment? }                    | StrategyReview        | Review 属于当前用户            |
| deleteReview           | { review_id }                                       | void                  | Review 属于当前用户            |
| cloneStrategy          | { published_strategy_id, goal_id }                  | CloneRecord + Strategy | PublishedStrategy status=active；goal_id 属于当前用户且无 active strategy |
| reportStrategy         | { published_strategy_id, reason }                   | void                  | 已认证                         |

### 6.2 Queries (读操作)

| Query                    | Input                                    | Output Schema            | 缓存策略   |
| ------------------------ | ---------------------------------------- | ------------------------ | ---------- |
| browseStrategies         | { sort_by?, tags[]?, search?, limit?, offset? } | PublishedStrategy[]（sort_by="recommended" 时返回 PersonalizedRankingResponse，见 CC-16 §5-7） | 短 TTL     |
| getPublishedStrategy     | { published_strategy_id }                | PublishedStrategy + StrategyReview[] | 短 TTL |
| getLeaderboard           | { period?: "weekly" \| "monthly" \| "all-time", limit? } | LeaderboardEntry[]       | 短 TTL (见 QS-F4F2-05) |

> **getLeaderboard period 参数说明（QS-F4F2-05）**：
> - `period` 类型为枚举字符串: `"weekly"` | `"monthly"` | `"all-time"`，默认 `"weekly"`
> - 前端传入枚举值，后端映射为 M-07 getStrategyPerformance 的 period 参数（见 CC-09 §6.1 CF-F4F2-03）
> - 三个时段的 Leaderboard 由 Scheduler 预计算并独立缓存，getLeaderboard 直接读取对应缓存
> - 响应中包含 `data_quality` 字段: `"fresh"` | `"partial"` | `"stale_performance"`，前端据此显示数据质量提示

> **Leaderboard 查询链路说明（CF-04/CF-05）**：
> 1. 读取所有 `status=active` 的 PublishedStrategy，获取 `strategy_id`（冗余字段）
> 2. 批量调用 M-07 `getStrategyPerformance({ strategy_ids[], period })` 获取**策略级**生命周期表现数据
> 3. 综合 `rating_avg`、`clone_count`、`strategy_performance` 加权计算排名
>
> **注意（CF-05）**：性能数据是 **Strategy 级别**（整个策略生命周期的表现），**不是** StrategyVersion 级别。因此 Leaderboard 反映的是作者策略的整体运营表现，而非某个特定版本快照的表现。已过时（`is_outdated=true`）的 PublishedStrategy 仍可参与排行，但前端可标注 "⚠ Newer version available"。
| getMyPublished           | { user_id }                              | PublishedStrategy[]      | 短 TTL     |
| getCloneHistory          | { user_id }                              | CloneRecord[]            | 短 TTL     |
| getReviewsForStrategy    | { published_strategy_id, limit? }        | StrategyReview[]         | 短 TTL     |

### 6.3 Events (发出的事件)

| Event                            | Payload Schema                                  | 触发条件             |
| -------------------------------- | ----------------------------------------------- | -------------------- |
| community.strategy.published     | { published_strategy_id, author_id, title }     | 策略发布             |
| community.strategy.unpublished   | { published_strategy_id, author_id }            | 策略下架             |
| community.strategy.cloned        | { clone_record_id, source_id, cloned_by }       | 策略被克隆           |
| community.strategy.reviewed      | { review_id, published_strategy_id, rating }    | 策略被评价           |
| community.strategy.reported      | { published_strategy_id, reporter_id, reason }  | 策略被举报           |

## 7. Inbound Dependencies

| 依赖模块            | 依赖内容                               | 通信方式       |
| ------------------- | -------------------------------------- | -------------- |
| Identity & Access   | UserContext                            | 请求 middleware |
| Strategy            | StrategyVersion（发布时读取内容）      | 同步查询       |
| Strategy            | importStrategy（克隆时导入策略）       | 同步调用       |
| AI Orchestration    | community.review_content（内容审核）   | 同步调用       |
| Reporting           | 策略表现数据（排行榜评分参考）         | 同步查询       |
| Strategy            | `strategy.version.created` 事件（CF-03：标记已发布策略为 is_outdated） | 事件消费 |
| Strategy            | `strategy.status.changed` 事件（QS-F4F1-02：new_status=archived 时标记 source_archived=true） | 事件消费 |

## 8. Outbound Dependencies

| 目标模块           | 提供内容                           | 通信方式       |
| ------------------ | ---------------------------------- | -------------- |
| Web Experience     | StrategyGallery / Leaderboard      | 同步查询       |
| Audit & Ops        | AuditEvent                         | 事件写入       |

## 9. State Machine

### PublishedStrategy.status

```
    active ──unpublish──> removed
    active ──report+review──> under_review ──approve──> active
                                              │
                                              └──remove──> removed
```

### StrategyReview

```
    StrategyReview 无状态机。
    创建后可修改评分/评论，可删除。
```

## 10. Error Modes

| 错误场景                         | 错误码   | 处理策略                             |
| -------------------------------- | -------- | ------------------------------------ |
| StrategyVersion 不存在           | E3050    | 返回 404                             |
| 重复发布同一 StrategyVersion     | E3051    | 返回 409，提示已发布                 |
| 评价自己的策略                   | E3052    | 返回 403                             |
| 重复评价同一策略                 | E3053    | 返回 409，建议使用 updateReview      |
| 克隆已下架的策略                 | E3054    | 返回 410                             |
| 发布已归档策略的 StrategyVersion | E3055    | 返回 403，提示"已归档策略不可发布"（CF-02） |
| 策略被举报后下架                 | (管理流程)| 标记 under_review，管理员处理       |

## 11. Security Rules

> **覆盖 QAR Gap**: QS-05, QS-06, QS-07, QS-08

| 规则                                     | 实施方式                       |
| ---------------------------------------- | ------------------------------ |
| 作者信息仅展示 display_name              | 查询时过滤 email 等私有字段    |
| 发布内容经过 XSS 过滤                    | DOMPurify + 服务端过滤（含 title/description/tags + strategy_content 自由文本字段，见 CC-09 §2.1 步骤 3 QS-F4F1-06） |
| 克隆不暴露原作者的 UserProfile           | CloneRecord 仅存 published_id  |
| 评分不可伪造                             | 一个用户对一个策略仅一条 review |
| 举报需登录                               | 认证中间件                     |
| 搜索参数防注入                           | browseStrategies search 使用参数化查询，禁止原始 SQL 拼接 |
| 评论内容 XSS 过滤                        | reviewStrategy.comment 经过与发布内容相同的 DOMPurify + 敏感词过滤 |

### 11.1 Rate Limit 规则

| 操作 | 限制 | 窗口 | 错误码 |
|------|------|------|--------|
| publishStrategy | 5 次/用户 | 每小时 | E1022 |
| reviewStrategy | 20 次/用户 | 每小时 | E1022 |
| cloneStrategy | 10 次/用户 | 每小时 | E1022 |
| reportStrategy | 5 次/用户 | 每小时 | E1022 |
| browseStrategies | 60 次/IP | 每分钟 | E1020 |

### 11.2 举报防滥用规则

| 规则 | 说明 |
|------|------|
| 举报去重 | 同一用户对同一策略仅可举报 1 次 |
| 下架阈值 | ≥ 3 个**不同用户**举报 → 标记 under_review |
| 举报者信誉 | 若举报被管理员驳回，记录无效举报计数；累计 5 次无效举报 → 限制举报能力 |
| 举报风暴检测 | 同一策略 1 小时内 > 10 条举报 → 触发 ops.alert.triggered |

## 12. Quality Constraints

- **性能**：browseStrategies < 200ms p95；Leaderboard < 300ms p95；getPublishedStrategy < 300ms p95
- **安全**：发布内容 + 评论内容均经过 XSS / 敏感词过滤；搜索使用参数化查询
- **一致性**：clone_count / rating_avg / rating_count 定期校准（见 CC-09 §6.2）
- **隐私**：作者信息仅展示 display_name，不暴露 email
- **公平**：排行榜算法透明，基于公开指标（评分、克隆数、策略表现）
- **限流**：所有写操作有用户级 rate limit（见 §11.1）
- **可测试性**：
  - 单元测试：rating_avg 重算逻辑、Leaderboard 排序算法、clone 补偿 Saga
  - 安全测试：XSS payload 注入 → 验证 DOMPurify 过滤；参数化查询防 SQL 注入
  - 一致性测试：并发 clone → 验证 clone_count 原子递增 + 周度校准修正
  - Rate Limit 测试：超频写操作 → 验证 429 响应 + Retry-After header
  - AI 审核测试：mock AI content moderator，验证降级规则（AI 不可用时 fallback 人工审核队列）
  - Fixture：`packages/testing/fixtures/community.ts` 提供 PublishedStrategy + StrategyReview + LeaderboardEntry 样本

## 13. Extensibility Points

> **覆盖 QAR Gap**: QS-16, QS-17, QS-18

| 扩展点 | 当前实现 | 未来演进 |
|--------|----------|----------|
| 排行榜权重 | 硬编码 0.4/0.3/0.3 | M5+ 迁移为配置表，支持 A/B test |
| ML 个性化排序 | v3 fallback 规则排序（sort_by="recommended"） | M4+ 接入 LTR 模型，基于 UserBehaviorEvent 训练（见 CC-16） |
| 内容审核规则 | 内置敏感词列表 | M4+ 迁移为数据库管理的规则表，支持多语言 |
| 社交互动类型 | 评分 + 克隆 | M4+ 可扩展 follow author / bookmark strategy（需新增 Entity） |
| 策略模板 | 无 | M3+ 系统预置策略 (author_id = "system")，通过 Community 管理 |
| unlisted 策略 | 仅有 visibility 字段 | 直接链接可访问，browseStrategies 过滤 visibility="public" |

## 14. 安全加固规范

### 14.1 举报机器人检测

§11.2 的举报防滥用规则需增加自动化攻击检测：

| 检测维度 | 规则 | 处理 |
|----------|------|------|
| 举报速率 | 同一用户 5 分钟内 > 3 次举报不同策略 | 触发 CAPTCHA 验证 |
| 举报内容 | reason 字段字符数 < 10 或完全相同 | 标记为低质量，降低权重 |
| 账户年龄 | 注册 < 24h 的账户发起举报 | 不计入下架阈值（仍记录） |
| IP 关联 | 同一 IP 下 > 5 个不同账户举报同一策略 | 触发 ops.alert.triggered，暂停该 IP 举报能力 |

### 14.2 XSS 服务端强制过滤

§11 已定义 DOMPurify 过滤，此处明确服务端执行要求：

| 规则 | 说明 |
|------|------|
| 过滤位置 | **服务端写入前**过滤，不依赖前端过滤 |
| 过滤范围 | title, description, tags[], comment, strategy_content 所有自由文本字段 |
| 过滤库 | `sanitize-html`（服务端）；前端展示时额外 DOMPurify（纵深防御） |
| 允许标签 | 无（纯文本）；strategy_content 允许 Markdown 语法但剥离所有 HTML 标签 |
| 编码输出 | 所有输出字段经过 HTML entity 编码后返回 |

```typescript
// apps/api/modules/community/sanitize.ts
import sanitizeHtml from 'sanitize-html';

function sanitizeCommunityText(text: string): string {
  return sanitizeHtml(text, {
    allowedTags: [],          // 纯文本，不允许任何 HTML
    allowedAttributes: {},
    disallowedTagsMode: 'recursiveEscape',
  });
}

function sanitizeStrategyContent(content: string): string {
  return sanitizeHtml(content, {
    allowedTags: [],          // Markdown 源码不需要 HTML 标签
    allowedAttributes: {},
    disallowedTagsMode: 'recursiveEscape',
  });
}
```

### 14.3 AI 内容审核 Fallback 安全

当 AI 内容审核（CC-09 §2.1）不可用时的 fallback 行为：

| AI 审核状态 | Fallback 行为 | 说明 |
|-------------|--------------|------|
| AI 审核可用 | 正常流程：AI 判定 pass/reject | 标准路径 |
| AI 审核超时（>5s） | 基础规则审核通过 → 发布，标记 `ai_review: 'skipped'` | 不阻塞用户发布体验 |
| AI 审核返回 reject | 拒绝发布，返回原因 | 标准路径 |
| AI 审核服务不可用 | 基础规则审核通过 → 发布，标记 `ai_review: 'unavailable'` | 降级发布 |
| 降级发布后续处理 | `ai_review != 'pass'` 的内容进入异步审核队列，24h 内补审 | 运维任务 |

**安全约束**：降级发布的内容**不出现**在 Leaderboard 排行榜和"推荐"排序中，仅通过直接链接或时间排序可见，直到 AI 审核补审通过。

### 14.4 Rate Limit 分布式一致性

§11.1 的 rate limit 在多实例部署下需保证一致性：

| 阶段 | 实现方式 | 说明 |
|------|---------|------|
| v3 单实例 | 进程内滑动窗口计数器 | 精确 |
| 多实例 | Cloudflare KV 原子计数（key: `rl:{user_id}:{operation}:{window}`） | 最终一致（≤ 1s 延迟可接受） |

```typescript
// packages/infra/src/rate-limiter.ts
interface RateLimiter {
  check(key: string, limit: number, windowSeconds: number): Promise<{
    allowed: boolean;
    remaining: number;
    reset_at: number;
  }>;
}

// v3 实现：InMemoryRateLimiter（滑动窗口）
// 多实例实现：KVRateLimiter（固定窗口 + KV 原子 increment）
```

---

## 15. 跨模块接口契约

### 15.1 Community→Reporting 依赖方向（MOD-004/020）

M-10 依赖 M-07 的 `getStrategyPerformance` 获取绩效数据。为避免与 M-07 形成循环依赖，确立以下规则：

| 规则 | 说明 |
|------|------|
| 依赖方向 | M-10 → M-07（单向），M-07 不反向调用 M-10 的 API |
| M-07 校验需求 | M-07 需校验 strategy_id 是否已发布（当前通过 shared DB JOIN，见 M-07 §12.1） |
| 目标方案 | M-10 调用 `getStrategyPerformance` 时传入已校验的 `strategy_ids[]`，M-07 信任调用方 |
| DAG 合规 | 消除 M-07→M-10 反向依赖后，模块依赖图为 DAG（无环） |

```
依赖方向（合规 DAG）：
  M-10 Community ──query──> M-07 Reporting
  M-10 Community ──query──> M-03 Strategy
  M-10 Community ──query──> M-08 AI Orchestration
```

> **注意**：M-07 §7 中的 `published_strategies` 表 shared DB JOIN 是 v3 过渡方案。当 M-07 和 M-10 拆分数据库时，M-10 应提供 `getPublishedStrategyIds` RPC 接口，或 M-10 在调用 `getStrategyPerformance` 时预传入已校验的 id 列表。详见 M-07 §12.1。

### 15.2 克隆与评价滥用检测（MOD-014）

§11.2 覆盖了举报滥用，但克隆和评价操作也需防滥用：

| 滥用场景 | 检测规则 | 处理 |
|----------|---------|------|
| 批量克隆 | 同一用户 1 小时内克隆 > 5 个不同策略 | 触发 CAPTCHA + 降低后续克隆优先级 |
| 自评互评 | 同一 IP 下不同账户互相评 5 星 | 标记为可疑评价，不计入 rating_avg |
| 刷分攻击 | 同一策略 1 小时内收到 > 10 条 5 星评价（且评价者均为新账户） | 暂停该策略的评分更新 + ops.alert.triggered |
| 恶意低评 | 同一用户 1 小时内给 > 5 个不同策略 1 星评价 | 标记为可疑，评价权重降低 |

**实现位置**：`apps/api/modules/community/abuse-detector.ts`，在 `reviewStrategy` 和 `cloneStrategy` 命令处理后异步检查。检测结果记录到 AuditEvent，严重情况触发 `ops.alert.triggered`。

## 16. Open Questions

- [x] 排行榜算法细节？— 已定义：rating_avg * 0.4 + clone_count * 0.3 + report_performance * 0.3（见 CC-09 §6.1）
- [x] 是否需要 AI 辅助审核发布内容？— M4 阶段启用，fallback 机制已定义（见 CC-09 §2.1）
- [x] 是否支持策略评论（不仅是评分）？— 支持短评（<500字），经过 XSS + 敏感词过滤（见 §11）
- [x] 克隆后的策略是否保留与原策略的引用关系？— 是，通过 CloneRecord 追溯（见 CC-09 §5.3）
- [x] 是否支持私有发布（仅分享链接可见）？— visibility=unlisted 支持（见 §13）
- [ ] 策略模板（系统预置）是否通过 Community 管理？— 建议是，author_id = "system"，推迟到 M3+
