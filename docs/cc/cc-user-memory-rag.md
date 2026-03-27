# CC-17: 用户记忆 RAG 协议

> 定义用户在聊天和平台使用过程中产生的情绪数据和行为数据的采集、持久化、画像聚合和检索注入协议。使 AI 从无状态的单次响应进化为具备用户长期记忆的个性化投资顾问。

### 关联文档

| 文档 | 路径 |
|------|------|
| CC Spec Index | [CC_SPEC_INDEX.md](CC_SPEC_INDEX.md) |
| CC-05 AI Orchestration Flow | [cc-ai-orchestration-flow.md](cc-ai-orchestration-flow.md) |
| CC-11 Chat Intent Routing | [cc-chat-intent-routing.md](cc-chat-intent-routing.md) |
| CC-12 Chat Risk Evaluation | [cc-chat-risk-evaluation.md](cc-chat-risk-evaluation.md) |
| CC-13 Chat Structured Output | [cc-chat-structured-output.md](cc-chat-structured-output.md) |
| CC-15 Chat Emotion Adaptive | [cc-chat-emotion-adaptive.md](cc-chat-emotion-adaptive.md) |
| CC-16 Community ML Ranking | [cc-community-ml-ranking.md](cc-community-ml-ranking.md) |
| M-02 Identity & Access | [../modules/module-identity-access.md](../modules/module-identity-access.md) |
| M-08 AI Orchestration | [../modules/module-ai-orchestration.md](../modules/module-ai-orchestration.md) |
| ADR-008 Token Budget | [../adr/ADR-008-token-budget.md](../adr/ADR-008-token-budget.md) |
| GLOSSARY | [../GLOSSARY.md](../GLOSSARY.md) |

---

## 1. 上下文与动机

当前 Chat AI 是**无状态**的——每次请求仅靠 ChatContext（5 轮历史 + 实时聚合）理解用户。这导致：

- **情绪盲区**：CC-15 识别的 EmotionSignal 用完即弃（OQ-15-01），AI 无法感知用户长期情绪模式（如"此用户每当市场下跌就焦虑"）
- **行为盲区**：用户的实际投资行为模式（频繁调仓、决策犹豫、风险偏好偏移）完全未被捕获
- **声明偏差**：UserProfile 是静态声明（onboarding 填写），与用户实际行为可能有显著偏差——声称"moderate"风险偏好的用户可能实际行为非常激进
- **知识盲区**：AI 不知道用户对哪些概念不熟悉，无法主动提供教育内容

现有架构中的数据采集各有侧重：
- CC-15 定义情绪识别和实时响应，但**不持久化**
- CC-16 采集社区行为（strategy_view, clone, review），面向**搜索排序**
- CC-11 完成意图分类，但不记录用户的意图模式

**目标**：构建用户记忆层，让 AI 从"每次重新认识用户"进化为"了解用户的投资顾问"。

**v3 范围**：
- 定义完整的 Schema + 接口协议
- v3 开始采集 MemoryEvent 数据
- v3 使用 profile 模式检索（模板摘要，零额外 AI 调用）
- M3+ 升级为 semantic 模式（pgvector 语义检索）

---

## 2. MemoryEvent Schema（记忆事件采集）

### 2.1 核心 Schema

```typescript
interface MemoryEvent {
  event_id: string;                // UUID
  user_id: string;
  event_type: MemoryEventType;
  source: MemoryEventSource;
  timestamp: string;               // ISO 8601
  payload: MemoryEventPayload;     // 按 event_type 区分，见 §2.3
  session_id?: string;             // Chat session ID（chat 来源时）
  trace_id?: string;               // AIRun trace ID（可关联 AI 调用记录）
}

type MemoryEventSource = 'chat' | 'portfolio' | 'strategy' | 'task' | 'community';

type MemoryEventType =
  // 情绪类（来源：CC-15 EmotionSignal）
  | 'emotion_detected'             // 检测到 intensity ≥ moderate 的情绪
  // 行为类（来源：用户操作 + AI 交互）
  | 'decision_pattern'             // 用户做出投资决策（执行/拒绝/犹豫）
  | 'risk_behavior_deviation'      // 用户实际风险行为与 Profile 声明不一致
  | 'topic_interest'               // 用户反复关注某主题/资产/板块
  | 'strategy_attitude'            // 用户对 AI 策略建议的态度
  | 'task_completion_pattern'      // 任务执行模式（及时/拖延/跳过）
  | 'knowledge_gap';               // 用户表现出对某概念的困惑
```

### 2.2 采集规则

| 事件类型 | 触发来源 | 采集条件 | 采集方式 |
|----------|---------|----------|---------|
| `emotion_detected` | CC-15 EmotionSignal（ChatResponse.metadata） | `intensity ≥ moderate` | Chat BFF 后处理 |
| `decision_pattern` | CC-08 ExecutionIntent + ChatAction 用户交互 | 用户对 trade_propose/strategy_revise 的响应 | 事件监听 |
| `risk_behavior_deviation` | MemoryAnalyzer 对比分析 | UserProfile.risk_tolerance 与实际操作不一致 | 每日离线 |
| `topic_interest` | CC-11 意图分类 + 实体提取 | 同一主题/资产出现 ≥3 次 | 聚合后写入 |
| `strategy_attitude` | strategy.revise / ChatAction 用户响应 | 用户对 AI 策略建议的态度事件 | 事件监听 |
| `task_completion_pattern` | M-04 DailyTask.status.changed | 任务状态变更 | 事件监听 |
| `knowledge_gap` | CC-15 emotion=confused + CC-11 主题提取 | 困惑情绪 + 可识别主题 | Chat BFF 后处理 |

**通用规则**：
- 所有事件**异步写入**，不阻塞主流程
- 存储到 `memory_events` 表（append-only）
- **90 天 TTL**（比 CC-16 UserBehaviorEvent 的 30 天更长，记忆需要更持久）
- `conversation_context_summary` 等文本字段限制在 ≤50 tokens，不存原始对话内容

### 2.3 Payload 类型定义

```typescript
// 情绪事件
interface EmotionDetectedPayload {
  emotion_signal: EmotionSignal;           // CC-15 完整信号（→ CC-15 §2）
  conversation_context_summary: string;    // 触发情绪的对话摘要（≤50 tokens）
  market_context?: string;                 // 当时市场状态（如"市场大跌 -3.2%"）
}

// 决策模式
interface DecisionPatternPayload {
  decision_type: 'execute' | 'reject' | 'defer' | 'modify';
  related_action: string;                  // ChatAction.action_type（→ CC-13 §4）
  response_time_ms?: number;               // 从 AI 提议到用户决策的时间
  context_summary: string;                 // ≤50 tokens
}

// 风险行为偏差
interface RiskBehaviorDeviationPayload {
  declared_risk_tolerance: string;         // UserProfile 声明值
  observed_behavior: string;               // 观察到的实际行为描述
  deviation_direction: 'more_aggressive' | 'more_conservative';
  evidence: string;                        // ≤50 tokens
}

// 主题兴趣
interface TopicInterestPayload {
  topic: string;                           // 标准化主题标签
  mention_count: number;                   // 累计提及次数
  last_context: string;                    // ≤30 tokens
}

// 策略态度
interface StrategyAttitudePayload {
  attitude: 'adopt' | 'modify' | 'reject' | 'question';
  strategy_type: string;                   // 策略类型/标签
  reason_summary?: string;                 // ≤30 tokens
}

// 任务完成模式
interface TaskCompletionPatternPayload {
  pattern: 'on_time' | 'delayed' | 'skipped' | 'partial';
  task_type: string;                       // DailyTask 类型
  streak_count: number;                    // 连续同模式次数
}

// 知识缺口
interface KnowledgeGapPayload {
  topic: string;                           // 缺口主题
  confusion_indicator: string;             // 触发判断依据
  resolved: boolean;                       // 后续是否已通过教育内容解答
}
```

---

## 3. UserMemoryProfile Schema（用户记忆画像）

### 3.1 核心 Schema

```typescript
interface UserMemoryProfile {
  user_id: string;
  computed_at: string;                     // ISO 8601
  version: number;                         // 递增版本号

  // 情绪画像
  emotion_profile: {
    dominant_emotions: EmotionFrequency[];  // Top 3 高频情绪
    emotion_triggers: EmotionTrigger[];     // 已知情绪触发模式（≤5）
    avg_intensity: number;                  // 0-1 平均情绪强度
    volatility_score: number;              // 0-1 情绪波动度（标准差归一化）
  };

  // 行为画像
  behavior_profile: {
    actual_risk_tolerance: string;          // 基于行为推断：conservative / moderate / aggressive
    risk_deviation: number;                 // -1~1，正=实际更激进，负=更保守
    decision_speed: 'impulsive' | 'deliberate' | 'hesitant';
    strategy_adoption_rate: number;         // 0-1，AI 建议采纳率
    task_discipline_score: number;          // 0-1，任务按时完成率
    top_interests: string[];               // Top 5 关注主题/资产
    knowledge_gaps: string[];              // 已知知识缺口（≤5）
  };

  // 元数据
  data_points_count: number;               // 基于多少个 MemoryEvent 计算
  confidence: 'low' | 'medium' | 'high';   // 数据量→置信度
  first_event_at: string;                  // 最早记忆事件时间
  last_event_at: string;                   // 最近记忆事件时间
}

interface EmotionFrequency {
  emotion: string;                         // EmotionSignal.primary_emotion
  frequency: number;                       // 占比 0-1
  avg_intensity: number;                   // 该情绪的平均强度
  typical_context: string;                 // ≤20 tokens，典型触发场景
}

interface EmotionTrigger {
  trigger_pattern: string;                 // 如"市场下跌 >3%"、"持仓亏损 >10%"
  typical_emotion: string;                 // 该模式下的典型情绪
  confidence: number;                      // 0-1，模式置信度
}
```

### 3.2 计算方式

由 **MemoryProfileWorker** 每日计算（**05:00 UTC**，在 CC-16 UserPreferenceWorker 04:00 之后）：

| 字段 | 计算逻辑 |
|------|----------|
| `dominant_emotions` | 90 天内 emotion_detected 事件按 primary_emotion 分组，取 Top 3 |
| `emotion_triggers` | 将 (market_context, primary_emotion) 对频次统计，取 confidence > 0.5 的模式 |
| `avg_intensity` | emotion_detected 事件的 intensity 数值化平均（mild=0.33, moderate=0.67, strong=1.0） |
| `volatility_score` | intensity 序列的标准差归一化到 0-1 |
| `actual_risk_tolerance` | 加权推断：decision_pattern(execute) 偏激进操作 + risk_behavior_deviation 方向 |
| `risk_deviation` | declared vs actual 的差值映射（conservative=1, moderate=2, aggressive=3） |
| `decision_speed` | decision_pattern.response_time_ms 中位数：<10s=impulsive, 10s-60s=deliberate, >60s=hesitant |
| `strategy_adoption_rate` | strategy_attitude(adopt) / total strategy_attitude events |
| `task_discipline_score` | task_completion_pattern(on_time) / total task events |
| `top_interests` | topic_interest 按 mention_count 排序 Top 5 |
| `knowledge_gaps` | knowledge_gap(resolved=false) 的 topic 列表 |
| `confidence` | data_points_count: <10 → low, 10-50 → medium, >50 → high |

### 3.3 冷启动处理

新用户无记忆数据时：
- `confidence = 'low'`
- `emotion_profile` 所有字段为空数组/零值
- `behavior_profile.actual_risk_tolerance` = UserProfile.risk_tolerance（退化为声明值）
- `risk_deviation = 0`
- `user_memory_summary` 为空字符串，不占用 token

---

## 4. MemoryRetrievalRequest / Response

```typescript
// 记忆检索请求
interface MemoryRetrievalRequest {
  user_id: string;
  query_context: string;           // 当前对话上下文摘要（用于 M3+ 语义匹配）
  retrieval_mode: 'profile' | 'semantic' | 'hybrid';
  max_tokens: number;              // 输出 token 上限（默认 150）
}

// 记忆检索响应
interface MemoryRetrievalResponse {
  user_memory_summary: string;     // 自然语言摘要，直接注入 ChatContext
  profile_snapshot: UserMemoryProfile;  // 结构化画像（供程序逻辑使用）
  retrieval_mode: 'profile' | 'semantic' | 'fallback';
  relevant_memories?: RelevantMemory[];  // M3+ 语义检索命中的历史事件
}

interface RelevantMemory {
  event_id: string;
  event_type: MemoryEventType;
  relevance_score: number;         // 0-1，语义相似度
  summary: string;                 // ≤30 tokens
  timestamp: string;
}
```

---

## 5. MemoryService 接口

```typescript
interface MemoryService {
  /**
   * 异步记录记忆事件
   * 不阻塞调用方，写入 memory_events 表
   */
  record(event: MemoryEvent): Promise<void>;

  /**
   * 检索用户记忆，生成可注入 ChatContext 的自然语言摘要
   *
   * v3: profile 模式 — 读取 UserMemoryProfile → 模板拼接摘要
   * M3+: semantic 模式 — pgvector 向量检索 + profile 摘要
   * M3+: hybrid 模式 — profile 摘要 + Top-3 相关历史事件
   */
  retrieve(request: MemoryRetrievalRequest): Promise<MemoryRetrievalResponse>;

  /**
   * 用户请求清除全部记忆
   * 删除 memory_events + user_memory_profile + M3+ embeddings
   */
  clearMemory(user_id: string): Promise<void>;
}
```

### 5.1 v3 Retrieval 实现（profile 模式）

读取预计算的 `UserMemoryProfile`，使用模板将结构化画像转为自然语言摘要：

```
模板（≤150 tokens）：
---
用户画像：{experience_level}投资者，声明风险偏好{declared_risk}，
实际行为偏{deviation_direction}（偏差{risk_deviation}）。
决策风格：{decision_speed}，AI建议采纳率{adoption_rate}%。
近期情绪倾向{dominant_emotion_1}（强度{avg_intensity}），
{emotion_trigger ? "已知触发模式：" + trigger_pattern : ""}
主要关注：{top_interests.join("、")}。
任务纪律：{task_discipline_score}%按时完成。
{knowledge_gaps.length > 0 ? "可能对" + gaps + "概念不够熟悉。" : ""}
---
```

- 无需 AI 调用或向量计算
- 延迟 < 5ms（读取缓存/DB）
- `confidence = low` 时生成简化摘要（仅包含声明属性）

### 5.2 M3+ Retrieval 实现（semantic 模式）

- 使用嵌入模型（如 `text-embedding-3-small`，dim=1536）将 MemoryEvent.payload 摘要嵌入向量
- Neon PostgreSQL **pgvector** 扩展存储（与现有数据库一致，无额外基础设施）
- 检索时：`query_context` → 嵌入 → 余弦相似度 Top-K → `relevant_memories`
- hybrid 模式：profile 摘要（~100 tokens）+ Top-3 相关事件摘要（~50 tokens）

---

## 6. ChatContext 扩展

在现有 `ChatContext` 中新增可选字段（→ CC-11 §4, CC-05 §8）：

```typescript
interface ChatContext {
  // 现有字段保持不变
  conversation_history: { role: string; content: string; timestamp: string }[];
  user_profile: { experience_level: string; risk_tolerance: string; investment_horizon: string };
  active_strategy_summary?: string;
  portfolio_summary?: string;
  today_tasks_summary?: string;
  pending_approvals_count?: number;
  market_summary?: string;
  market_stale?: boolean;
  market_data_age_minutes?: number;
  latest_report_summary?: string;
  community_summary?: string;

  // 新增（CC-17）
  user_memory_summary?: string;    // ≤150 tokens，来自 MemoryService.retrieve()
}
```

### 6.1 Token 预算调整

| 字段 | 现有预算 | 调整后 | 说明 |
|------|---------|--------|------|
| `chat.respond` 总预算 | 1,300 tokens | **1,300 tokens（不变）** | 不增加成本 |
| `conversation_history` | ~500 tokens（5 轮） | ~400 tokens（4 轮）| 有记忆时减少 1 轮释放空间 |
| `user_memory_summary` | 不存在 | **150 tokens** | 新增 |
| 其他 context 字段 | ~300 tokens | ~300 tokens | 不变 |
| AI 输出 | ~500 tokens | ~450 tokens | 略减 |

**动态调整规则**：
- 有记忆（`user_memory_summary` 非空）：`conversation_history` 降至 4 轮
- 无记忆（冷启动用户）：保持 5 轮，不占用额外 token

### 6.2 PromptSpec 注入位置

在 `chat.respond` PromptSpec 系统提示词中，位于：
- **user_profile 属性之后**
- **conversation_history 之前**

```
## 用户记忆（User Memory）

以下是该用户的历史行为记忆摘要，用于个性化你的回复风格和建议方向。
记忆可能不完整（confidence 字段指示数据量），请适当参考但不过度依赖。

{user_memory_summary}
```

---

## 7. 数据流与时序

### 7.1 实时路径（记忆采集）

```
ChatResponse（chat.respond 完成后）
  │
  ├─ emotion_signal (intensity ≥ moderate)?
  │   └─ MemoryService.record(emotion_detected)
  │
  └─ ChatAction 用户交互（执行/拒绝/修改）?
      └─ MemoryService.record(decision_pattern)

CC-08 ExecutionIntent（approved/rejected）
  └─ MemoryService.record(decision_pattern)

M-04 DailyTask.status.changed
  └─ MemoryService.record(task_completion_pattern)

CC-11 意图分类（同一主题 ≥3 次）
  └─ MemoryService.record(topic_interest)

CC-15 emotion=confused + 主题可识别
  └─ MemoryService.record(knowledge_gap)
```

### 7.2 实时路径（记忆检索）

```
User → chat.respond 请求
  │
  ▼
Chat BFF: 并行组装 ChatContext
  ├─ conversation_history（现有）
  ├─ user_profile（现有）
  ├─ active_strategy_summary（现有）
  ├─ ...（其他现有字段）
  └─ MemoryService.retrieve(profile) → user_memory_summary  ← 新增
      │ v3: 读取 UserMemoryProfile → 模板拼接（<5ms）
      │ M3+: pgvector 语义检索 + profile（<30ms）
      ▼
  ChatContext（含 user_memory_summary）→ AI Orchestrator
```

### 7.3 离线路径

```
每日 03:00 UTC  CC-16 LeaderboardScheduler（已有）
每日 04:00 UTC  CC-16 UserPreferenceWorker（已有）
每日 05:00 UTC  CC-17 MemoryProfileWorker（新增）
                  → 聚合 memory_events（90 天）
                  → 计算 UserMemoryProfile
                  → 更新缓存
每日 05:30 UTC  CC-17 MemoryAnalyzer（新增）
                  → 对比 UserProfile.risk_tolerance vs 实际操作
                  → 生成 risk_behavior_deviation 事件

M3+ 每日 06:00 UTC  EmbeddingWorker
                  → 新 MemoryEvent → 生成嵌入向量
                  → 写入 pgvector
```

### 7.4 性能约束

| 操作 | 延迟要求 | 说明 |
|------|---------|------|
| `MemoryService.record()` | 异步，不阻塞 | fire-and-forget |
| `MemoryService.retrieve(profile)` | < 5ms | 读取预计算画像 |
| `MemoryService.retrieve(semantic)` | < 30ms | M3+ pgvector 查询 |
| `MemoryProfileWorker` | < 10s/user | 离线批处理 |
| 总 `chat.respond` 延迟增加 | < 10ms | 与其他 context 并行组装 |

---

## 8. 与现有架构的集成

### 8.1 与 CC-15 的关系

| 关注点 | CC-15 职责 | CC-17 职责 |
|--------|-----------|-----------|
| 情绪识别 | 实时识别 EmotionSignal | 不参与 |
| 实时响应适配 | 语气/风险/按钮调整 | 不参与 |
| 情绪持久化 | 不持久化（OQ-15-01） | **持久化** emotion_detected 事件 |
| 情绪趋势分析 | 不支持 | 聚合为 emotion_profile 画像 |

CC-17 **解决** OQ-15-01：通过 MemoryEvent 持久化 EmotionSignal，支持长期情绪趋势分析。

### 8.2 与 CC-16 的关系

| 维度 | CC-16 | CC-17 |
|------|-------|-------|
| 采集范围 | 社区行为（浏览/克隆/评分） | 全平台交互（情绪/决策/任务） |
| 用途 | 搜索个性化排序 | Chat AI 对话记忆 |
| 消费者 | RankingService | MemoryService → ChatContext |
| TTL | 30 天 | 90 天 |
| 重叠 | 无 | 无 |

两者**互补**：CC-16 让用户看到个性化的社区内容，CC-17 让 AI 给出个性化的对话回复。

### 8.3 与 CC-11 的关系

- CC-11 的意图分类结果是 CC-17 `topic_interest` 事件的来源之一
- CC-17 的 `user_memory_summary` 注入 ChatContext，但 CC-11 路由逻辑不受影响
- 意图分类（CC-11）→ 记忆采集（CC-17）→ 上下文注入（CC-17）→ AI 响应生成（CC-05）

### 8.4 与 ADR-008 的关系

- Token 预算总量**不变**（1,300 tokens）
- 通过动态调整 `conversation_history` 轮次（5→4）释放 ~150 tokens
- 冷启动用户不消耗额外 token

---

## 9. 隐私与用户控制

### 9.1 数据隔离

- 所有 `memory_events` 和 `user_memory_profile` 查询**必须** `WHERE user_id = ?`
- 记忆数据仅用于该用户自身的 AI 个性化，不暴露给其他用户
- 不使用其他用户的记忆数据做交叉推荐或协同过滤

### 9.2 用户控制

用户可在 Settings 中：

| 控制项 | 默认值 | 说明 |
|--------|--------|------|
| `memory_enabled` | `true` | 开关记忆功能（关闭后停止采集+检索） |
| 查看记忆画像 | — | 展示 UserMemoryProfile 的可视化摘要 |
| 清除全部记忆 | — | 调用 `MemoryService.clearMemory()`，不可恢复 |

### 9.3 数据安全

- MemoryEvent 中**不存储原始对话内容**，仅存 ≤50 tokens 的摘要
- `memory_events` 90 天 TTL 自动清理
- `clearMemory()` 同时删除：memory_events + user_memory_profile + M3+ embeddings
- 用户数据导出/删除请求（GDPR 合规）必须包含记忆数据（→ OQ-17-04）

---

## 10. 适用场景边界

| 场景 | 是否启用记忆 | 采集 | 检索 | 理由 |
|------|-------------|------|------|------|
| `chat.respond`（D1-D5 全域） | ✅ | ✅ | ✅ | Chat 是记忆的主要来源和消费者 |
| `strategy.generate` | ⚠️ M3+ | ❌ | ✅ | 可读取记忆辅助策略生成（如了解用户实际风险偏好） |
| `strategy.revise` | ⚠️ 仅采集 | ✅ | ❌ | 采集 strategy_attitude 事件 |
| `report.generate` | ⚠️ M3+ | ❌ | ✅ | 报告可引用行为画像（如"您本月决策速度偏快"） |
| CC-08 Execution Approval | ⚠️ 仅采集 | ✅ | ❌ | 采集 decision_pattern 事件 |
| M-04 Task 状态变更 | ⚠️ 仅采集 | ✅ | ❌ | 采集 task_completion_pattern 事件 |
| browseStrategies（CC-16） | ❌ | ❌ | ❌ | 社区搜索使用 CC-16 独立个性化排序 |
| Leaderboard | ❌ | ❌ | ❌ | 排行榜保持全局确定性排序 |

---

## 11. Open Questions

| OQ-ID | 问题 | 当前立场 | 预计评估时间 |
|-------|------|----------|-------------|
| OQ-17-01 | pgvector 嵌入维度选择（1536 vs 768 vs 384） | 1536（text-embedding-3-small 原生维度）；M3+ 评估降维以降低存储成本 | M3 |
| OQ-17-02 | MemoryEvent 是否需要用户手动标记重要性（如"记住这个偏好"） | v3 不支持；全自动采集。M3+ 评估用户手动标记 | M3+ |
| OQ-17-03 | user_memory_summary 是否需要 AI 生成（而非模板拼接） | v3 模板拼接（零额外 AI 调用，零延迟）；M3+ 评估 AI 摘要的质量提升是否值得额外成本 | M3+ |
| OQ-17-04 | 记忆数据是否纳入用户数据导出/删除请求（GDPR 合规） | 必须支持；clearMemory() 包含完全删除能力 | M2 |
