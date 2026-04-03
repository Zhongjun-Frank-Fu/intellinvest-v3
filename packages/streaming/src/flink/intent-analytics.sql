-- ═══════════════════════════════════════════════════════════════
-- Flink Job 1: intent-analytics.sql (P04-S10-T02)
-- Source: chat.semantic (P0-2)
-- Sinks: chat.alerts.intent-oscillation, chat.alerts.low-confidence
--
-- Detects:
--   1. Intent oscillation — >5 distinct intents in 5min window
--   2. Low confidence — avg confidence <0.5 over 10min with >=5 events
--
-- Deploy: flink sql-client -f intent-analytics.sql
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

-- ── Sink: Intent oscillation alerts (5min, >5 distinct intents) ──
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

-- ── Sink: Low confidence alerts (10min, avg <0.5, >=5 events) ──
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
