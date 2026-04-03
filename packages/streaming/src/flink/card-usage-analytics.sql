-- ═══════════════════════════════════════════════════════════════
-- Flink Job 5: card-usage-analytics.sql (P04-S11-T03)
-- Source: chat.cards (P0-2)
-- Sink: S3 Parquet (s3://intellinvest-datalake/card-usage/)
--
-- Aggregates card usage per type per hour:
--   - usage_count: total card renders
--   - react_count: React-rendered cards
--   - html_bridge_count: HTML bridge-rendered cards
--
-- Window: 1 hour tumbling → Parquet files (date-partitioned)
--
-- Deploy: flink sql-client -f card-usage-analytics.sql
-- ═══════════════════════════════════════════════════════════════

-- ── Source Table: chat.cards ──
CREATE TABLE chat_cards (
    conversationId STRING,
    card_type STRING,
    render_mode STRING,
    card_data STRING,
    trace_id STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '10' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.cards',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Sink: Parquet on S3 (hourly aggregated card usage) ──
CREATE TABLE card_usage_hourly (
    card_type STRING,
    usage_count BIGINT,
    react_count BIGINT,
    html_bridge_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3),
    dt STRING
) PARTITIONED BY (dt)
WITH (
    'connector' = 'filesystem',
    'path' = 's3://${FLINK_S3_BUCKET}/card-usage/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

INSERT INTO card_usage_hourly
SELECT
    card_type,
    COUNT(*) AS usage_count,
    COUNT(CASE WHEN render_mode = 'react' THEN 1 END) AS react_count,
    COUNT(CASE WHEN render_mode = 'html_bridge' THEN 1 END) AS html_bridge_count,
    TUMBLE_START(event_time, INTERVAL '1' HOUR) AS window_start,
    TUMBLE_END(event_time, INTERVAL '1' HOUR) AS window_end,
    DATE_FORMAT(TUMBLE_START(event_time, INTERVAL '1' HOUR), 'yyyy-MM-dd') AS dt
FROM chat_cards
GROUP BY card_type, TUMBLE(event_time, INTERVAL '1' HOUR);
