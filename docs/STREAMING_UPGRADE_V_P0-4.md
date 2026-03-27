# 流式会话升级 — Version P0-4 (Full)

**适用规模**: 1,000 – 10,000+ 用户
**追加月成本**: ~$400-900
**总工期**: 16 周（含 P0-1 的 4 周 + P0-2 的 5 周）
**前置**: P0-2 已完成
**核心价值**: Flink 实时流处理 + 风控告警 + 用户画像 + Data Lake + 事件回放 + Admin 报表

---

## 0. 版本定位

```
┌──────────────┬────────────────────┬──────────────────────────────────────┐
│  P0-1 (done) │  P0-2 (done)       │  P0-4 增量 (本版本)                  │
│  Phase 0+1   │  Phase 1.5+2       │  Phase 3 + Phase 4                  │
│  Redis+OTel  │  Kafka+服务拆分     │  Flink + Data Lake + Admin          │
│  4 周        │  5 周              │  +7 周                               │
└──────────────┴────────────────────┴──────────────────────────────────────┘
```

**从 P0-2 继承**:
- Redis Session Store + Write-through
- OTel 全链路 tracing
- Kafka 8 topic 事件管道 + EventBus 桥接
- SessionService + OrchestratorService 逻辑拆分
- 多卡片 SSE + 前端断线重连
- HSM 不变性 + 200+ 回归测试

**本版本新增**:
- 5 个 Flink SQL Job（意图分析、会话质量、用户画像、风控、卡片分析）
- 实时告警回路（Flink → Kafka alerts → Notification Service）
- 用户画像实时聚合 → AI 上下文注入
- Data Lake（Parquet → S3/MinIO → OLAP）
- 事件回放 API
- Admin 管理后台报表

---

## 1. 成本明细

| 组件 | P0-2 已有 | P0-4 新增 | 月成本 (1K 用户) | 月成本 (10K 用户) |
|------|----------|----------|-----------------|------------------|
| Upstash Redis | ✅ | — | $30-50 | $50-100 |
| Upstash Kafka | ✅ | 流量增加 | $60-100 | $100-200 |
| Grafana Cloud | ✅ | — | $0-30 | $30-100 |
| **AWS Managed Flink** | — | ✅ | $50-100 (1 KPU) | $100-300 (3 KPU) |
| **S3 / MinIO** | — | ✅ | $5-10 | $20-50 |
| **ClickHouse Cloud / TimescaleDB** | — | ✅ | $50-100 | $100-200 |
| **合计** | | | **$195-390** | **$400-950** |

> **降级方案**: 如果 Flink 成本过高，Phase 3 可用 Node.js 消费者替代（功能降级但成本减 $50-300）。

---

## 2. 架构拓扑 (P0-4 完整)

```
Client (Browser)
  │
  │  SSE (card_directive / card_patch / 重连) + REST
  ▼
┌──────────────────────────────────────────────────────────┐
│  Fastify API (逻辑拆分，单/多进程部署)                      │
│                                                            │
│  SessionService ──→ OrchestratorService                    │
│       │                     │                               │
│  ISessionStore         AI Orchestrator                      │
│  (Redis)               (Anthropic/OpenAI)                   │
│       │                     │                               │
│       ▼                     ▼                               │
│  ┌──────────────────────────────────────────────────┐      │
│  │  StreamBus (Upstash Kafka) — 8 topics            │      │
│  │  + EventBus Bridge (domain events → Kafka)       │      │
│  └───────────────────────┬──────────────────────────┘      │
│                          │                                   │
│  ┌───────────────────────▼────────────────────────┐        │
│  │  Alert Consumer (Kafka → Notification Service)  │        │
│  └─────────────────────────────────────────────────┘        │
│                                                              │
│  ┌─────────────────────────────────────────────────┐        │
│  │  User Profile Reader (Redis/PG → AI Context)    │        │
│  └─────────────────────────────────────────────────┘        │
│                                                              │
│  OTel SDK ──→ Grafana Cloud                                  │
└──────────────────────────────────────────────────────────────┘
          │
          ▼
┌─────────────────────────────────────────────────────┐
│  Flink Cluster (AWS Managed / 自建)                  │
│                                                       │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────┐ │
│  │ intent      │  │ session      │  │ user       │ │
│  │ analytics   │  │ quality      │  │ profile    │ │
│  │ .sql        │  │ .sql         │  │ agg.sql    │ │
│  └──────┬──────┘  └──────┬───────┘  └─────┬──────┘ │
│         │                │                 │         │
│  ┌──────▼──────┐  ┌──────▼───────┐        │         │
│  │ risk        │  │ card usage   │        │         │
│  │ detection   │  │ analytics    │        │         │
│  │ .sql        │  │ .sql         │        │         │
│  └──────┬──────┘  └──────┬───────┘        │         │
│         │                │                 │         │
│  ┌──────▼────────────────▼─────────────────▼──────┐ │
│  │  Flink Sinks                                    │ │
│  │  ▸ Kafka alert topics (real-time)               │ │
│  │  ▸ Redis (user profiles)                        │ │
│  │  ▸ S3/MinIO Parquet (Data Lake)                 │ │
│  └─────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────┘
          │
          ▼
┌──────────────────────────────────────────────┐
│  Data Lake + OLAP                             │
│                                                │
│  S3/MinIO (Parquet) ──→ ClickHouse/TimescaleDB │
│                              │                  │
│                              ▼                  │
│                     Admin Dashboard (报表)       │
└──────────────────────────────────────────────────┘
```

---

## 3. Phase 3 — Flink 流处理 + 实时分析（Week 10-12）

### 3.1 Flink 部署方案

**推荐**: AWS Managed Apache Flink (Kinesis Data Analytics)

| 配置 | 1K 用户 | 10K 用户 |
|------|---------|----------|
| KPU 数 | 1 | 2-3 |
| Parallelism | 2 | 4-6 |
| Checkpoint 间隔 | 60s | 60s |
| State Backend | RocksDB | RocksDB |
| Checkpoint Storage | S3 | S3 |

**替代方案** (成本敏感):

Node.js Kafka Consumer 替代 Flink（功能降级但可行）：

```typescript
// packages/streaming/src/consumers/intent-analytics-consumer.ts
// 使用 KafkaJS 消费 chat.semantic topic，用 Node.js 聚合
// 优点: 零额外基础设施
// 缺点: 无 exactly-once、无 checkpoint、窗口聚合需手动实现

export class IntentAnalyticsConsumer {
  private windows = new Map<string, AggregationWindow>();

  async start(streamBus: StreamBus): Promise<void> {
    await streamBus.subscribe('chat.semantic', 'intent-analytics', async (msg) => {
      const { userId, intent, confidence } = msg.value as SemanticEventMessage;
      this.aggregate(userId, intent, confidence, msg.timestamp);
    });
  }

  private aggregate(userId: string, intent: string, confidence: number, ts: number): void {
    // 简化版窗口聚合 (5 分钟滚动窗口)
    const windowKey = `${userId}:${Math.floor(ts / 300000)}`;
    // ... 累加 intent 计数、检测震荡模式 ...
  }
}
```

### 3.2 Flink SQL Job 1: 意图模式分析 (`intent-analytics.sql`)

```sql
-- ── Source: chat.semantic ──
CREATE TABLE chat_semantic (
    userId STRING,
    conversationId STRING,
    intent STRING,
    confidence DOUBLE,
    flow_id STRING,
    language STRING,
    trace_id STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.semantic',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Sink: 意图震荡告警 ──
CREATE TABLE intent_oscillation_alerts (
    userId STRING,
    distinct_intents BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.intent-oscillation',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json'
);

-- 5 分钟内 intent 变化 > 5 种 → 用户可能困惑
INSERT INTO intent_oscillation_alerts
SELECT
    userId,
    COUNT(DISTINCT intent) AS distinct_intents,
    TUMBLE_START(event_time, INTERVAL '5' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '5' MINUTE) AS window_end
FROM chat_semantic
GROUP BY userId, TUMBLE(event_time, INTERVAL '5' MINUTE)
HAVING COUNT(DISTINCT intent) > 5;

-- ── Sink: 低置信度告警 ──
CREATE TABLE low_confidence_alerts (
    userId STRING,
    avg_confidence DOUBLE,
    low_count BIGINT,
    total_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.low-confidence',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json'
);

-- 10 分钟内平均置信度 < 0.5 → 语义识别可能需要改进
INSERT INTO low_confidence_alerts
SELECT
    userId,
    AVG(confidence) AS avg_confidence,
    COUNT(CASE WHEN confidence < 0.5 THEN 1 END) AS low_count,
    COUNT(*) AS total_count,
    TUMBLE_START(event_time, INTERVAL '10' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '10' MINUTE) AS window_end
FROM chat_semantic
GROUP BY userId, TUMBLE(event_time, INTERVAL '10' MINUTE)
HAVING AVG(confidence) < 0.5 AND COUNT(*) >= 5;
```

### 3.3 Flink SQL Job 2: 会话质量评分 (`session-quality.sql`)

```sql
-- ── Source: chat.responses ──
CREATE TABLE chat_responses (
    userId STRING,
    conversationId STRING,
    response_type STRING,   -- 'text' | 'card' | 'error'
    card_type STRING,
    tokens_used INT,
    latency_ms INT,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '10' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.responses',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Sink: 会话质量分数 (每 15 分钟滚动) ──
CREATE TABLE session_quality_scores (
    conversationId STRING,
    card_success_rate DOUBLE,
    avg_latency_ms DOUBLE,
    p95_latency_ms DOUBLE,
    error_rate DOUBLE,
    total_turns INT,
    quality_score DOUBLE,       -- 综合评分 0-100
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.quality-scores',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json'
);

INSERT INTO session_quality_scores
SELECT
    conversationId,
    CAST(COUNT(CASE WHEN card_type IS NOT NULL THEN 1 END) AS DOUBLE) /
      NULLIF(COUNT(*), 0) AS card_success_rate,
    AVG(latency_ms) AS avg_latency_ms,
    PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95_latency_ms,
    CAST(COUNT(CASE WHEN response_type = 'error' THEN 1 END) AS DOUBLE) /
      NULLIF(COUNT(*), 0) AS error_rate,
    CAST(COUNT(*) AS INT) AS total_turns,
    -- 综合评分: 卡片成功率 40% + 延迟达标率 30% + 无错率 30%
    (CAST(COUNT(CASE WHEN card_type IS NOT NULL THEN 1 END) AS DOUBLE) /
      NULLIF(COUNT(*), 0)) * 40
    + (1.0 - LEAST(AVG(latency_ms) / 15000.0, 1.0)) * 30
    + (1.0 - CAST(COUNT(CASE WHEN response_type = 'error' THEN 1 END) AS DOUBLE) /
      NULLIF(COUNT(*), 0)) * 30
    AS quality_score,
    TUMBLE_START(event_time, INTERVAL '15' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '15' MINUTE) AS window_end
FROM chat_responses
GROUP BY conversationId, TUMBLE(event_time, INTERVAL '15' MINUTE);
```

### 3.4 Flink SQL Job 3: 用户画像聚合 (`user-profile-aggregation.sql`)

```sql
-- ── Sink: Redis (UPSERT) ──
CREATE TABLE user_profiles (
    userId STRING,
    top_intents STRING,           -- JSON array: [{"intent":"analyze-stock","count":42}, ...]
    active_hours STRING,          -- JSON array: [0,0,0,...,15,23,18,...] (24 slots)
    preferred_language STRING,    -- 'zh' | 'en' | 'mixed'
    risk_preference STRING,       -- 'conservative' | 'moderate' | 'aggressive' | null
    unique_card_types BIGINT,
    total_messages BIGINT,
    avg_session_length DOUBLE,
    last_active TIMESTAMP(3),
    PRIMARY KEY (userId) NOT ENFORCED
) WITH (
    'connector' = 'redis',
    'host' = '${REDIS_HOST}',
    'command' = 'HSET',
    'key-prefix' = 'user-profile:'
);

-- 每小时滚动聚合 → UPSERT to Redis
INSERT INTO user_profiles
SELECT
    s.userId,
    -- top 5 intents (JSON aggregation)
    LISTAGG(DISTINCT s.intent) AS top_intents,  -- 简化版，生产中用 UDF
    -- active hours
    CAST(EXTRACT(HOUR FROM s.event_time) AS STRING) AS active_hours,
    -- preferred language (majority vote)
    CASE
      WHEN COUNT(CASE WHEN s.language = 'zh' THEN 1 END) > COUNT(CASE WHEN s.language = 'en' THEN 1 END)
      THEN 'zh' ELSE 'en'
    END AS preferred_language,
    -- risk preference (from slots, last non-null)
    NULL AS risk_preference,  -- 需要 LAST_VALUE UDF
    COUNT(DISTINCT c.card_type) AS unique_card_types,
    COUNT(*) AS total_messages,
    0.0 AS avg_session_length,  -- 需要 session gap 分析
    MAX(s.event_time) AS last_active
FROM chat_semantic s
LEFT JOIN chat_responses c ON s.conversationId = c.conversationId
    AND s.event_time BETWEEN c.event_time - INTERVAL '30' SECOND AND c.event_time + INTERVAL '30' SECOND
GROUP BY s.userId, TUMBLE(s.event_time, INTERVAL '1' HOUR);
```

### 3.5 Flink SQL Job 4: 风控规则 (`risk-detection.sql`)

```sql
-- ── Source: chat.commands ──
CREATE TABLE chat_commands (
    userId STRING,
    conversationId STRING,
    command STRING,
    module STRING,
    success BOOLEAN,
    duration_ms INT,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.commands',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Alert: 短时间多次策略修改 (>3 次/10min) ──
CREATE TABLE rapid_strategy_alerts (
    userId STRING,
    modify_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.rapid-strategy',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json'
);

INSERT INTO rapid_strategy_alerts
SELECT
    userId,
    COUNT(*) AS modify_count,
    TUMBLE_START(event_time, INTERVAL '10' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '10' MINUTE) AS window_end
FROM chat_commands
WHERE command IN ('generate-strategy', 'strategy-refine', 'strategy-update')
GROUP BY userId, TUMBLE(event_time, INTERVAL '10' MINUTE)
HAVING COUNT(*) > 3;

-- ── Alert: 高频命令执行 (>20 commands/5min) ──
CREATE TABLE command_flood_alerts (
    userId STRING,
    cmd_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.command-flood',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json'
);

INSERT INTO command_flood_alerts
SELECT
    userId,
    COUNT(*) AS cmd_count,
    TUMBLE_START(event_time, INTERVAL '5' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '5' MINUTE) AS window_end
FROM chat_commands
GROUP BY userId, TUMBLE(event_time, INTERVAL '5' MINUTE)
HAVING COUNT(*) > 20;
```

### 3.6 Flink SQL Job 5: 卡片使用分析 (`card-usage-analytics.sql`)

```sql
-- ── Source: chat.cards ──
CREATE TABLE chat_cards (
    conversationId STRING,
    card_type STRING,
    rendering_mode STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '10' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.cards',
    'properties.bootstrap.servers' = '${KAFKA_BROKERS}',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Sink: 每小时卡片使用统计 → Data Lake ──
CREATE TABLE card_usage_hourly (
    card_type STRING,
    usage_count BIGINT,
    react_count BIGINT,
    html_bridge_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'filesystem',
    'path' = 's3://intellinvest-datalake/card-usage/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB'
);

INSERT INTO card_usage_hourly
SELECT
    card_type,
    COUNT(*) AS usage_count,
    COUNT(CASE WHEN rendering_mode = 'react' THEN 1 END) AS react_count,
    COUNT(CASE WHEN rendering_mode = 'html_bridge' THEN 1 END) AS html_bridge_count,
    TUMBLE_START(event_time, INTERVAL '1' HOUR) AS window_start,
    TUMBLE_END(event_time, INTERVAL '1' HOUR) AS window_end
FROM chat_cards
GROUP BY card_type, TUMBLE(event_time, INTERVAL '1' HOUR);
```

### 3.7 Alert Consumer（告警回路）

```typescript
// apps/api/src/consumers/alert-consumer.ts

const ALERT_TOPICS = [
  'chat.alerts.rapid-fire',          // 已有 (Flink CEP)
  'chat.alerts.intent-oscillation',  // 新增
  'chat.alerts.low-confidence',      // 新增
  'chat.alerts.rapid-strategy',      // 新增
  'chat.alerts.command-flood',       // 新增
];

export class AlertConsumer {
  constructor(
    private streamBus: StreamBus,
    private notificationRepo: NotificationRepository,
    private logger: Logger,
  ) {}

  async start(): Promise<void> {
    for (const topic of ALERT_TOPICS) {
      await this.streamBus.subscribe(topic, 'alert-consumer', async (msg) => {
        const alert = msg.value as AlertPayload;
        this.logger.warn({ topic, alert }, 'Alert triggered');

        // 1. 持久化告警
        await this.notificationRepo.create({
          userId: alert.userId,
          type: 'system_alert',
          title: this.formatAlertTitle(topic),
          message: this.formatAlertMessage(topic, alert),
          severity: this.getSeverity(topic),
        });

        // 2. 如果是 CRITICAL → 推送到 admin
        if (this.getSeverity(topic) === 'critical') {
          // 推送到 admin notification channel
        }
      });
    }
  }

  private getSeverity(topic: string): 'info' | 'warning' | 'critical' {
    if (topic.includes('command-flood') || topic.includes('rapid-fire')) return 'critical';
    if (topic.includes('rapid-strategy')) return 'warning';
    return 'info';
  }
}
```

**工作量**: 6h

### 3.8 用户画像注入 AI 上下文

```typescript
// apps/api/src/services/orchestrator/context-builder.ts — 扩展

export class ContextBuilder {
  constructor(private redis: Redis) {}

  async buildUserProfile(userId: string): Promise<string> {
    const profile = await this.redis.hgetall(`user-profile:${userId}`);
    if (!profile || !profile.top_intents) return '';

    return `\n\nUser behavior profile:
- Top interests: ${profile.top_intents}
- Preferred language: ${profile.preferred_language ?? 'en'}
- Risk preference: ${profile.risk_preference ?? 'unknown'}
- Experience level: ${this.inferExperience(profile)}
- Active since: ${profile.last_active}`;
  }

  private inferExperience(profile: Record<string, string>): string {
    const cardTypes = parseInt(profile.unique_card_types ?? '0');
    const messages = parseInt(profile.total_messages ?? '0');
    if (cardTypes > 15 && messages > 200) return 'advanced';
    if (cardTypes > 5 && messages > 50) return 'intermediate';
    return 'beginner';
  }
}
```

**集成点**: OrchestratorService.buildContext() 中注入 userProfile string。

**工作量**: 4h

### 3.9 Phase 3 交付物 & 验收

| # | 交付物 | 验收条件 |
|---|--------|---------|
| 1 | 5 个 Flink SQL Job 部署 | Flink Dashboard 显示 RUNNING |
| 2 | Flink checkpoint 正常 | 连续 1h 无 checkpoint 失败 |
| 3 | Alert Consumer 运行 | 触发测试告警 → 通知创建成功 |
| 4 | 用户画像 Redis 写入 | `HGETALL user-profile:{id}` 有数据 |
| 5 | AI 上下文注入画像 | OTel trace 显示 profile 注入 |
| 6 | card-usage Parquet 文件 | S3 bucket 有 .parquet 文件 |
| 7 | 告警规则 (Phase 3 级) | Flink job restart → Slack 通知 |

---

## 4. Phase 4 — Data Lake + 事件回放 + Admin 报表（Week 13-16）

### 4.1 Data Lake Pipeline

```
Kafka topics ──→ Flink FileSystem Sink ──→ S3/MinIO (Parquet)
                                                │
                                                ▼
                                       ClickHouse / TimescaleDB
                                                │
                                                ▼
                                          Admin Dashboard
```

**Flink → Parquet Sink 配置** (所有 topic 统一):

```sql
-- ── 通用 Data Lake Sink 模板 ──
CREATE TABLE datalake_chat_semantic (
    userId STRING,
    conversationId STRING,
    intent STRING,
    confidence DOUBLE,
    language STRING,
    trace_id STRING,
    event_time TIMESTAMP(3)
) WITH (
    'connector' = 'filesystem',
    'path' = 's3://intellinvest-datalake/chat-semantic/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

-- 按天分区写入
INSERT INTO datalake_chat_semantic
SELECT userId, conversationId, intent, confidence, language, trace_id, event_time
FROM chat_semantic;
```

重复以上模式为 `chat.state-changes`、`chat.responses`、`chat.commands`、`chat.cards` 创建 sink。

**工作量**: 8h (5 个 sink + S3 配置)

### 4.2 OLAP 查询层

**推荐**: ClickHouse Cloud（或 PostgreSQL + TimescaleDB 扩展复用已有 Neon）

**ClickHouse 建表** (从 Parquet 外部表读取):

```sql
-- ClickHouse: 从 S3 Parquet 创建外部表
CREATE TABLE chat_semantic_lake
ENGINE = S3('s3://intellinvest-datalake/chat-semantic/**/*.parquet', 'Parquet')
AS SELECT * FROM s3(...);

-- 或创建物化视图 (定期刷新)
CREATE MATERIALIZED VIEW mv_intent_daily
ENGINE = SummingMergeTree()
ORDER BY (intent, day)
AS SELECT
    intent,
    toDate(event_time) AS day,
    count() AS cnt,
    avg(confidence) AS avg_confidence
FROM chat_semantic_lake
GROUP BY intent, day;
```

**TimescaleDB 替代方案** (复用 Neon PG):

```sql
-- 在现有 PostgreSQL 中启用 TimescaleDB 扩展
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- 创建时序表
CREATE TABLE analytics.chat_semantic (
    time TIMESTAMPTZ NOT NULL,
    user_id TEXT,
    conversation_id TEXT,
    intent TEXT,
    confidence DOUBLE PRECISION,
    language TEXT
);

SELECT create_hypertable('analytics.chat_semantic', 'time');

-- 连续聚合
CREATE MATERIALIZED VIEW analytics.intent_hourly
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', time) AS bucket,
    intent,
    count(*) AS cnt,
    avg(confidence) AS avg_confidence
FROM analytics.chat_semantic
GROUP BY bucket, intent;
```

**工作量**: 10h (建表 + 查询视图 + 数据导入脚本)

### 4.3 事件回放 API

```typescript
// apps/api/src/modules/admin/replay-routes.ts

export async function replayRoutes(app: FastifyInstance, container: Container) {
  // GET /v3/admin/conversations/:id/replay
  app.get('/v3/admin/conversations/:id/replay', {
    preHandler: [requireRole('admin')],
  }, async (request, reply) => {
    const { id: conversationId } = request.params as { id: string };

    // 从 Kafka chat.state-changes topic 回放 (30 天保留)
    const events: StateChangeMessage[] = [];

    // 方案 A: Kafka consumer (从 earliest offset, filter by key)
    // 方案 B: 从 Data Lake Parquet 查询 (更可靠)

    // 使用 ClickHouse/TimescaleDB 查询
    const stateChanges = await container.analyticsDb.query(`
      SELECT * FROM analytics.chat_state_changes
      WHERE conversation_id = $1
      ORDER BY time ASC
    `, [conversationId]);

    return ok(request, {
      conversation_id: conversationId,
      events: stateChanges.rows,
      total_turns: stateChanges.rows.length,
    });
  });

  // GET /v3/admin/conversations/:id/replay/stream (SSE 实时回放)
  app.get('/v3/admin/conversations/:id/replay/stream', {
    preHandler: [requireRole('admin')],
  }, async (request, reply) => {
    reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream' });

    const events = await getReplayEvents(conversationId);
    for (const event of events) {
      reply.raw.write(`event: state_change\ndata: ${JSON.stringify(event)}\n\n`);
      await new Promise(r => setTimeout(r, 500)); // 模拟实时回放速度
    }
    reply.raw.write(`event: replay_end\ndata: {}\n\n`);
    reply.raw.end();
  });
}
```

**工作量**: 8h

### 4.4 Admin Dashboard 报表

**新增页面**: `/admin/analytics` (Astro page + React islands)

| 报表 | 数据源 | 刷新频率 |
|------|--------|---------|
| 意图分布热力图 | `mv_intent_daily` | 每日 |
| 会话质量趋势 | `chat.quality-scores` | 15 分钟 |
| 用户活跃度 | `user-profiles` (Redis) | 实时 |
| 卡片使用排行 | `card_usage_hourly` | 每小时 |
| AI 成本趋势 | `chat.metrics` | 每日 |
| 告警历史 | `notifications` (DB) | 实时 |
| 会话回放入口 | replay API | 按需 |

**技术栈**: Astro page + React island + Recharts/Tremor 图表库

**Admin API 端点**:

```
GET /v3/admin/analytics/intent-distribution?period=7d
GET /v3/admin/analytics/session-quality?period=24h
GET /v3/admin/analytics/card-usage?period=7d
GET /v3/admin/analytics/ai-cost?period=30d
GET /v3/admin/analytics/alerts?severity=critical&limit=50
GET /v3/admin/conversations/:id/replay
GET /v3/admin/conversations/:id/replay/stream
```

**工作量**: 20h (API 端点 8h + 前端报表 12h)

### 4.5 GDPR 数据清洗

```typescript
// apps/api/src/services/data-cleanup.ts

export class DataCleanupService {
  constructor(
    private redis: Redis,
    private analyticsDb: AnalyticsDB,
    private logger: Logger,
  ) {}

  /** 用户删除请求 — 清理所有个人数据 */
  async deleteUserData(userId: string): Promise<void> {
    // 1. Redis Session Store
    const sessionKeys = await this.redis.keys(`session:*`);
    // Filter by userId in session state (需要扫描，或维护 userId → convId 索引)

    // 2. Redis User Profile
    await this.redis.del(`user-profile:${userId}`);

    // 3. Kafka: 发送 tombstone (compacted topics)
    // 或等待 TTL 过期 (7-30 天)

    // 4. Data Lake: 标记删除 (soft delete)
    await this.analyticsDb.query(
      `UPDATE analytics.chat_semantic SET user_id = 'DELETED' WHERE user_id = $1`,
      [userId]
    );

    // 5. ClickHouse: 物化视图自动聚合，PII 已不可溯源
    this.logger.info({ userId }, 'User data cleanup completed');
  }
}
```

**工作量**: 6h

### 4.6 Phase 4 交付物 & 验收

| # | 交付物 | 验收条件 |
|---|--------|---------|
| 1 | 5 个 Flink → Parquet sink | S3 有分区 Parquet 文件 |
| 2 | ClickHouse/TimescaleDB 建表 + 物化视图 | 查询返回聚合数据 |
| 3 | 事件回放 API | `/replay` 返回完整状态变迁序列 |
| 4 | SSE 回放流 | `/replay/stream` 逐事件推送 |
| 5 | Admin Dashboard 7 个报表 | 页面可访问 + 数据展示 |
| 6 | GDPR 数据清洗 | 删除用户后数据不可溯源 |
| 7 | Data Lake 数据保留策略 | S3 lifecycle 规则配置 |

---

## 5. Feature Flag 完整矩阵

| Flag | 默认 | Phase | 说明 |
|------|------|-------|------|
| `FF_SESSION_STORE_REDIS` | `true` | 1 | Redis Session |
| `FF_OTEL_TRACING` | `true` | 1 | OTel |
| `FF_REDIS_TOKEN_BUDGET` | `true` | 1 | Redis budget |
| `FF_STREAM_EVENTS_ENABLED` | `true` | 2 | Kafka 事件发射 |
| `FF_SESSION_SERVICE_ENABLED` | `true` | 2 | SessionService 路径 |
| `FF_MULTI_CARD_SSE` | `true` | 2 | 多卡片 SSE |
| `FF_SSE_RECONNECT` | `true` | 2 | 前端重连 |
| **`FF_FLINK_ALERTS_ENABLED`** | `false` | **3** | Flink 告警回路 |
| **`FF_USER_PROFILE_ENRICHMENT`** | `false` | **3** | 画像注入 AI |
| **`FF_DATALAKE_ENABLED`** | `false` | **4** | Data Lake 写入 |
| **`FF_ADMIN_ANALYTICS`** | `false` | **4** | Admin 报表 |
| **`FF_EVENT_REPLAY`** | `false` | **4** | 事件回放 API |

---

## 6. 任务清单与排期

### Week 10-12: Phase 3

| # | 任务 | 工时 |
|---|------|------|
| 3.1 | Flink 集群部署 (AWS Managed / Docker) | 6h |
| 3.2 | intent-analytics.sql 编写 + 部署 | 4h |
| 3.3 | session-quality.sql 编写 + 部署 | 4h |
| 3.4 | user-profile-aggregation.sql 编写 + 部署 | 6h |
| 3.5 | risk-detection.sql 编写 + 部署 | 4h |
| 3.6 | card-usage-analytics.sql 编写 + 部署 | 3h |
| 3.7 | Alert Consumer 实现 | 6h |
| 3.8 | User Profile → AI Context 注入 | 4h |
| 3.9 | Flink checkpoint + state backend 配置 | 3h |
| 3.10 | Flink 监控告警规则 | 2h |
| 3.11 | Phase 3 集成测试 | 6h |
| | **Phase 3 小计** | **48h** |

### Week 13-16: Phase 4

| # | 任务 | 工时 |
|---|------|------|
| 4.1 | Flink → Parquet → S3 sink (5 topic) | 8h |
| 4.2 | ClickHouse/TimescaleDB 建表 + 物化视图 | 10h |
| 4.3 | 事件回放 API (REST + SSE) | 8h |
| 4.4 | Admin API 端点 (7 个) | 8h |
| 4.5 | Admin Dashboard 前端 (7 个报表) | 12h |
| 4.6 | GDPR 数据清洗服务 | 6h |
| 4.7 | S3 lifecycle + 数据保留策略 | 2h |
| 4.8 | Phase 4 集成测试 | 6h |
| 4.9 | 全链路 E2E 验证 | 4h |
| | **Phase 4 小计** | **64h** |

### 总工时汇总

| Phase | 工时 | 周 | 累计 |
|-------|------|---|------|
| Phase 0 (P0-1) | 10h | 1 | 1 |
| Phase 1 (P0-1) | 51h | 3 | 4 |
| Phase 1.5 (P0-2) | 21h | 1 | 5 |
| Phase 2 (P0-2) | 99h | 4 | 9 |
| **Phase 3 (P0-4)** | **48h** | **3** | **12** |
| **Phase 4 (P0-4)** | **64h** | **4** | **16** |
| **P0-4 全部合计** | **293h** | **16** | — |

---

## 7. 监控告警体系（完整）

| 告警 | 条件 | 严重度 | Phase |
|------|------|--------|-------|
| SSE First Byte > 1s | p95 > 1000ms | WARNING | 1 |
| SSE First Byte > 3s | p95 > 3000ms | CRITICAL | 1 |
| Redis Session latency > 50ms | p95 | WARNING | 1 |
| AI stream failure > 5% | 5min | CRITICAL | 1 |
| Kafka consumer lag > 1000 | any group | WARNING | 2 |
| Kafka consumer lag > 10000 | any group | CRITICAL | 2 |
| SessionService 降级 | fallback 触发 | WARNING | 2 |
| **Flink checkpoint 失败** | 连续 3 次 | CRITICAL | **3** |
| **Flink job restart** | 任意 | WARNING | **3** |
| **风控告警触发** | any alert topic | INFO→CRITICAL | **3** |
| **Data Lake 写入延迟 > 1h** | Parquet 文件时间差 | WARNING | **4** |
| **OLAP 查询 > 10s** | p95 | WARNING | **4** |

---

## 8. 风险矩阵（P0-4 完整）

| 风险 | 概率 | 影响 | Phase | 缓解 |
|------|------|------|-------|------|
| Flink 学习曲线 | 高 | 开发延期 | 3 | Node.js 消费者降级方案 |
| Flink 运维复杂度 | 高 | 运维成本 | 3 | AWS Managed Flink |
| 成本超预期 | 中 | 预算超支 | 3-4 | 月度成本审查 + 降级门控 |
| Data Lake 数据质量 | 中 | 报表不准 | 4 | 数据校验 Job + 重跑 |
| GDPR 合规遗漏 | 低 | 法律风险 | 4 | 法务审查 + 自动化清洗 |
| Kafka ↔ Flink 网络延迟 | 低 | 分析延迟 | 3 | 同区域部署 |
| ClickHouse 运维 | 中 | 运维成本 | 4 | 用 TimescaleDB 复用 PG |

---

## 9. 三版本对比总览

| 维度 | P0-1 (Lite) | P0-2 (Standard) | P0-4 (Full) |
|------|-------------|-----------------|-------------|
| 目标用户 | < 100 | 100-1000 | 1000-10000+ |
| 月成本 | ~$30 | ~$100-200 | ~$400-900 |
| 工期 | 4 周 | 9 周 | 16 周 |
| 总工时 | 61h | 181h | 293h |
| Redis | ✅ | ✅ | ✅ |
| OTel | ✅ | ✅ | ✅ |
| Kafka | — | ✅ 8 topics | ✅ 8 topics |
| 服务拆分 | — | ✅ 逻辑拆分 | ✅ 逻辑拆分 |
| 多卡片 SSE | — | ✅ | ✅ |
| 前端重连 | — | ✅ | ✅ |
| Flink 流处理 | — | — | ✅ 5 Jobs |
| 风控告警 | — | — | ✅ 实时 |
| 用户画像 | — | — | ✅ AI 注入 |
| Data Lake | — | — | ✅ Parquet |
| 事件回放 | — | — | ✅ API |
| Admin 报表 | — | — | ✅ 7 个 |
| HSM 语义识别 | ✅ 不变 | ✅ 不变 | ✅ 不变 |
| 卡片渲染 | ✅ 37 types | ✅ 37+ multi | ✅ 37+ multi |
| 回滚能力 | Feature flags | Feature flags | Feature flags |
