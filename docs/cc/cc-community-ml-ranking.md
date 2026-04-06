# CC-16: Community ML Personalized Ranking

> **关联文档**: [CC-09 Community Publication Flow](cc-community-publication-flow.md) · [M-10 Community Module](../modules/module-community.md) · [M-02 Identity Module](../modules/module-identity.md) · [CC-05 AI Orchestration Flow](cc-ai-orchestration-flow.md) · [JSON Schema Registry](../project/JSON_SCHEMA_REGISTRY.md) · [GLOSSARY](../GLOSSARY.md)

> 本文档定义策略社区的 ML 个性化排序协议，包括用户行为事件采集、特征向量定义、排序服务接口和集成方案。v3 定义完整 Schema + 接口，使用 fallback 规则排序；ML 模型 M4+ 上线。

---

## 1. 上下文与动机

1. **同质化排序**：当前 `browseStrategies`（CC-09 §3.1）对所有用户返回相同排序（rating / clones / recent），无法匹配不同用户的投资风格和兴趣
2. **硬编码权重**：排行榜评分公式（CC-09 §6.1）使用固定权重（rating 0.4 + clones 0.3 + performance 0.3），无法自适应不同市场阶段和用户群体
3. **行为数据未利用**：用户浏览停留、克隆模式、评分倾向蕴含丰富的偏好信号，当前未被采集和利用
4. **v3 目标**：定义完整的数据采集 + 特征 + 排序接口 Schema，使用 fallback 规则排序；ML 模型 M4+ 上线，基于 v3 采集的行为数据训练

---

## 2. UserBehaviorEvent Schema（行为事件采集）

```typescript
interface UserBehaviorEvent {
  event_id: string;
  user_id: string;
  event_type: BehaviorEventType;
  published_strategy_id: string;
  timestamp: string;              // ISO 8601
  metadata: Record<string, unknown>; // 事件类型特定数据
}

type BehaviorEventType =
  | 'strategy_view'        // 浏览策略详情页
  | 'strategy_view_dwell'  // 策略详情页停留（metadata.dwell_ms）
  | 'strategy_clone'       // 克隆策略（复用 community.strategy.cloned 事件）
  | 'strategy_review'      // 评分策略（复用 community.strategy.reviewed 事件）
  | 'strategy_share'       // 分享策略链接
  | 'search_click'         // 搜索结果中点击某策略（metadata.position, query）
  | 'leaderboard_click';   // 排行榜中点击某策略（metadata.rank, period）
```

### 2.1 采集规则

| 事件类型 | 来源 | 规则 |
|---------|------|------|
| `strategy_view` | 前端 M-01 | 进入策略详情页即上报 |
| `strategy_view_dwell` | 前端 M-01 | `dwell_ms ≥ 3000` 才记录（过滤无效浏览） |
| `strategy_clone` | BehaviorCollector | 监听 `community.strategy.cloned` 事件转化 |
| `strategy_review` | BehaviorCollector | 监听 `community.strategy.reviewed` 事件转化 |
| `strategy_share` | 前端 M-01 | 用户触发分享动作时上报 |
| `search_click` | 前端 M-01 | 含 `metadata.position`（点击位置）+ `metadata.query`（搜索词），用于 position bias 校正 |
| `leaderboard_click` | 前端 M-01 | 含 `metadata.rank`（排名位置）+ `metadata.period`（排行榜周期） |

### 2.2 存储与生命周期

- 所有事件异步写入，不影响主流程性能
- 存储到 `user_behavior_events` 表（append-only）
- 30 天 TTL 自动清理
- v3 阶段仅采集存储，为 M4+ 模型训练积累数据

---

## 3. StrategyFeatureVector Schema（策略侧特征）

```typescript
interface StrategyFeatureVector {
  published_strategy_id: string;
  computed_at: string;            // ISO 8601

  // 静态特征（发布时确定）
  tags: string[];
  risk_level: string;             // 来源策略的风险等级
  investment_horizon: string;     // 投资周期
  asset_class: string[];          // 资产类别

  // 动态特征（定期计算）
  rating_avg: number;
  rating_count: number;
  clone_count: number;
  clone_trend_7d: number;         // 近 7 天克隆增速（归一化 0-1）
  view_count_7d: number;          // 近 7 天浏览量
  report_performance: number;     // 来自 M-07 Reporting
  freshness_score: number;        // 基于 published_at 的新鲜度衰减
  author_reputation: number;      // 作者信誉分
}
```

### 3.1 计算方式

| 特征 | 计算公式 | 更新频率 |
|------|---------|---------|
| 静态特征（tags, risk_level, investment_horizon, asset_class） | 发布时从 StrategyVersion 内容提取 | 仅发布时 |
| rating_avg / rating_count / clone_count | 直接查询聚合 | 由 LeaderboardScheduler 同步计算（每日 03:00 UTC） |
| clone_trend_7d | `COUNT(clone_records WHERE created_at > 7d ago) / max(clone_trend_7d across all)` | 同上 |
| view_count_7d | `COUNT(user_behavior_events WHERE event_type='strategy_view' AND timestamp > 7d ago)` | 同上 |
| report_performance | 来自 M-07 StrategyPerformance（CC-09 §6.1） | 同上 |
| freshness_score | `exp(-0.01 × days_since_published)` | 同上 |
| author_reputation | 作者所有 active PublishedStrategy 的加权平均得分 | 同上 |

> **实现说明**：动态特征计算与 CC-09 §6.1 LeaderboardScheduler 合并执行，不引入独立的 scheduler。

---

## 4. UserPreferenceVector Schema（用户侧特征）

```typescript
interface UserPreferenceVector {
  user_id: string;
  computed_at: string;            // ISO 8601

  // 显式偏好（来自 UserProfile）
  risk_tolerance: string;         // conservative / moderate / aggressive
  experience_level: string;       // beginner / intermediate / advanced
  preferred_tags: string[];       // 用户设置的兴趣标签

  // 隐式偏好（来自行为统计）
  cloned_tags_distribution: Record<string, number>;   // 克隆过的策略标签分布
  reviewed_tags_distribution: Record<string, number>;  // 评分过的策略标签分布
  avg_cloned_risk_level: number;                       // 克隆策略的平均风险等级
  avg_dwell_time_ms: number;                           // 平均停留时长
  active_days_30d: number;                             // 近 30 天活跃天数
  clone_count_30d: number;                             // 近 30 天克隆次数
}
```

### 4.1 计算方式

| 特征类别 | 数据来源 | 更新频率 |
|---------|---------|---------|
| 显式偏好 | M-02 Identity Module → UserProfile | 实时（随 UserProfile 变更） |
| 隐式偏好 | `user_behavior_events` 聚合 | 由 UserPreferenceWorker 每日计算（04:00 UTC，在 LeaderboardScheduler 之后） |

### 4.2 冷启动处理

- 新用户无行为数据时，隐式偏好全部为零值
- 排序退化为全局排序（personalization_boost = 0）
- 随行为数据积累，个性化权重逐步生效

---

## 5. PersonalizedRankingRequest / Response

```typescript
// 排序请求（扩展现有 browseStrategies 输入）
interface PersonalizedRankingRequest {
  user_id: string;
  query?: string;                // 搜索关键词
  tags?: string[];               // 标签过滤
  limit: number;
  offset: number;
  ranking_mode: 'personalized' | 'global';  // 用户可切换
}

// 排序响应
interface PersonalizedRankingResponse {
  strategies: RankedStrategy[];
  ranking_mode: 'personalized' | 'global' | 'fallback';
  model_version?: string;        // ML 模型版本（fallback 时为 null）
}

interface RankedStrategy {
  published_strategy_id: string;
  relevance_score: number;       // 0-1，个性化相关度分数
  match_reasons: MatchReason[];  // 匹配原因（用于前端展示"为你推荐"标签）
}

type MatchReason =
  | 'risk_match'             // 风险偏好匹配
  | 'tag_affinity'           // 标签兴趣匹配
  | 'similar_users_liked'    // 相似用户喜欢（M4+ 协同过滤）
  | 'trending'               // 近期热门
  | 'high_performance'       // 高表现
  | 'new_and_promising';     // 新发布且表现良好
```

---

## 6. 排序算法接口

```typescript
interface RankingService {
  /**
   * v3 fallback: 使用规则排序
   * M4+: 接入 ML 模型
   */
  rank(
    request: PersonalizedRankingRequest,
    userProfile: UserPreferenceVector,
    candidates: StrategyFeatureVector[]
  ): Promise<PersonalizedRankingResponse>;
}
```

### 6.1 v3 Fallback 规则排序

保持现有全局排序逻辑 + 基础个性化增强：

```
base_score = rating_avg × 0.4 + normalize(clone_count) × 0.3 + report_performance × 0.3

personalization_boost =
  risk_match(user.risk_tolerance, strategy.risk_level) × 0.15
  + tag_affinity(user.cloned_tags_distribution, strategy.tags) × 0.10
  + freshness_score × 0.05

final_score = base_score × 0.7 + personalization_boost × 0.3
```

| 因子 | 计算逻辑 |
|------|---------|
| `risk_match` | 完全匹配=1.0，相邻等级=0.5，跨级=0.0 |
| `tag_affinity` | 用户克隆标签分布与策略标签的余弦相似度 |
| `freshness_score` | 来自 StrategyFeatureVector（§3） |

- 冷启动用户（无行为数据）：`personalization_boost = 0`，退化为全局排序（仅 base_score）
- `ranking_mode = 'global'`：跳过 personalization_boost，仅使用 base_score

### 6.2 M4+ ML 模型（占位接口）

> 以下为 M4+ 规划，不在 v3 实现。

- **模型类型**：Learning-to-Rank（LTR），输入 user+strategy 特征对，输出 relevance_score
- **训练数据**：v3 采集的 UserBehaviorEvent（clone 作为正样本，view-without-clone 作为负样本）
- **候选模型**：LightGBM / XGBoost pointwise ranking，或 listwise LambdaMART
- **部署**：待技术评估（见 OQ-16-04）

---

## 7. 与现有架构的集成

### 7.1 browseStrategies 扩展

```
现有流程：
  browseStrategies(sort_by, tags, search) → 按 sort_by 固定排序

扩展后流程：
  browseStrategies(sort_by, tags, search)
    │
    ├─ sort_by = "recommended"（新增选项）
    │   └─ 调用 RankingService.rank() → 个性化排序
    │       ├─ v3: fallback 规则排序
    │       └─ M4+: ML 模型排序
    │
    └─ sort_by = "rating" | "clones" | "recent"（现有）
        └─ 保持不变
```

- 新增 `sort_by: "recommended"` 选项，前端默认选中
- 用户可随时切换回 rating / clones / recent
- 前端 StrategyGallery Island 增加"为你推荐"标签和 match_reasons 展示

### 7.2 Leaderboard 不受影响

排行榜保持全局确定性排序（rating 0.4 + clones 0.3 + performance 0.3），不做个性化。原因：排行榜需公平透明，所有用户看到相同排名。

---

## 8. 数据流与时序

### 8.1 实时路径（用户请求）

```
User → browseStrategies(sort_by="recommended")
  → BFF 读取 UserPreferenceVector（缓存/DB）
  → BFF 读取候选 StrategyFeatureVector[]（缓存/DB）
  → RankingService.rank() → 排序结果
  → 返回 PersonalizedRankingResponse
```

### 8.2 离线路径（特征计算）

```
BehaviorCollector
  → user_behavior_events（append-only, 30d TTL）

LeaderboardScheduler（每日 03:00 UTC, 已有）
  → 计算 StrategyFeatureVector 动态特征
  → 更新缓存

UserPreferenceWorker（每日 04:00 UTC）
  → 聚合 user_behavior_events
  → 更新 UserPreferenceVector
```

### 8.3 性能约束

| 操作 | 延迟要求 |
|------|---------|
| `RankingService.rank()`（v3 fallback） | < 50ms |
| `UserPreferenceVector` 读取 | < 10ms（缓存） |
| `StrategyFeatureVector` 批量读取 | < 30ms（缓存） |
| 总 `browseStrategies(recommended)` | < 200ms p95（与现有性能约束一致） |

---

## 9. 隐私与透明度

1. **数据隔离**：UserBehaviorEvent 仅用于个性化排序，不暴露给其他用户
2. **用户控制**：用户可在 Settings 中关闭个性化推荐（ranking_mode 强制 global）
3. **可解释性**：match_reasons 向用户解释"为什么推荐这个策略"，提高算法透明度
4. **无协同过滤**：v3 不使用其他用户的私有数据做推荐（M4+ 评估）
5. **数据清理**：行为数据 30 天 TTL 自动清理

---

## 10. 适用场景边界

| 场景 | 是否启用 ML 排序 | 理由 |
|------|-----------------|------|
| browseStrategies（sort_by=recommended） | ✅ | 个性化搜索的主要入口 |
| getLeaderboard | ❌ | 排行榜保持全局确定性排序，公平透明 |
| getPublishedStrategy 相关推荐 | ⚠️ M4+ | 策略详情页的"相似策略"推荐，M4+ 实现 |
| Chat D3 社区域回复 | ❌ | Chat 使用 ChatContext.community_summary，不走搜索排序 |

---

## 11. Open Questions

| # | 问题 | 提议 | 状态 |
|---|------|------|------|
| OQ-16-01 | v3 fallback 规则排序中 personalization_boost 的权重（当前 0.3）是否合适 | 0.3 作为初始值，M4+ 通过 A/B test 优化 | Open |
| OQ-16-02 | 是否需要实现协同过滤（"相似用户也喜欢"） | v3 不实现；M4+ 评估数据量是否足够 | Open |
| OQ-16-03 | UserBehaviorEvent 是否需要更细粒度（如滚动深度、hover 等） | v3 采集基础事件；M4+ 根据模型需要扩展 | Open |
| OQ-16-04 | ML 模型的在线推理部署方式（Cloudflare Workers AI vs 外部推理服务） | 待技术评估 | Open |
