# P0-4 实施计划与评估

**文档版本**: 1.0
**日期**: 2026-03-27
**前置条件**: P0-2 (Phase 0 + 1 + 1.5 + 2) 已完成
**范围**: Phase 3 (Flink 流处理) + Phase 4 (Data Lake + Admin)
**总工期**: 7 周 (Week 10-16)
**总工时**: 112h (Phase 3: 48h + Phase 4: 64h)

---

# PART 1: P0-4 实施计划 (Implementation Plan)

## 依赖关系图

```
P0-2 已完成
  ├── Redis Session Store + Write-through
  ├── OTel 全链路 tracing
  ├── Kafka 8 topic 事件管道 + EventBus 桥接
  ├── SessionService + OrchestratorService 逻辑拆分
  ├── 多卡片 SSE + 前端断线重连
  └── HSM 不变性 + 200+ 回归测试

Phase 3 (Week 10-12)
  │
  ├─ Sprint 10 (Week 10)
  │   ├── P04-S10-T01: Flink 集群部署
  │   ├── P04-S10-T02: intent-analytics.sql ──依赖→ T01
  │   ├── P04-S10-T03: session-quality.sql ──依赖→ T01
  │   └── P04-S10-T04: Flink checkpoint 配置 ──依赖→ T01
  │
  ├─ Sprint 11 (Week 11)
  │   ├── P04-S11-T01: user-profile-aggregation.sql ──依赖→ S10-T01
  │   ├── P04-S11-T02: risk-detection.sql ──依赖→ S10-T01
  │   ├── P04-S11-T03: card-usage-analytics.sql ──依赖→ S10-T01
  │   ├── P04-S11-T04: AlertConsumer ──依赖→ S10-T02, S11-T02
  │   └── P04-S11-T05: User Profile → AI Context ──依赖→ S11-T01
  │
  ├─ Sprint 12 (Week 12)
  │   ├── P04-S12-T01: Flink 监控告警规则 ──依赖→ S10-T04
  │   ├── P04-S12-T02: Phase 3 集成测试 ──依赖→ 所有 S10/S11 任务
  │   └── P04-S12-T03: Phase 3 验收 ──依赖→ S12-T02
  │
Phase 4 (Week 13-16)
  │
  ├─ Sprint 13-14 (Week 13-14)
  │   ├── P04-S13-T01: Flink → Parquet → S3 sink ──依赖→ Phase 3
  │   ├── P04-S13-T02: S3 lifecycle 配置 ──依赖→ S13-T01
  │   ├── P04-S14-T01: OLAP 建表 + 物化视图 ──依赖→ S13-T01
  │   └── P04-S14-T02: 数据导入脚本 ──依赖→ S14-T01
  │
  ├─ Sprint 15 (Week 15)
  │   ├── P04-S15-T01: 事件回放 API ──依赖→ S14-T01
  │   ├── P04-S15-T02: Admin Analytics API ──依赖→ S14-T01
  │   └── P04-S15-T03: API 缓存策略 ──依赖→ S15-T02
  │
  └─ Sprint 16 (Week 16)
      ├── P04-S16-T01: Admin Dashboard 前端 ──依赖→ S15-T02
      ├── P04-S16-T02: GDPR 数据清洗 ──依赖→ S13-T01, S14-T01
      ├── P04-S16-T03: 全链路 E2E 验证 ──依赖→ 所有
      └── P04-S16-T04: 最终验收 ──依赖→ S16-T03
```

---

## Sprint 10 (Week 10): Phase 3 — Flink 部署 + 前两个 Job

### P04-S10-T01: Flink 集群部署

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S10-T01 |
| **任务名称** | Flink 集群部署与配置 |
| **前置依赖** | P0-2 完成；Kafka 8 topic 已就绪 |
| **输入文件** | `packages/streaming/src/flink/chat-cep.sql` (现有参考) |
| **输出文件** | `infrastructure/flink/docker-compose.flink.yml`, `infrastructure/flink/flink-conf.yaml`, `infrastructure/flink/Makefile` |
| **工时估算** | 6h |
| **风险等级** | 高 — Flink 学习曲线 + 跨云网络配置 |
| **验收标准** | Flink Dashboard 可访问；提交示例 SQL Job 返回 RUNNING 状态 |

**方案 A: AWS Managed Apache Flink (推荐生产)**

```
# AWS 配置
Region:                    与 Upstash Kafka 同区域 (us-east-1)
KPU 数量:                  1 (1K 用户) / 2-3 (10K 用户)
每 KPU:                    1 vCPU + 4GB 内存
Parallelism per KPU:       2
Checkpoint 间隔:           60s
State Backend:             RocksDB (AWS 默认)
Checkpoint Storage:        S3 (s3://intellinvest-flink-checkpoints/)
日志:                      CloudWatch Logs
```

环境变量:
```
FLINK_KAFKA_BROKERS=<upstash-kafka-endpoint>
FLINK_KAFKA_SASL_USERNAME=<upstash-username>
FLINK_KAFKA_SASL_PASSWORD=<upstash-password>
FLINK_KAFKA_SASL_MECHANISM=SCRAM-SHA-256
FLINK_KAFKA_SECURITY_PROTOCOL=SASL_SSL
FLINK_S3_BUCKET=intellinvest-datalake
FLINK_S3_CHECKPOINT_BUCKET=intellinvest-flink-checkpoints
FLINK_REDIS_HOST=<upstash-redis-endpoint>
FLINK_REDIS_PASSWORD=<upstash-redis-password>
```

Kafka 连接器 JAR 依赖:
```
flink-sql-connector-kafka-3.1.0-1.19.jar
flink-connector-redis-1.3.0.jar        # Redis sink (用户画像)
flink-s3-fs-hadoop-1.19.jar             # S3 文件系统
flink-parquet-1.19.jar                  # Parquet 格式
```

**方案 B: Docker Compose 自建 (开发/测试)**

```yaml
# infrastructure/flink/docker-compose.flink.yml
services:
  flink-jobmanager:
    image: flink:1.19-java11
    ports:
      - "8081:8081"
    command: jobmanager
    environment:
      FLINK_PROPERTIES: |
        jobmanager.rpc.address: flink-jobmanager
        state.backend: rocksdb
        state.checkpoints.dir: file:///flink-checkpoints
        execution.checkpointing.interval: 60000
        execution.checkpointing.mode: EXACTLY_ONCE
    volumes:
      - flink-checkpoints:/flink-checkpoints
      - ./lib:/opt/flink/lib/extra

  flink-taskmanager:
    image: flink:1.19-java11
    depends_on:
      - flink-jobmanager
    command: taskmanager
    environment:
      FLINK_PROPERTIES: |
        jobmanager.rpc.address: flink-jobmanager
        taskmanager.numberOfTaskSlots: 4
        taskmanager.memory.process.size: 2g
    volumes:
      - flink-checkpoints:/flink-checkpoints
      - ./lib:/opt/flink/lib/extra

volumes:
  flink-checkpoints:
```

**代码变更摘要**:
1. 新建 `infrastructure/flink/` 目录及配置文件
2. 新建 `Makefile` 含 `flink-deploy-job`、`flink-status`、`flink-cancel-job` 目标
3. 在 `packages/config/src/env.ts` 中添加 `FLINK_*` 环境变量定义（带默认值）

---

### P04-S10-T02: intent-analytics.sql 编写 + 部署

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S10-T02 |
| **任务名称** | Flink Job 1 — 意图模式分析 |
| **前置依赖** | P04-S10-T01 (Flink 集群就绪) |
| **输入文件** | Kafka `chat.semantic` topic (P0-2 已有) |
| **输出文件** | `packages/streaming/src/flink/intent-analytics.sql`, Kafka `chat.alerts.intent-oscillation` + `chat.alerts.low-confidence` topics |
| **工时估算** | 4h |
| **风险等级** | 中 — SQL 逻辑简单，主要风险在 Kafka 认证配置 |
| **验收标准** | 发送 6 条不同 intent 的 semantic 事件到 `chat.semantic`，5 分钟内 `chat.alerts.intent-oscillation` 收到告警 |

**完整 SQL (参数化)**:

```sql
-- ═══════════════════════════════════════════════════════════════
-- Flink Job 1: intent-analytics.sql
-- 功能: 检测意图震荡 + 低置信度告警
-- 部署: flink sql-client -f intent-analytics.sql
-- ═══════════════════════════════════════════════════════════════

-- ── Source Table: chat.semantic ──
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
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Sink: 意图震荡告警 (5min 内 > 5 种不同 intent) ──
CREATE TABLE intent_oscillation_alerts (
    userId STRING,
    distinct_intents BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.intent-oscillation',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json'
);

INSERT INTO intent_oscillation_alerts
SELECT
    userId,
    COUNT(DISTINCT intent) AS distinct_intents,
    TUMBLE_START(event_time, INTERVAL '5' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '5' MINUTE) AS window_end
FROM chat_semantic
GROUP BY userId, TUMBLE(event_time, INTERVAL '5' MINUTE)
HAVING COUNT(DISTINCT intent) > 5;

-- ── Sink: 低置信度告警 (10min 内平均 confidence < 0.5) ──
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
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json'
);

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

**部署命令**:
```bash
# 方式 A: Flink SQL Client (自建)
./bin/sql-client.sh -f packages/streaming/src/flink/intent-analytics.sql

# 方式 B: Flink REST API (AWS Managed / 自建)
curl -X POST http://flink-jobmanager:8081/v1/sessions \
  -d '{"planner":"blink","type":"streaming"}' \
  -H "Content-Type: application/json"
# 获取 session_id 后提交 SQL
```

**验证步骤**:
1. 通过 Kafka producer 向 `chat.semantic` 发送 6 条 userId="test-user"、不同 intent 的消息
2. 等待 5 分钟窗口结束
3. 使用 Kafka consumer 消费 `chat.alerts.intent-oscillation`，确认收到告警
4. Flink Dashboard 确认 Job 状态为 RUNNING，Records Sent > 0

---

### P04-S10-T03: session-quality.sql 编写 + 部署

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S10-T03 |
| **任务名称** | Flink Job 2 — 会话质量评分 |
| **前置依赖** | P04-S10-T01 |
| **输入文件** | Kafka `chat.responses` topic (P0-2 已有，参见 `packages/streaming/src/topics/chat-responses.ts`) |
| **输出文件** | `packages/streaming/src/flink/session-quality.sql`, Kafka `chat.quality-scores` topic |
| **工时估算** | 4h |
| **风险等级** | 中 — `PERCENTILE_CONT` 在 Flink SQL 中可能不支持，需降级为近似计算 |
| **验收标准** | 向 `chat.responses` 发送 10 条混合成功/失败消息，15 分钟后 `chat.quality-scores` 输出评分 |

**质量评分公式**:
```
quality_score = card_success_rate * 40 + latency_score * 30 + error_free_rate * 30

其中:
- card_success_rate = COUNT(card_type IS NOT NULL) / COUNT(*)
- latency_score = 1.0 - MIN(AVG(latency_ms) / 15000.0, 1.0)
- error_free_rate = 1.0 - COUNT(response_type = 'error') / COUNT(*)

评分范围: 0-100
- 90+: 优秀 — 高卡片成功率、低延迟、无错误
- 70-89: 良好
- 50-69: 需改进
- <50: 告警
```

**完整 SQL**: 见 P0-4 计划文档 §3.3，此处略去重复。与 intent-analytics.sql 相同的 Kafka SASL 认证配置。

**注意**: Flink SQL 1.19 不支持标准 `PERCENTILE_CONT`。替代方案:
```sql
-- 用 APPROX_PERCENTILE 替代
APPROX_PERCENTILE(CAST(latency_ms AS DOUBLE), 0.95) AS p95_latency_ms
```

**验证步骤**:
1. 发送 10 条 `chat.responses` 消息（3 条 error、7 条 card 成功，latency 分布 500-5000ms）
2. 期望 quality_score ≈ `(7/10)*40 + (1-2500/15000)*30 + (7/10)*30` ≈ `28 + 25 + 21` = 74
3. 确认 `chat.quality-scores` topic 收到输出

---

### P04-S10-T04: Flink checkpoint + state backend 配置

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S10-T04 |
| **任务名称** | Flink Checkpoint 与 State Backend 配置 |
| **前置依赖** | P04-S10-T01 |
| **输入文件** | `infrastructure/flink/flink-conf.yaml` |
| **输出文件** | 更新 `flink-conf.yaml`、S3 checkpoint 目录 |
| **工时估算** | 3h |
| **风险等级** | 低 |
| **验收标准** | Flink Dashboard 显示 checkpoint 成功率 100% (连续 1 小时) |

**配置项**:
```yaml
# flink-conf.yaml (关键参数)
state.backend: rocksdb
state.backend.rocksdb.memory.managed: true
state.checkpoints.dir: s3://intellinvest-flink-checkpoints/checkpoints
state.savepoints.dir: s3://intellinvest-flink-checkpoints/savepoints
execution.checkpointing.interval: 60000        # 60s
execution.checkpointing.mode: EXACTLY_ONCE
execution.checkpointing.timeout: 120000         # 2min 超时
execution.checkpointing.min-pause: 30000        # 两次 checkpoint 最小间隔
execution.checkpointing.max-concurrent-checkpoints: 1
state.backend.incremental: true                 # 增量 checkpoint 减少 I/O
restart-strategy: fixed-delay
restart-strategy.fixed-delay.attempts: 3
restart-strategy.fixed-delay.delay: 30s
```

**代码变更摘要**:
1. 更新 `infrastructure/flink/flink-conf.yaml`
2. 创建 S3 bucket `intellinvest-flink-checkpoints` (AWS CLI / Terraform)
3. 配置 Flink IAM Role 允许 S3 读写

---

## Sprint 11 (Week 11): Phase 3 — 剩余 3 个 Job + Alert Consumer

### P04-S11-T01: user-profile-aggregation.sql 编写 + 部署

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S11-T01 |
| **任务名称** | Flink Job 3 — 用户画像聚合 (Redis UPSERT sink) |
| **前置依赖** | P04-S10-T01 |
| **输入文件** | Kafka `chat.semantic` + `chat.responses` topics |
| **输出文件** | `packages/streaming/src/flink/user-profile-aggregation.sql`, Redis `user-profile:{userId}` hash |
| **工时估算** | 6h |
| **风险等级** | 高 — Redis connector 兼容性；跨 topic JOIN 复杂度 |
| **验收标准** | 发送 semantic + response 事件后，`HGETALL user-profile:test-user` 返回 top_intents、preferred_language 等字段 |

**Redis UPSERT Sink 配置**:
```sql
CREATE TABLE user_profiles (
    userId STRING,
    top_intents STRING,           -- JSON: [{"intent":"analyze-stock","count":42}]
    active_hours STRING,          -- JSON: 24 个 slot 的活跃计数
    preferred_language STRING,    -- 'zh' | 'en' | 'mixed'
    risk_preference STRING,       -- 'conservative' | 'moderate' | 'aggressive' | null
    unique_card_types BIGINT,
    total_messages BIGINT,
    avg_session_length DOUBLE,
    last_active TIMESTAMP(3),
    PRIMARY KEY (userId) NOT ENFORCED
) WITH (
    'connector' = 'redis',
    'host' = '${FLINK_REDIS_HOST}',
    'port' = '6379',
    'password' = '${FLINK_REDIS_PASSWORD}',
    'command' = 'HSET',
    'key-prefix' = 'user-profile:',
    'connection.timeout-ms' = '5000',
    'ssl' = 'true'
);
```

**聚合窗口策略**: 每 1 小时滚动窗口聚合，UPSERT 到 Redis。用户画像是增量更新的——每个窗口结束时覆盖 Redis 中的对应字段。

**画像如何回馈 AI 上下文**: 见 P04-S11-T05。OrchestratorService 在 `buildContext()` 阶段通过 `HGETALL user-profile:{userId}` 读取画像，注入到 system prompt 中。

---

### P04-S11-T02: risk-detection.sql 编写 + 部署

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S11-T02 |
| **任务名称** | Flink Job 4 — 风控规则引擎 |
| **前置依赖** | P04-S10-T01 |
| **输入文件** | Kafka `chat.commands` topic (P0-2 新增) |
| **输出文件** | `packages/streaming/src/flink/risk-detection.sql`, Kafka `chat.alerts.rapid-strategy` + `chat.alerts.command-flood` topics |
| **工时估算** | 4h |
| **风险等级** | 低 — 与现有 `chat-cep.sql` 模式一致 |
| **验收标准** | 10 分钟内发送 4 条 strategy 修改命令，`chat.alerts.rapid-strategy` 收到告警 |

**风控规则说明**:

| 规则 | 触发条件 | 含义 |
|------|---------|------|
| 快速策略修改 | >3 次 `generate-strategy`/`strategy-refine`/`strategy-update` 在 10min 内 | 用户可能焦虑/犹豫不决，需要引导 |
| 命令洪流 | >20 条任意命令在 5min 内 | 可能是自动化滥用或异常行为 |

**与现有 `chat-cep.sql` 的整合关系**: 现有 `chat-cep.sql` 已实现 rapid-fire detection (>10 msgs/60s) 和 hourly metrics。`risk-detection.sql` 是补充而非替代——它关注**命令层面**的风控（vs `chat-cep.sql` 关注**消息层面**）。两者输出到不同的 alert topic，由统一的 AlertConsumer 消费。

**告警严重度分类**:

| Topic | 严重度 | 原因 |
|-------|--------|------|
| `chat.alerts.rapid-fire` | CRITICAL | 疑似滥用 |
| `chat.alerts.command-flood` | CRITICAL | 疑似自动化攻击 |
| `chat.alerts.rapid-strategy` | WARNING | 用户体验问题 |
| `chat.alerts.intent-oscillation` | INFO | 语义模型改进信号 |
| `chat.alerts.low-confidence` | INFO | 语义模型改进信号 |

---

### P04-S11-T03: card-usage-analytics.sql 编写 + 部署

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S11-T03 |
| **任务名称** | Flink Job 5 — 卡片使用分析 (Parquet sink) |
| **前置依赖** | P04-S10-T01 |
| **输入文件** | Kafka `chat.cards` topic (P0-2 新增) |
| **输出文件** | `packages/streaming/src/flink/card-usage-analytics.sql`, S3 `s3://intellinvest-datalake/card-usage/` |
| **工时估算** | 3h |
| **风险等级** | 中 — S3 sink 配置需确认 IAM 权限 |
| **验收标准** | 1 小时窗口结束后，S3 bucket 中出现 `.parquet` 文件；用 `parquet-tools` 读取确认字段正确 |

**Parquet Sink 配置**:
```sql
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
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);
```

**分区策略**: 按日期分区 (`dt=2026-03-27/`)。每个分区内按 1h 滚动或 128MB 文件大小切分。分区提交时写 `_SUCCESS` 标记文件，OLAP 层据此判断分区数据完整。

---

### P04-S11-T04: AlertConsumer 实现

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S11-T04 |
| **任务名称** | Alert Consumer — 告警回路 |
| **前置依赖** | P04-S10-T02 (intent 告警输出), P04-S11-T02 (risk 告警输出) |
| **输入文件** | 5 个 Kafka alert topics |
| **输出文件** | `apps/api/src/consumers/alert-consumer.ts`, 更新 `apps/api/src/container.ts`, 更新 `apps/api/src/server.ts` |
| **工时估算** | 6h |
| **风险等级** | 低 — 与现有 NotificationRepository (参见 `notification-subscribers.ts`) 模式一致 |
| **验收标准** | Flink 产生告警 → Kafka → AlertConsumer → `notifications` 表创建记录 → CRITICAL 告警推送 admin |

**AlertConsumer 代码**:

```typescript
// apps/api/src/consumers/alert-consumer.ts

import type { StreamBus } from '@intellinvest/streaming';
import type { NotificationRepository } from '@intellinvest/domain/repositories';
import type { FastifyBaseLogger } from 'fastify';

interface AlertPayload {
  userId: string;
  window_start: string;
  window_end: string;
  [key: string]: unknown;
}

const ALERT_TOPICS = [
  'chat.alerts.rapid-fire',
  'chat.alerts.intent-oscillation',
  'chat.alerts.low-confidence',
  'chat.alerts.rapid-strategy',
  'chat.alerts.command-flood',
] as const;

const SEVERITY_MAP: Record<string, 'info' | 'warning' | 'critical'> = {
  'chat.alerts.rapid-fire': 'critical',
  'chat.alerts.command-flood': 'critical',
  'chat.alerts.rapid-strategy': 'warning',
  'chat.alerts.intent-oscillation': 'info',
  'chat.alerts.low-confidence': 'info',
};

const TITLE_MAP: Record<string, string> = {
  'chat.alerts.rapid-fire': '高频消息检测',
  'chat.alerts.command-flood': '命令洪流检测',
  'chat.alerts.rapid-strategy': '频繁策略修改',
  'chat.alerts.intent-oscillation': '意图震荡检测',
  'chat.alerts.low-confidence': '低置信度语义识别',
};

export class AlertConsumer {
  constructor(
    private streamBus: StreamBus,
    private notificationRepo: NotificationRepository,
    private logger: FastifyBaseLogger,
  ) {}

  async start(): Promise<void> {
    for (const topic of ALERT_TOPICS) {
      await this.streamBus.subscribe(topic, 'alert-consumer', async (msg) => {
        const alert = msg.value as AlertPayload;
        const severity = SEVERITY_MAP[topic] ?? 'info';

        this.logger.warn({ topic, alert, severity }, 'Alert triggered');

        // 1. 持久化到 notifications 表 (复用现有 NotificationRepository)
        await this.notificationRepo.create({
          userId: alert.userId,
          type: severity === 'critical' ? 'error' : severity === 'warning' ? 'warning' : 'info',
          title: TITLE_MAP[topic] ?? topic,
          description: `窗口 ${alert.window_start} - ${alert.window_end}`,
        });

        // 2. CRITICAL → admin 通知升级
        if (severity === 'critical') {
          this.logger.error(
            { topic, userId: alert.userId, alert },
            'CRITICAL alert — admin escalation',
          );
          // 通过 EventBus 发布 admin 级事件 (NotificationSubscriber 会创建 admin 通知)
          // 未来: Slack webhook / PagerDuty 集成
        }
      });
    }

    this.logger.info({ topics: ALERT_TOPICS }, 'AlertConsumer started');
  }
}
```

**DI 注册** (container.ts 变更):
```typescript
// 在 Container interface 中添加:
alertConsumer?: AlertConsumer;

// 在 createContainer() 中添加:
let alertConsumer: AlertConsumer | undefined;
if (env.STREAM_BUS_DRIVER === 'kafka' && env.FF_FLINK_ALERTS_ENABLED) {
  alertConsumer = new AlertConsumer(streamBus, notificationRepo, consoleLogger);
}
```

**server.ts 启动**:
```typescript
if (container.alertConsumer) {
  await container.alertConsumer.start();
}
```

---

### P04-S11-T05: User Profile → AI Context 注入

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S11-T05 |
| **任务名称** | 用户画像注入 AI 上下文 |
| **前置依赖** | P04-S11-T01 (画像写入 Redis) |
| **输入文件** | Redis `user-profile:{userId}` hash |
| **输出文件** | `apps/api/src/services/orchestrator/context-builder.ts` (扩展), 更新 OrchestratorService |
| **工时估算** | 4h |
| **风险等级** | 低 — 只读 Redis，降级安全 |
| **验收标准** | OTel trace 中可见 `user_profile_injected: true` span attribute；AI 回复内容体现对用户经验水平的适配 |

**ContextBuilder 扩展代码**:

```typescript
// apps/api/src/services/orchestrator/context-builder.ts

import type { Redis } from 'ioredis';

export class UserProfileEnricher {
  constructor(private redis: Redis | null) {}

  async buildUserProfileContext(userId: string): Promise<string> {
    if (!this.redis) return '';

    try {
      const profile = await this.redis.hgetall(`user-profile:${userId}`);
      if (!profile || !profile.total_messages) return '';

      const experience = this.inferExperience(profile);
      return [
        '',
        'User behavior profile (auto-generated from interaction history):',
        `- Top interests: ${profile.top_intents ?? 'unknown'}`,
        `- Preferred language: ${profile.preferred_language ?? 'en'}`,
        `- Risk preference: ${profile.risk_preference ?? 'not yet determined'}`,
        `- Experience level: ${experience}`,
        `- Total interactions: ${profile.total_messages}`,
        `- Last active: ${profile.last_active ?? 'unknown'}`,
        '',
        experience === 'beginner'
          ? 'Note: This user is a beginner. Use simple explanations, avoid jargon.'
          : experience === 'advanced'
            ? 'Note: This user is experienced. Be concise, focus on data and actionable insights.'
            : '',
      ].filter(Boolean).join('\n');
    } catch {
      return ''; // Redis 不可用时静默降级
    }
  }

  private inferExperience(profile: Record<string, string>): string {
    const cardTypes = parseInt(profile.unique_card_types ?? '0', 10);
    const messages = parseInt(profile.total_messages ?? '0', 10);
    if (cardTypes > 15 && messages > 200) return 'advanced';
    if (cardTypes > 5 && messages > 50) return 'intermediate';
    return 'beginner';
  }
}
```

**集成点**: 在 `OrchestratorService.buildContext()` 方法中，当 `FF_USER_PROFILE_ENRICHMENT` feature flag 开启时，调用 `userProfileEnricher.buildUserProfileContext(userId)` 并拼接到 system prompt 末尾。

---

## Sprint 12 (Week 12): Phase 3 — 监控 + 集成测试

### P04-S12-T01: Flink 监控告警规则

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S12-T01 |
| **任务名称** | Flink 监控告警配置 |
| **前置依赖** | P04-S10-T04 (checkpoint 配置) |
| **输入文件** | Grafana Cloud 已有 (P0-1 部署) |
| **输出文件** | `infrastructure/grafana/flink-dashboard.json`, `infrastructure/grafana/flink-alerts.yaml` |
| **工时估算** | 2h |
| **风险等级** | 低 |
| **验收标准** | 手动停止 Flink Job → Slack 收到告警通知；checkpoint 连续失败 3 次 → CRITICAL 告警 |

**监控指标**:

| 指标 | 来源 | 告警条件 | 严重度 |
|------|------|---------|--------|
| Checkpoint 成功率 | Flink REST API `/jobs/{id}/checkpoints` | 连续 3 次失败 | CRITICAL |
| Consumer Lag | Kafka consumer group offset | lag > 1000 (5min 持续) | WARNING |
| Consumer Lag | Kafka consumer group offset | lag > 10000 | CRITICAL |
| Job 状态 | Flink REST API `/jobs` | status != RUNNING | WARNING |
| Job Restart | Flink metrics `numRestarts` | count > 0 (15min 窗口) | WARNING |
| Records In/Out | Flink metrics | records_in = 0 (10min 持续) | WARNING |

**Grafana Dashboard 包含**:
- Flink Job 状态面板 (5 个 Job 的 RUNNING/FAILED 状态)
- Checkpoint 时间线 (成功/失败/耗时)
- Consumer lag 趋势图
- Records processed per second (throughput)
- State size 趋势

---

### P04-S12-T02: Phase 3 集成测试

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S12-T02 |
| **任务名称** | Phase 3 端到端集成测试 |
| **前置依赖** | 所有 S10/S11 任务 |
| **输入文件** | 无 (测试代码) |
| **输出文件** | `apps/api/src/__tests__/integration/flink-pipeline.test.ts` |
| **工时估算** | 6h |
| **风险等级** | 中 — 需要 Flink + Kafka + Redis 全部在线 |
| **验收标准** | 所有测试 PASS；CI 中可选运行 (需要 infra) |

**测试场景**:

1. **告警回路 E2E**: 发送消息 → Kafka `chat.semantic` → Flink `intent-analytics` → `chat.alerts.intent-oscillation` → AlertConsumer → `notifications` 表
2. **用户画像 E2E**: 发送 semantic 事件 → Flink 聚合 → Redis `user-profile:*` → ContextBuilder 读取 → AI context 包含画像
3. **卡片分析 E2E**: 发送 card 事件 → Flink → S3 Parquet 文件 → 文件存在性验证
4. **风控 E2E**: 发送 21 条命令 (5min 内) → `chat.alerts.command-flood` → AlertConsumer → CRITICAL 通知
5. **降级测试**: Flink 不可用时，AlertConsumer 不阻塞 API 主流程

---

### P04-S12-T03: Phase 3 验收

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S12-T03 |
| **任务名称** | Phase 3 交付验收 |
| **前置依赖** | P04-S12-T02 |
| **输入文件** | 无 |
| **输出文件** | 验收报告 (checklist) |
| **工时估算** | 包含在 S12-T02 中 |
| **风险等级** | 低 |
| **验收标准** | 见下表 |

| # | 交付物 | 验收条件 | 状态 |
|---|--------|---------|------|
| 1 | 5 个 Flink SQL Job 部署 | Flink Dashboard 显示 RUNNING | □ |
| 2 | Flink checkpoint 正常 | 连续 1h 无 checkpoint 失败 | □ |
| 3 | Alert Consumer 运行 | 触发测试告警 → 通知创建成功 | □ |
| 4 | 用户画像 Redis 写入 | `HGETALL user-profile:{id}` 有数据 | □ |
| 5 | AI 上下文注入画像 | OTel trace 显示 profile 注入 | □ |
| 6 | card-usage Parquet 文件 | S3 bucket 有 .parquet 文件 | □ |
| 7 | 监控告警 | Flink job restart → Slack 通知 | □ |

---

## Sprint 13-14 (Week 13-14): Phase 4 — Data Lake + OLAP

### P04-S13-T01: Flink → Parquet → S3 Pipeline

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S13-T01 |
| **任务名称** | 5 个 Flink Filesystem Sink DDL |
| **前置依赖** | Phase 3 完成 |
| **输入文件** | 5 个 Kafka source topics |
| **输出文件** | `packages/streaming/src/flink/datalake-sinks.sql` |
| **工时估算** | 8h |
| **风险等级** | 中 — S3 权限 + Parquet 格式兼容性 |
| **验收标准** | 5 个 topic 的 Parquet 文件按日分区写入 S3 |

**5 个 Sink DDL**:

```sql
-- 1. chat.semantic → datalake
CREATE TABLE datalake_chat_semantic (...) WITH (
    'connector' = 'filesystem',
    'path' = 's3://intellinvest-datalake/chat-semantic/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

-- 2. chat.state-changes → datalake
CREATE TABLE datalake_chat_state_changes (...) WITH (...同上路径不同...);

-- 3. chat.responses → datalake
CREATE TABLE datalake_chat_responses (...) WITH (...);

-- 4. chat.commands → datalake
CREATE TABLE datalake_chat_commands (...) WITH (...);

-- 5. chat.cards → datalake (已有 card-usage-analytics 的补充 — 原始事件归档)
CREATE TABLE datalake_chat_cards (...) WITH (...);
```

**S3 Bucket 结构**:
```
s3://intellinvest-datalake/
├── chat-semantic/
│   └── dt=2026-03-27/
│       ├── part-0-0.parquet
│       └── _SUCCESS
├── chat-state-changes/
│   └── dt=2026-03-27/
├── chat-responses/
│   └── dt=2026-03-27/
├── chat-commands/
│   └── dt=2026-03-27/
├── chat-cards/
│   └── dt=2026-03-27/
└── card-usage/            # Phase 3 已有 (聚合结果)
    └── dt=2026-03-27/
```

**Partition-Commit 策略**: `success-file` — Flink 在分区数据完整写入后创建 `_SUCCESS` 文件。下游 OLAP 据此判断分区可读。

---

### P04-S13-T02: S3 Lifecycle 配置

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S13-T02 |
| **任务名称** | S3 生命周期与数据保留策略 |
| **前置依赖** | P04-S13-T01 |
| **输入文件** | 无 |
| **输出文件** | `infrastructure/aws/s3-lifecycle.json` |
| **工时估算** | 2h |
| **风险等级** | 低 |
| **验收标准** | S3 lifecycle policy 已应用；`aws s3api get-bucket-lifecycle-configuration` 返回正确规则 |

**Lifecycle 规则**:
```json
{
  "Rules": [
    {
      "ID": "hot-to-ia-90d",
      "Filter": { "Prefix": "" },
      "Status": "Enabled",
      "Transitions": [
        { "Days": 90, "StorageClass": "STANDARD_IA" },
        { "Days": 365, "StorageClass": "GLACIER" }
      ],
      "Expiration": { "Days": 730 }
    }
  ]
}
```
- 0-90 天: S3 Standard (热数据，频繁查询)
- 90-365 天: S3 Standard-IA (温数据，偶尔查询)
- 365-730 天: Glacier (冷数据，合规保留)
- 730 天后: 自动删除

---

### P04-S14-T01: OLAP 建表 + 物化视图

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S14-T01 |
| **任务名称** | OLAP 查询层搭建 |
| **前置依赖** | P04-S13-T01 |
| **输入文件** | S3 Parquet 文件 |
| **输出文件** | `infrastructure/olap/schema.sql`, `infrastructure/olap/materialized-views.sql` |
| **工时估算** | 10h |
| **风险等级** | 中 — 选型决策 (ClickHouse vs TimescaleDB) |
| **验收标准** | 7 个 Admin API 的 SQL 查询均可正确执行并返回数据 |

**推荐: TimescaleDB (复用 Neon PostgreSQL)**

理由:
- 复用已有 Neon PostgreSQL，无新基础设施
- Neon 支持 TimescaleDB 扩展
- SQL 兼容，团队无需学习新查询语言
- 月成本 $0 额外 (使用已有 DB 配额)

**建表 SQL**:
```sql
-- 在已有 Neon PostgreSQL 中创建 analytics schema
CREATE SCHEMA IF NOT EXISTS analytics;
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- 意图分析时序表
CREATE TABLE analytics.chat_semantic (
    time TIMESTAMPTZ NOT NULL,
    user_id TEXT NOT NULL,
    conversation_id TEXT,
    intent TEXT,
    confidence DOUBLE PRECISION,
    language TEXT
);
SELECT create_hypertable('analytics.chat_semantic', 'time');

-- 会话质量时序表
CREATE TABLE analytics.session_quality (
    time TIMESTAMPTZ NOT NULL,
    conversation_id TEXT NOT NULL,
    card_success_rate DOUBLE PRECISION,
    avg_latency_ms DOUBLE PRECISION,
    error_rate DOUBLE PRECISION,
    quality_score DOUBLE PRECISION
);
SELECT create_hypertable('analytics.session_quality', 'time');

-- 命令审计时序表
CREATE TABLE analytics.chat_commands (
    time TIMESTAMPTZ NOT NULL,
    user_id TEXT NOT NULL,
    command TEXT,
    module TEXT,
    success BOOLEAN,
    duration_ms INTEGER
);
SELECT create_hypertable('analytics.chat_commands', 'time');

-- 卡片使用时序表
CREATE TABLE analytics.chat_cards (
    time TIMESTAMPTZ NOT NULL,
    card_type TEXT NOT NULL,
    usage_count BIGINT,
    react_count BIGINT,
    html_bridge_count BIGINT
);
SELECT create_hypertable('analytics.chat_cards', 'time');

-- 状态变迁时序表 (用于事件回放)
CREATE TABLE analytics.chat_state_changes (
    time TIMESTAMPTZ NOT NULL,
    conversation_id TEXT NOT NULL,
    from_state TEXT,
    to_state TEXT,
    trigger_intent TEXT,
    active_flow TEXT,
    turn_id INTEGER
);
SELECT create_hypertable('analytics.chat_state_changes', 'time');
```

**连续聚合 (Materialized Views)**:
```sql
-- 意图分布 — 每小时聚合
CREATE MATERIALIZED VIEW analytics.mv_intent_hourly
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', time) AS bucket,
    intent,
    count(*) AS cnt,
    avg(confidence) AS avg_confidence
FROM analytics.chat_semantic
GROUP BY bucket, intent
WITH NO DATA;

SELECT add_continuous_aggregate_policy('analytics.mv_intent_hourly',
    start_offset => INTERVAL '3 hours',
    end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '1 hour');

-- 会话质量 — 每小时聚合
CREATE MATERIALIZED VIEW analytics.mv_quality_hourly
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', time) AS bucket,
    avg(quality_score) AS avg_quality,
    min(quality_score) AS min_quality,
    count(*) AS session_count
FROM analytics.session_quality
GROUP BY bucket
WITH NO DATA;

-- 卡片使用 — 每日聚合
CREATE MATERIALIZED VIEW analytics.mv_card_daily
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 day', time) AS bucket,
    card_type,
    sum(usage_count) AS total_usage,
    sum(react_count) AS total_react,
    sum(html_bridge_count) AS total_html_bridge
FROM analytics.chat_cards
GROUP BY bucket, card_type
WITH NO DATA;
```

---

### P04-S14-T02: 数据导入脚本

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S14-T02 |
| **任务名称** | S3 Parquet → OLAP 定期导入 |
| **前置依赖** | P04-S14-T01 |
| **输入文件** | S3 Parquet 文件 |
| **输出文件** | `apps/api/src/jobs/datalake-import.ts` |
| **工时估算** | 包含在 S14-T01 的 10h 中 |
| **风险等级** | 低 |
| **验收标准** | 定时任务每小时执行，OLAP 表数据与 S3 一致 |

**导入策略**: 使用 Node.js 脚本读取 S3 新增 Parquet 文件（检查 `_SUCCESS` 标记），通过 Drizzle ORM 批量 INSERT 到 TimescaleDB 的 analytics schema。作为定时任务 (cron) 每小时执行。

---

## Sprint 15 (Week 15): Phase 4 — 事件回放 + Admin API

### P04-S15-T01: 事件回放 API

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S15-T01 |
| **任务名称** | 事件回放 REST + SSE 端点 |
| **前置依赖** | P04-S14-T01 |
| **输入文件** | OLAP `analytics.chat_state_changes` 表 |
| **输出文件** | `apps/api/src/modules/admin/replay-routes.ts` |
| **工时估算** | 8h |
| **风险等级** | 低 |
| **验收标准** | `GET /v3/admin/conversations/:id/replay` 返回完整状态变迁序列；`/replay/stream` SSE 逐事件推送 |

**路由代码**:

```typescript
// apps/api/src/modules/admin/replay-routes.ts

import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { requireRole } from '../../utils/permissions.js';

export async function replayRoutes(app: FastifyInstance, container: Container) {
  const adminHooks = {
    onRequest: [app.authenticate],
    preHandler: [requireRole('admin')],
  };

  // GET /v3/admin/conversations/:id/replay — 获取完整状态变迁序列
  app.get<{ Params: { id: string }; Querystring: { limit?: string } }>(
    '/:id/replay',
    adminHooks,
    async (request) => {
      const { id: conversationId } = request.params;
      const limit = parseInt(request.query.limit ?? '500', 10);

      const stateChanges = await container.db.execute(
        `SELECT * FROM analytics.chat_state_changes
         WHERE conversation_id = $1
         ORDER BY time ASC
         LIMIT $2`,
        [conversationId, limit],
      );

      return ok(request, {
        conversation_id: conversationId,
        events: stateChanges.rows,
        total_turns: stateChanges.rows.length,
      });
    },
  );

  // GET /v3/admin/conversations/:id/replay/stream — SSE 实时回放
  app.get<{ Params: { id: string }; Querystring: { speed?: string } }>(
    '/:id/replay/stream',
    adminHooks,
    async (request, reply) => {
      const { id: conversationId } = request.params;
      const speed = parseFloat(request.query.speed ?? '1.0');
      const delayMs = Math.max(100, Math.min(2000, 500 / speed));

      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });

      const events = await container.db.execute(
        `SELECT * FROM analytics.chat_state_changes
         WHERE conversation_id = $1
         ORDER BY time ASC`,
        [conversationId],
      );

      for (const event of events.rows) {
        if (request.raw.destroyed) break;
        reply.raw.write(
          `event: state_change\ndata: ${JSON.stringify(event)}\n\n`,
        );
        await new Promise((r) => setTimeout(r, delayMs));
      }

      reply.raw.write(`event: replay_end\ndata: {}\n\n`);
      reply.raw.end();
    },
  );
}
```

**回放速度控制**: 通过 `?speed=2.0` query param 控制。speed=1.0 时每事件间隔 500ms；speed=2.0 时 250ms；speed=0.5 时 1000ms。

**Admin 认证**: 使用已有的 `requireRole('admin')` preHandler（参见 `apps/api/src/modules/admin/routes.ts` 中的 `adminHooks` 模式）。

---

### P04-S15-T02: Admin Analytics API

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S15-T02 |
| **任务名称** | 7 个 Admin 报表 API 端点 |
| **前置依赖** | P04-S14-T01 |
| **输入文件** | OLAP 物化视图 + Redis user-profile + notifications 表 |
| **输出文件** | `apps/api/src/modules/admin/analytics-routes.ts` |
| **工时估算** | 8h |
| **风险等级** | 低 |
| **验收标准** | 7 个端点均返回正确 JSON；分页/过滤参数生效 |

**7 个端点定义**:

| # | 路径 | 参数 | 数据源 | 响应 |
|---|------|------|--------|------|
| 1 | `GET /v3/admin/analytics/intent-distribution` | `period=7d\|30d` | `analytics.mv_intent_hourly` | `{ intents: [{ intent, count, avg_confidence }] }` |
| 2 | `GET /v3/admin/analytics/session-quality` | `period=24h\|7d` | `analytics.mv_quality_hourly` | `{ quality: [{ bucket, avg_quality, session_count }] }` |
| 3 | `GET /v3/admin/analytics/card-usage` | `period=7d\|30d` | `analytics.mv_card_daily` | `{ cards: [{ card_type, total_usage, react_pct }] }` |
| 4 | `GET /v3/admin/analytics/ai-cost` | `period=30d\|90d` | `chat.metrics` 聚合 | `{ cost: [{ day, total_tokens, estimated_cost }] }` |
| 5 | `GET /v3/admin/analytics/alerts` | `severity=critical\|all`, `limit` | `notifications` 表 | `{ alerts: [{ type, title, severity, created_at }] }` |
| 6 | `GET /v3/admin/analytics/user-activity` | `period=7d` | Redis `user-profile:*` scan | `{ users: [{ userId, total_messages, last_active }] }` |
| 7 | `GET /v3/admin/analytics/system-health` | 无 | Flink REST + Kafka lag | `{ flink_jobs, kafka_lag, error_rate }` |

**缓存策略**:
- 端点 1-4: Redis TTL 5 分钟 (key: `cache:admin:analytics:{endpoint}:{period}`)
- 端点 5: 不缓存 (实时数据)
- 端点 6: Redis TTL 1 分钟
- 端点 7: Redis TTL 30 秒

---

### P04-S15-T03: API 缓存策略实现

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S15-T03 |
| **任务名称** | Admin Analytics 缓存层 |
| **前置依赖** | P04-S15-T02 |
| **输入文件** | Redis |
| **输出文件** | `apps/api/src/utils/analytics-cache.ts` |
| **工时估算** | 包含在 S15-T02 的 8h 中 |
| **风险等级** | 低 |
| **验收标准** | 第二次请求响应时间 < 50ms (命中缓存) |

---

## Sprint 16 (Week 16): Phase 4 — Admin Dashboard + GDPR + 验收

### P04-S16-T01: Admin Dashboard 前端

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S16-T01 |
| **任务名称** | Admin Analytics Dashboard 页面 |
| **前置依赖** | P04-S15-T02 |
| **输入文件** | Admin Analytics API |
| **输出文件** | `apps/web/src/pages/admin/analytics.astro`, `apps/web/src/islands/admin/*.tsx` |
| **工时估算** | 12h |
| **风险等级** | 低 — 纯展示层 |
| **验收标准** | `/admin/analytics` 页面加载成功；7 个报表区域均展示数据；图表可交互 |

**Astro 页面结构**:
```
apps/web/src/pages/admin/analytics.astro  (ProdLayout)
  ├── IntentHeatmap.tsx (React island)
  ├── QualityTrend.tsx (React island)
  ├── CardUsageRank.tsx (React island)
  ├── AiCostChart.tsx (React island)
  ├── AlertHistory.tsx (React island)
  ├── UserActivity.tsx (React island)
  └── SystemHealth.tsx (React island)
```

**技术选型**:
- 图表库: **Recharts** (已在项目依赖链中，轻量)
- 数据获取: **SWR** (已有 React 岛模式，支持自动刷新 + 缓存)
- 布局: 2x3 网格 + 1 个全宽系统健康面板

**组件列表**:

| 组件 | 图表类型 | 数据源 API | 刷新间隔 |
|------|---------|-----------|---------|
| IntentHeatmap | 热力图 / 柱状图 | `/analytics/intent-distribution` | 手动 |
| QualityTrend | 折线图 | `/analytics/session-quality` | 5min |
| CardUsageRank | 水平柱状图 | `/analytics/card-usage` | 手动 |
| AiCostChart | 面积图 | `/analytics/ai-cost` | 手动 |
| AlertHistory | 表格 + 筛选 | `/analytics/alerts` | 30s |
| UserActivity | 表格 + 排序 | `/analytics/user-activity` | 1min |
| SystemHealth | 状态指示灯 | `/analytics/system-health` | 30s |

---

### P04-S16-T02: GDPR 数据清洗

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S16-T02 |
| **任务名称** | GDPR 用户数据删除服务 |
| **前置依赖** | P04-S13-T01 (Data Lake), P04-S14-T01 (OLAP) |
| **输入文件** | 无 |
| **输出文件** | `apps/api/src/services/data-cleanup.ts`, `apps/api/src/modules/admin/gdpr-routes.ts` |
| **工时估算** | 6h |
| **风险等级** | 高 — 数据删除不可逆；需审计追踪 |
| **验收标准** | 删除用户后: Redis 无画像、OLAP user_id='DELETED'、审计日志记录删除操作 |

**DataCleanupService 代码**:

```typescript
// apps/api/src/services/data-cleanup.ts

import type { Redis } from 'ioredis';
import type { DatabaseClient } from '@intellinvest/domain';
import type { AuditRepository } from '@intellinvest/domain/repositories';
import type { FastifyBaseLogger } from 'fastify';

export class DataCleanupService {
  constructor(
    private redis: Redis | null,
    private db: DatabaseClient,
    private auditRepo: AuditRepository,
    private logger: FastifyBaseLogger,
  ) {}

  async deleteUserData(userId: string, requestedBy: string): Promise<{
    layers_cleaned: string[];
    errors: string[];
  }> {
    const layersCleaned: string[] = [];
    const errors: string[] = [];

    // Layer 1: Redis — 即时删除
    if (this.redis) {
      try {
        await this.redis.del(`user-profile:${userId}`);
        // Session keys: 需要扫描 (或使用 userId→convId 索引)
        const sessionKeys = await this.redis.keys(`session:*`);
        // 注意: KEYS 命令在生产中应替换为 SCAN
        for (const key of sessionKeys) {
          const data = await this.redis.hget(key, 'userId');
          if (data === userId) {
            await this.redis.del(key);
          }
        }
        layersCleaned.push('redis');
      } catch (err) {
        errors.push(`redis: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // Layer 2: Kafka — 依赖 TTL 过期 (7-30 天)
    // Kafka 不支持按 key 精确删除消息。
    // 对于 compacted topics: 发送 tombstone (null value)
    // 对于 retention topics: 等待 TTL 过期
    layersCleaned.push('kafka-ttl-pending');

    // Layer 3: Data Lake (OLAP) — soft delete
    try {
      await this.db.execute(
        `UPDATE analytics.chat_semantic SET user_id = 'DELETED' WHERE user_id = $1`,
        [userId],
      );
      await this.db.execute(
        `UPDATE analytics.chat_commands SET user_id = 'DELETED' WHERE user_id = $1`,
        [userId],
      );
      await this.db.execute(
        `UPDATE analytics.chat_state_changes
         SET conversation_id = 'DELETED'
         WHERE conversation_id IN (
           SELECT DISTINCT conversation_id FROM analytics.chat_semantic
           WHERE user_id = $1
         )`,
        [userId],
      );
      layersCleaned.push('olap');
    } catch (err) {
      errors.push(`olap: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Layer 4: S3 Data Lake — soft delete (标记文件，不物理删除)
    // Parquet 文件是不可变的。策略: OLAP 层已 soft delete，
    // S3 数据会随 lifecycle policy 自动过期 (730 天)
    layersCleaned.push('s3-lifecycle-pending');

    // 审计记录
    await this.auditRepo.create({
      actorId: requestedBy,
      action: 'user.data.deleted',
      resourceType: 'user',
      resourceId: userId,
      metadata: { layers_cleaned: layersCleaned, errors },
    });

    this.logger.info({ userId, layersCleaned, errors }, 'User data cleanup completed');
    return { layers_cleaned: layersCleaned, errors };
  }
}
```

**API 端点**:
```typescript
// apps/api/src/modules/admin/gdpr-routes.ts
// DELETE /v3/admin/users/:userId/data
// 需要 requireRole('admin')
// 返回 { layers_cleaned, errors }
```

**删除后验证**:
1. `HGETALL user-profile:{userId}` → 空
2. `SELECT count(*) FROM analytics.chat_semantic WHERE user_id = '{userId}'` → 0
3. `SELECT * FROM audit_log WHERE action = 'user.data.deleted' AND resource_id = '{userId}'` → 有记录

---

### P04-S16-T03: 全链路 E2E 验证

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S16-T03 |
| **任务名称** | Phase 4 全系统端到端验证 |
| **前置依赖** | 所有 Phase 4 任务 |
| **输入文件** | 无 |
| **输出文件** | E2E 测试报告 |
| **工时估算** | 4h |
| **风险等级** | 中 |
| **验收标准** | 全部测试场景 PASS |

**E2E 测试清单**:

| # | 测试场景 | 验证点 |
|---|---------|--------|
| 1 | 用户发送消息 → semantic event → Flink → intent alert → notification | 全链路时延 < 2min |
| 2 | 用户画像聚合 → Redis → AI context | AI 回复体现用户经验适配 |
| 3 | 卡片事件 → Flink → S3 Parquet → OLAP 导入 | 数据完整性 100% |
| 4 | Admin Dashboard 7 个报表 | 所有图表有数据 |
| 5 | 事件回放 | 完整还原对话状态序列 |
| 6 | GDPR 删除 → 各层清理 | 用户数据不可溯源 |
| 7 | Flink Job 重启 → 从 checkpoint 恢复 | 无数据丢失 |
| 8 | Kafka 消费者 lag 监控 | Grafana 告警触发正确 |

**性能基准** (Before vs After):

| 指标 | P0-2 (Before) | P0-4 (After) | 目标 |
|------|---------------|--------------|------|
| 告警响应时间 | N/A (无实时告警) | < 2min | < 5min |
| 用户画像更新延迟 | N/A | < 1h | < 2h |
| Admin 报表查询 P95 | N/A | < 2s | < 5s |
| Data Lake 数据延迟 | N/A | < 2h | < 4h |
| API 主链路延迟增加 | baseline | < 5ms | < 10ms |

---

### P04-S16-T04: 最终验收

| 属性 | 值 |
|------|-----|
| **Task ID** | P04-S16-T04 |
| **任务名称** | P0-4 全版本验收 |
| **前置依赖** | P04-S16-T03 |
| **输入文件** | 测试报告 |
| **输出文件** | 验收签字 |
| **工时估算** | 包含在 S16-T03 中 |
| **风险等级** | 低 |
| **验收标准** | 所有交付物 checklist 全部 ✅ |

**最终验收清单**:

| # | 交付物 | 验收条件 | P3/P4 |
|---|--------|---------|-------|
| 1 | 5 个 Flink SQL Job | Flink Dashboard RUNNING | P3 |
| 2 | Checkpoint 正常 | 连续 24h 无失败 | P3 |
| 3 | AlertConsumer | 测试告警 → 通知成功 | P3 |
| 4 | 用户画像 Redis | HGETALL 有数据 | P3 |
| 5 | AI 上下文画像注入 | OTel trace 确认 | P3 |
| 6 | Parquet 文件 | S3 有按日分区文件 | P3 |
| 7 | Flink 监控 | Grafana dashboard 可用 | P3 |
| 8 | 5 个 Data Lake sink | S3 5 个路径有数据 | P4 |
| 9 | OLAP 建表 + 物化视图 | 查询返回聚合数据 | P4 |
| 10 | 事件回放 API | REST + SSE 均可工作 | P4 |
| 11 | Admin Dashboard 7 个报表 | 页面可访问 + 数据展示 | P4 |
| 12 | GDPR 数据清洗 | 删除后不可溯源 | P4 |
| 13 | S3 lifecycle | 规则已应用 | P4 |
| 14 | Feature Flags | `FF_FLINK_ALERTS_ENABLED`, `FF_USER_PROFILE_ENRICHMENT`, `FF_DATALAKE_ENABLED`, `FF_ADMIN_ANALYTICS`, `FF_EVENT_REPLAY` 全部可控 | P3+P4 |
| 15 | 成本验证 | 实际月成本在预算范围内 | P4 |

---

# PART 2: P0-4 实施计划评估 (Implementation Plan Evaluation)

## 1. 可行性评估

### 1.1 时间可行性: 7 周是否足够?

**结论: 紧张但可行，需要 2 个关键假设成立。**

| Phase | 计划工时 | 日均 (5天/周) | 需要人力 | 评估 |
|-------|---------|-------------|---------|------|
| Phase 3 (3 周) | 48h | 3.2h/天 | 1 名全栈 | 可行 (如果有 Flink 经验) |
| Phase 4 (4 周) | 64h | 3.2h/天 | 1 名全栈 | 可行 |

**关键假设**:
1. **Flink 经验**: 如果团队没有 Flink SQL 经验，Phase 3 的学习曲线可能导致延期 1-2 周。Flink SQL 语法虽然类似标准 SQL，但连接器配置、state 管理、checkpoint 调优都需要实践积累。
2. **OLAP 选型已确定**: 如果在 ClickHouse vs TimescaleDB 之间犹豫，会消耗 Sprint 14 的时间。建议在 Phase 3 启动前确定。

**风险缓冲建议**: 预留 1 周 buffer (Week 17)，用于处理 Flink 部署问题和集成测试修复。总计 8 周更现实。

### 1.2 Flink SQL 复杂度评估

| Job | SQL 复杂度 | 新连接器 | 评估 |
|-----|-----------|---------|------|
| intent-analytics | 低 (TUMBLE + COUNT DISTINCT) | Kafka (已有模式) | 1 天可完成 |
| session-quality | 中 (复合聚合 + PERCENTILE 替代) | Kafka | 1 天 |
| user-profile-aggregation | **高** (跨 topic JOIN + Redis sink) | **Redis (新)** | **2 天** — 最大风险点 |
| risk-detection | 低 (TUMBLE + HAVING) | Kafka | 半天 |
| card-usage-analytics | 低 (TUMBLE + filesystem sink) | **S3/filesystem (新)** | 1 天 |

**最大风险**: `user-profile-aggregation.sql` 的 Flink Redis connector 兼容性。Flink 官方不提供 Redis connector，需使用社区版本 (`bahir-flink` 或 `flink-connector-redis`)。如果连接器不稳定:

**降级方案**: 改为 Flink → Kafka `chat.user-profile-updates` topic → Node.js 消费者 → Redis HSET。增加约 2h 工作量但降低风险。

### 1.3 AWS Managed Flink vs 自建 Tradeoff

| 维度 | AWS Managed Flink | Docker 自建 (EC2/ECS) |
|------|------------------|---------------------|
| 初始设置时间 | 2-3h (控制台配置) | 6-8h (Docker Compose + 网络) |
| 运维负担 | 低 (AWS 管理 JM/TM) | 高 (需监控进程/内存/磁盘) |
| 成本 (1K 用户) | ~$100/月 (1 KPU 24/7) | ~$30-50/月 (t3.medium EC2) |
| 成本 (10K 用户) | ~$300/月 (3 KPU) | ~$100-150/月 (2x t3.large) |
| SQL 提交方式 | S3 上传 + API | SQL Client CLI |
| Checkpoint 存储 | S3 (自动配置) | 需手动配 S3 |
| 扩缩容 | 自动 (KPU 调整) | 手动 |
| 故障恢复 | 自动重启 + checkpoint | 需配 systemd/supervisor |
| Kafka 认证 | 支持 SASL_SSL | 支持 |

**推荐**:
- **1K 用户以下**: Docker 自建 (成本敏感阶段，省 ~$50-70/月)
- **1K-10K 用户**: AWS Managed Flink (运维投入降至零，值得额外成本)

### 1.4 Node.js Consumer 降级方案可行性

**结论: 完全可行，功能覆盖 80%，成本降 60-80%。**

如果 Flink 部署/运维过于复杂，可用 Node.js Kafka consumer 替代全部 5 个 Job:

| Flink Job | Node.js 替代 | 丢失的能力 |
|-----------|-------------|-----------|
| intent-analytics | KafkaJS consumer + in-memory 窗口 | exactly-once → at-least-once |
| session-quality | KafkaJS consumer + 计算 | 无窗口对齐保证 |
| user-profile-aggregation | KafkaJS consumer + Redis HSET | 无 checkpoint 恢复 |
| risk-detection | KafkaJS consumer + 滑动窗口 Map | 进程重启丢失窗口状态 |
| card-usage-analytics | KafkaJS consumer + Parquet writer | 无 exactly-once 文件写入 |

**工作量对比**: Flink 48h vs Node.js 30h (节省 18h)
**成本对比**: Flink $50-300/月 vs Node.js $0 额外 (在已有 API 进程中运行)
**权衡**: 数据精确性降低（at-least-once 而非 exactly-once），窗口聚合不如 Flink 精确，进程重启丢失状态。对于 <1K 用户，这些缺点可接受。

---

## 2. 风险评估 (重点: Flink 运维)

### 2.1 Flink Job 故障与 Checkpoint 恢复

| 故障场景 | 影响 | 概率 | 恢复方式 | RTO |
|---------|------|------|---------|-----|
| TaskManager OOM | Job 重启 | 中 | 从最近 checkpoint 恢复 | 30s-2min |
| Kafka 连接中断 | 消费暂停 | 低 | 自动重连 (Flink 内建) | 5-30s |
| Checkpoint 超时 | 状态可能不一致 | 低 | 调大 timeout / 增量 checkpoint | 手动介入 |
| S3 写入失败 | Parquet 文件丢失 | 低 | 重试 + 从 checkpoint 恢复 | 1-5min |
| Redis sink 超时 | 画像更新延迟 | 中 | 重试 / 降级到 Kafka 缓冲 | 自动 |
| Job Manager 宕机 (自建) | 所有 Job 停止 | 低 | HA 配置 / 手动重启 | 5-15min |

**关键运维策略**:
- 配置 `restart-strategy: fixed-delay` (3 次重试，间隔 30s)
- 启用增量 checkpoint (`state.backend.incremental: true`) 减少 checkpoint 耗时
- Checkpoint 失败连续 3 次 → CRITICAL 告警 → 值班人员介入

### 2.2 Kafka ↔ Flink 跨云网络延迟

**场景**: Upstash Kafka (us-east-1) ↔ AWS Managed Flink (us-east-1)

| 配置 | 预期延迟 | 影响 |
|------|---------|------|
| 同区域同 AZ | 1-3ms | 可忽略 |
| 同区域跨 AZ | 3-10ms | 可忽略 |
| 跨区域 | 30-100ms | 窗口精度下降，需调大 watermark |

**建议**: 确保 Upstash Kafka 和 Flink 部署在同一 AWS 区域。Upstash Kafka 支持选择 region。

### 2.3 RocksDB State Backend 大小估算

| Job | State 内容 | 预计大小 (1K 用户) | 预计大小 (10K 用户) |
|-----|-----------|-------------------|---------------------|
| intent-analytics | userId → 5min 窗口 intent 集合 | ~5MB | ~50MB |
| session-quality | convId → 15min 窗口聚合 | ~10MB | ~100MB |
| user-profile | userId → 1h 窗口累加器 | ~20MB | ~200MB |
| risk-detection | userId → 10min/5min 窗口计数 | ~5MB | ~50MB |
| card-usage | card_type → 1h 窗口计数 | ~1MB | ~5MB |
| **合计** | | **~41MB** | **~405MB** |

**结论**: 1K 用户完全在 1 KPU (4GB) 能力范围内。10K 用户需要 2-3 KPU。RocksDB 增量 checkpoint 可确保 checkpoint 耗时 < 10s。

### 2.4 S3 Sink 写入故障

**风险**: S3 API 偶发超时 / throttling

**缓解**:
- Flink filesystem sink 内建重试机制
- 配置 `sink.rolling-policy.rollover-interval` = 1h，减少写入频率
- S3 bucket 开启 versioning，防止覆盖丢失
- 如果 S3 持续不可用 (>1h)，Flink 会从 checkpoint 恢复并重新写入

### 2.5 ClickHouse vs TimescaleDB 运维复杂度

| 维度 | ClickHouse Cloud | TimescaleDB (Neon PG) |
|------|-----------------|---------------------|
| 新增系统 | 是 (全新服务) | 否 (扩展现有 PG) |
| 运维团队学习 | 高 (ClickHouse SQL 方言 + MergeTree 引擎) | 低 (标准 PostgreSQL) |
| 备份 | ClickHouse Cloud 自动 | Neon 自动 |
| 查询性能 | 极快 (列存，亿级秒级) | 快 (TimescaleDB 优化，百万级秒级) |
| 成本 | $50-200/月 | $0 额外 (含在 Neon 配额) |
| 数据导入 | S3 直连 (外部表) | 需 ETL 脚本 |
| 连接方式 | 新增 ClickHouse client | 复用现有 Drizzle ORM |

**结论**: 在 <10K 用户规模，TimescaleDB 是更务实的选择。节省 $50-200/月成本，零学习曲线。如果未来数据量达到亿级，再迁移到 ClickHouse。

---

## 3. 质量保障评估

### 3.1 Flink SQL 测试策略

**现状**: Flink SQL 的单元测试不实际。SQL 文件是声明式的，无法在 Jest 中运行。

**可行的测试策略**:

| 层级 | 方法 | 覆盖范围 | 工作量 |
|------|------|---------|--------|
| SQL 语法校验 | Flink SQL Client dry-run (`SET sql-client.execution.result-mode = table; EXPLAIN ...`) | 语法正确性 | 低 |
| 集成测试 | Docker Compose 起 Flink + Kafka，发送测试数据，验证输出 | 端到端逻辑 | 高 |
| 逻辑测试 | 用等价 PostgreSQL SQL 在测试 DB 中验证聚合逻辑 | 业务逻辑 | 中 |
| 验收测试 | 生产环境发送标记数据，验证 alert 触发 | 全流程 | 中 |

**建议**: 集成测试 (Docker Compose) + 验收测试 (生产标记数据) 结合。跳过 SQL 单元测试。

### 3.2 Data Lake 数据质量验证

**策略**: 每日数据质量检查 Job:

```sql
-- 检查: 当天 Parquet 文件记录数 vs Kafka offset 差
-- 如果差异 > 5%，发送 WARNING 告警
SELECT
    count(*) AS parquet_count,
    (SELECT count(*) FROM kafka_offset_tracking WHERE date = CURRENT_DATE) AS expected_count
FROM analytics.chat_semantic
WHERE time >= CURRENT_DATE;
```

### 3.3 Admin Dashboard 测试覆盖

| 组件 | 测试类型 | 工具 |
|------|---------|------|
| Analytics API (7 端点) | 集成测试 | createFullTestApp() + registerAndLogin() |
| React 图表组件 | 快照测试 + mock 数据 | Vitest + @testing-library/react |
| Dashboard 页面 | E2E | Playwright (页面加载 + 图表渲染) |

---

## 4. 成本深度分析

### 4.1 AWS Managed Flink 定价详解

```
定价模型: 按 KPU (Kinesis Processing Unit) 小时计费
1 KPU = 1 vCPU + 4GB RAM

费率 (us-east-1):
- Running: $0.11/KPU/小时
- Durable app storage: $0.10/GB/月 (checkpoint)
- Snapshot: $0.023/GB/月

月成本计算 (1 KPU, 24/7):
  $0.11 × 24h × 30天 = $79.20/月
  + checkpoint 存储 (~1GB): $0.10/月
  ≈ $80/月

月成本计算 (3 KPU, 24/7):
  $0.11 × 3 × 24h × 30天 = $237.60/月
  + checkpoint 存储 (~5GB): $0.50/月
  ≈ $238/月
```

### 4.2 S3 存储成本预估

```
假设: 1K 用户, 每用户每天 10 条消息 = 10K 消息/天

每条 Parquet 记录 ~200 bytes (压缩后)
每天数据量: 10K × 200B × 5 tables = 10MB/天
每月数据量: 300MB/月

S3 Standard 存储:
- 6 个月: 1.8GB × $0.023/GB = $0.04/月
- 12 个月: 3.6GB × $0.023/GB = $0.08/月

10K 用户:
- 6 个月: 18GB × $0.023/GB = $0.41/月
- 12 个月: 36GB × $0.023/GB = $0.83/月

结论: S3 存储成本可以忽略不计 (<$1/月)
```

### 4.3 总成本对比 (TCO)

| 组件 | 1K 用户 月成本 | 5K 用户 月成本 | 10K 用户 月成本 |
|------|-------------|-------------|--------------|
| **方案 A: Flink + TimescaleDB** | | | |
| Upstash Redis (P0-1 已有) | $30 | $40 | $50 |
| Upstash Kafka (P0-2 已有) | $60 | $80 | $100 |
| Grafana Cloud (P0-1 已有) | $0 | $30 | $50 |
| AWS Managed Flink (1-3 KPU) | $80 | $160 | $240 |
| S3 | $1 | $3 | $5 |
| TimescaleDB (Neon 含) | $0 | $0 | $20 |
| **小计** | **$171** | **$313** | **$465** |
| | | | |
| **方案 B: Node.js Consumer (无 Flink)** | | | |
| Upstash Redis | $30 | $40 | $50 |
| Upstash Kafka | $60 | $80 | $100 |
| Grafana Cloud | $0 | $30 | $50 |
| S3 | $1 | $3 | $5 |
| TimescaleDB | $0 | $0 | $20 |
| **小计** | **$91** | **$153** | **$225** |
| | | | |
| **差额 (Flink 额外)** | **$80** | **$160** | **$240** |

### 4.4 Break-even 分析: Flink ROI 何时 > Node.js Consumer

Flink 相比 Node.js 的增量价值:
1. **Exactly-once 保证**: 告警不重复/不丢失 → 估值 $0 (1K 用户时容错可接受)
2. **窗口聚合精确性**: 对报表准确性有价值 → 估值 ~$20/月 (减少人工校验)
3. **Checkpoint 恢复**: 进程重启不丢状态 → 估值 ~$30/月 (减少值班干预)
4. **运维自动化**: Flink 自管理 vs Node.js 手动管理 → 估值 ~$50/月 (工程师时间)

**总增量价值**: ~$100/月
**Flink 额外成本**: $80-240/月

**结论**:
- **1K 用户**: ROI 边际 (增量价值 ≈ 增量成本)。建议用 Node.js 消费者。
- **5K 用户**: ROI 为负 ($100 价值 vs $160 成本)。仍可用 Node.js。
- **10K 用户**: 需要评估 Node.js 消费者在 500 msg/s 下的稳定性。如果出现内存/CPU 瓶颈，Flink 的 ROI 变正。

**建议**: 以 Node.js 消费者启动，当以下任一条件满足时迁移到 Flink:
- 日活用户 > 5K
- 消息吞吐 > 200 msg/s
- 窗口聚合精度要求提升 (如监管需求)

---

## 5. 运维复杂度评估

### 5.1 新增系统数量

| Phase | 新增系统 | 运维复杂度 |
|-------|---------|-----------|
| P0-1 (已完成) | +Redis, +Grafana | 低 (托管服务) |
| P0-2 (已完成) | +Kafka | 低 (Upstash 托管) |
| **P0-4 Phase 3** | +Flink cluster (新!) | **高** (需专人) |
| **P0-4 Phase 4** | +S3 bucket, +TimescaleDB (复用 PG) | 低 |

**P0-4 后需监控的系统总数**: 6 个 (API, Redis, Kafka, Grafana, Flink, S3)

如果用 Node.js 消费者替代 Flink: 5 个 (减少最复杂的一个)

### 5.2 On-call 负担增加

| 系统 | 现有 on-call | P0-4 后新增 |
|------|-----------|-----------|
| API 服务 | 已有 | 不变 |
| Redis | 托管 (Upstash SLA) | 不变 |
| Kafka | 托管 (Upstash SLA) | 不变 |
| **Flink** | N/A | **新增**: Job 失败告警、checkpoint 问题、OOM 调优 |
| S3 | N/A | AWS SLA 覆盖 |

**预计额外 on-call 事件**: Flink 相关 1-2 次/月 (稳定后)。初期 (前 2 个月) 可能 1-2 次/周。

### 5.3 Incident Response Playbook 清单

P0-4 需要新建以下 5 个 playbook:

| # | Playbook | 触发条件 | 关键步骤 |
|---|----------|---------|---------|
| 1 | Flink Job 失败恢复 | Job 状态 != RUNNING | 检查日志 → 从 savepoint 恢复 → 调优参数 |
| 2 | Flink Checkpoint 连续失败 | 3 次 checkpoint 失败 | 检查 state 大小 → 调整 interval/timeout → 清理 state |
| 3 | Kafka Consumer Lag 堆积 | lag > 10000 | 检查 Flink 吞吐 → 增加 parallelism → 检查下游 sink |
| 4 | Data Lake 数据缺失 | 日检查发现 Parquet 缺失 | 从 Kafka 回放 → 补写 Parquet → 刷新 OLAP |
| 5 | GDPR 删除请求处理 | Admin 触发 | 执行 DataCleanupService → 验证各层 → 记录审计 |

### 5.4 团队培训需求

| 技能 | 培训时间 | 优先级 | 方式 |
|------|---------|--------|------|
| Flink SQL 基础 | 8h | 必须 (如用 Flink) | 官方 Tutorial + 实操 |
| Flink 运维 (checkpoint/state) | 4h | 必须 | 文档 + 故障演练 |
| S3 lifecycle 管理 | 1h | 建议 | AWS 文档 |
| TimescaleDB 连续聚合 | 2h | 建议 | 官方文档 |
| Parquet 格式 & 工具 | 1h | 可选 | parquet-tools 实操 |

---

## 6. 替代方案评估

### 6.1 Node.js Kafka Consumer 替代 Flink

| 维度 | Flink | Node.js Consumer |
|------|-------|-----------------|
| 开发工时 | 48h (Phase 3) | **30h** (-37%) |
| 月运行成本 | +$80-240 | **+$0** |
| 新系统引入 | +1 (Flink cluster) | **+0** |
| 数据精确性 | Exactly-once | At-least-once |
| 故障恢复 | Checkpoint 自动恢复 | 进程重启丢失窗口状态 |
| 窗口对齐 | Event time 精确窗口 | Processing time 近似窗口 |
| 团队学习 | 高 (Flink SQL + 运维) | **低** (KafkaJS 已熟悉) |

**结论**: 强烈建议 1K-5K 用户阶段使用 Node.js 消费者。Flink 的 ROI 在当前规模不明显。

### 6.2 TimescaleDB 替代 ClickHouse

**已在 §2.5 详细分析。结论: 推荐 TimescaleDB。**

节省: $50-200/月，零学习曲线，复用已有 Neon PostgreSQL。

### 6.3 Grafana + Prometheus 替代自定义 Admin Dashboard

| 维度 | 自定义 Admin Dashboard | Grafana Dashboard |
|------|----------------------|-------------------|
| 开发工时 | 20h (API 8h + 前端 12h) | **4h** (配置 dashboard JSON) |
| 定制性 | 高 (完全控制 UI) | 中 (Grafana panel 限制) |
| 维护成本 | 持续 (前端升级) | 低 (Grafana Cloud 托管) |
| 用户体验 | 与产品一致的 UI | Grafana 风格 (与产品不一致) |
| 认证 | 复用已有 JWT + requireRole | Grafana 独立认证 |

**建议**:
- **v1 (P0-4)**: 使用 Grafana Dashboard (节省 16h)。将 OLAP 数据通过 Grafana PostgreSQL datasource 展示。
- **v2 (未来)**: 如果产品需要将 analytics 暴露给非技术 admin，再建自定义 Dashboard。

**如果采用此方案**: Phase 4 工时从 64h 降至 **48h**，总工期从 16 周降至 **15 周**。

### 6.4 Apache Iceberg 替代 Raw Parquet

| 维度 | Raw Parquet | Apache Iceberg |
|------|-------------|---------------|
| 复杂度 | 低 (Flink 直接写) | 中 (需 Iceberg catalog) |
| Schema 演进 | 不支持 (新字段需新路径) | 支持 (alter table) |
| 时间旅行 | 不支持 | 支持 (snapshot 回溯) |
| ACID 更新 | 不支持 (append only) | 支持 (merge-on-read) |
| GDPR 删除 | Soft delete only | **Hard delete (row-level)** |
| 额外组件 | 无 | Hive Metastore / REST Catalog |

**结论**: 在当前规模 (1K-10K) 和数据量 (<1GB/月) 下，Iceberg 过度工程。Raw Parquet 足够。如果 GDPR hard delete 成为硬性要求，可在 Phase 5 引入 Iceberg。

---

## 7. GDPR 合规评估

### 7.1 数据清洗策略完整性评估

| 数据层 | 清洗方式 | 清洗时效 | 完整性评估 |
|--------|---------|---------|-----------|
| Redis Session | 即时删除 | 即时 | ✅ 完整 |
| Redis User Profile | 即时删除 | 即时 | ✅ 完整 |
| Kafka 消息 | TTL 过期 | 7-30 天 | ⚠️ 不够 — 应发 tombstone |
| OLAP 数据 | Soft delete (user_id='DELETED') | 即时 | ⚠️ 仍可通过 conversation_id 关联 |
| S3 Parquet | Lifecycle 过期 | 730 天 | ❌ 不合规 — GDPR 要求 30 天内 |
| Flink State | Checkpoint 中可能含 userId | 无主动清洗 | ❌ 未覆盖 |

### 7.2 Kafka 消息 TTL vs 显式删除

**问题**: GDPR "Right to Erasure" 要求在合理期限内 (通常 30 天) 删除个人数据。Kafka 的 `chat.state-changes` topic 设定 30 天保留，刚好在边界线上。

**建议**:
1. 将所有含 PII 的 topic retention 设为 **7 天** (而非 30 天)
2. 对需要长期保留的数据 (state-changes, commands)，在 Flink 写入 Data Lake 时进行 **PII 脱敏** (hash userId)
3. 用户删除请求时，向 compacted topics 发送 tombstone

### 7.3 Data Lake Soft Delete vs Hard Delete

**当前方案**: `UPDATE SET user_id = 'DELETED'` — soft delete。

**问题**:
- Parquet 文件在 S3 上是不可变的。OLAP 层的 soft delete 不影响 S3 原始文件。
- S3 原始 Parquet 文件仍包含用户 userId，直到 lifecycle 过期 (730 天)。

**改进建议**:
1. Flink 写入 Parquet 时，使用 **hashed userId** 替代原始 userId (`SHA256(userId + salt)`)
2. 保留 userId → hash 的映射在 PostgreSQL 中
3. 用户删除时：删除映射记录，hash 不可逆 → 数据实质不可溯源
4. 这样 S3 Parquet 文件无需修改/删除

### 7.4 Right to Erasure 时间线合规

| GDPR 要求 | 当前方案 | 合规性 | 改进 |
|-----------|---------|--------|------|
| 30 天内删除 | Redis: 即时; Kafka: 7-30d TTL; S3: 730d | ❌ S3 不合规 | 用 hashed userId |
| 记录删除操作 | AuditRepo 记录 | ✅ | - |
| 通知第三方 | 无 | N/A (无第三方数据共享) | - |
| 提供数据副本 | 未实现 | ⚠️ 应实现 data export | 新增 API |

---

## 8. 改进建议

### 8.1 Top 5 改进

| # | 改进 | 影响 | 工时节省 | 成本节省 |
|---|------|------|---------|---------|
| **1** | **Phase 3 用 Node.js 消费者替代 Flink** | 去掉最大风险点，降低运维复杂度 | **-18h** | **-$80-240/月** |
| **2** | **Phase 4 用 Grafana Dashboard 替代自定义前端** | 省去前端开发，复用已有 Grafana | **-16h** | $0 |
| **3** | **OLAP 用 TimescaleDB 替代 ClickHouse** | 零新基础设施 | -2h | **-$50-200/月** |
| **4** | **Parquet 中 userId 写入 hash 值** | 解决 GDPR S3 合规问题 | +2h | $0 |
| **5** | **将 Phase 3/4 合并为 3 个 Sprint (非 7 周)** | 去掉 Flink 后可压缩时间 | -2 周 | — |

### 8.2 Phase 3/4 优化后排期

如果采用全部 5 项改进:

```
Week 10-11 : Phase 3 (Node.js 消费者版)
  - 5 个 Kafka consumer 实现 (30h)
  - AlertConsumer + User Profile 注入 (10h)

Week 12-13 : Phase 4 (Grafana + TimescaleDB)
  - Parquet sink 脚本 (非 Flink) (6h)
  - TimescaleDB 建表 + 数据导入 (8h)
  - Grafana Dashboard 配置 (4h)
  - 事件回放 API (8h)

Week 14 : GDPR + 验收
  - GDPR 清洗 + hashed userId (8h)
  - E2E 测试 + 验收 (6h)

总计: 5 周 (vs 原计划 7 周)
总工时: ~80h (vs 原计划 112h)
月成本: ~$91-155 (vs 原计划 $171-465)
```

### 8.3 成本削减机会汇总

| 机会 | 月节省 | 实施难度 |
|------|--------|---------|
| Flink → Node.js 消费者 | $80-240 | 低 (代码量更少) |
| ClickHouse → TimescaleDB | $50-200 | 低 (复用现有 PG) |
| 自定义 Dashboard → Grafana | $0 (开发成本节省 16h) | 低 |
| S3 Standard → S3 Intelligent-Tiering | $0.5-2 | 低 (配置即可) |
| **总计** | **$130-442/月** | |

### 8.4 复杂度削减机会汇总

| 机会 | 减少的系统 | 减少的 on-call 负担 |
|------|-----------|------------------|
| 去掉 Flink | -1 个系统 | -1-2 次/月 事件 |
| 去掉 ClickHouse | -1 个系统 | -1 次/月 事件 |
| 去掉自定义 Dashboard | -1 组前端代码 | 0 |
| **总计** | **-2 个系统, -1 组前端代码** | **-2-3 次/月** |

---

## 总结

P0-4 计划的战略方向正确——为 1K-10K 用户规模提供实时分析、风控告警和 Admin 可观测性。但在当前阶段 (<1K 用户)，**强烈建议采用优化方案**:

1. **Node.js 消费者替代 Flink** — 最大单项改进
2. **TimescaleDB 替代 ClickHouse** — 零额外成本
3. **Grafana Dashboard 先行** — 快速交付

优化后: **5 周 / ~80h / $91-155/月**，相比原计划 **7 周 / 112h / $171-465/月**，时间节省 29%，成本节省 47-67%。

当用户规模突破 5K 或消息吞吐达到 200 msg/s 时，再启动 Flink 迁移计划 (预计额外 3 周)。
