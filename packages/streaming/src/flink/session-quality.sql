-- ═══════════════════════════════════════════════════════════════
-- Flink Job 2: session-quality.sql (P04-S10-T03)
-- Source: chat.responses (P0-2)
-- Sink: chat.quality-scores
--
-- Quality score formula (0-100):
--   card_success_rate * 40 + latency_score * 30 + error_free_rate * 30
--
-- Scoring bands:
--   90+: Excellent   70-89: Good   50-69: Needs improvement   <50: Alert
--
-- Deploy: flink sql-client -f session-quality.sql
-- ═══════════════════════════════════════════════════════════════

-- ── Source Table: chat.responses ──
CREATE TABLE chat_responses (
    conversationId STRING,
    traceId STRING,
    type STRING,
    response_text STRING,
    card_type STRING,
    latency_ms BIGINT,
    response_type STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '10' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.responses',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Sink: Quality scores (15min tumbling window) ──
CREATE TABLE quality_scores (
    conversationId STRING,
    card_success_rate DOUBLE,
    avg_latency_ms DOUBLE,
    p95_latency_ms DOUBLE,
    error_rate DOUBLE,
    quality_score DOUBLE,
    message_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.quality-scores',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json'
);

INSERT INTO quality_scores
SELECT
    conversationId,
    -- Card success rate: % of responses that produced a card
    CAST(COUNT(CASE WHEN card_type IS NOT NULL AND card_type <> '' THEN 1 END) AS DOUBLE) / COUNT(*) AS card_success_rate,
    -- Average latency
    AVG(CAST(latency_ms AS DOUBLE)) AS avg_latency_ms,
    -- P95 latency (approx — PERCENTILE_CONT not supported in Flink SQL)
    APPROX_PERCENTILE(CAST(latency_ms AS DOUBLE), 0.95) AS p95_latency_ms,
    -- Error rate
    CAST(COUNT(CASE WHEN response_type = 'error' THEN 1 END) AS DOUBLE) / COUNT(*) AS error_rate,
    -- Composite quality score (0-100)
    (CAST(COUNT(CASE WHEN card_type IS NOT NULL AND card_type <> '' THEN 1 END) AS DOUBLE) / COUNT(*)) * 40.0
    + (1.0 - LEAST(AVG(CAST(latency_ms AS DOUBLE)) / 15000.0, 1.0)) * 30.0
    + (1.0 - CAST(COUNT(CASE WHEN response_type = 'error' THEN 1 END) AS DOUBLE) / COUNT(*)) * 30.0
    AS quality_score,
    COUNT(*) AS message_count,
    TUMBLE_START(event_time, INTERVAL '15' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '15' MINUTE) AS window_end
FROM chat_responses
GROUP BY conversationId, TUMBLE(event_time, INTERVAL '15' MINUTE)
HAVING COUNT(*) >= 3;
