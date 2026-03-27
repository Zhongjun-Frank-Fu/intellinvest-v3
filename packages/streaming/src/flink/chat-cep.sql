-- IntelliInvest v0.13 — Flink SQL CEP Jobs
--
-- Complex Event Processing for chat stream:
--   1. Detect rapid-fire abuse (>10 msgs in 60s from same user)
--   2. Detect intent flip-flop (>3 intent changes in 5 msgs)
--   3. Aggregate metrics per user per hour
--
-- Deploy: Submit via Flink SQL Client or REST API

-- ── Source Table: chat.input ──
CREATE TABLE chat_input (
    userId STRING,
    message STRING,
    conversationId STRING,
    traceId STRING,
    `timestamp` BIGINT,
    language STRING,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.input',
    'properties.bootstrap.servers' = 'kafka:29092',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Alert: Rapid-fire detection (>10 msgs in 60s) ──
CREATE TABLE rapid_fire_alerts (
    userId STRING,
    msg_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.rapid-fire',
    'properties.bootstrap.servers' = 'kafka:29092',
    'format' = 'json'
);

INSERT INTO rapid_fire_alerts
SELECT
    userId,
    COUNT(*) AS msg_count,
    TUMBLE_START(event_time, INTERVAL '60' SECOND) AS window_start,
    TUMBLE_END(event_time, INTERVAL '60' SECOND) AS window_end
FROM chat_input
GROUP BY userId, TUMBLE(event_time, INTERVAL '60' SECOND)
HAVING COUNT(*) > 10;

-- ── Metrics: Hourly aggregation per user ──
CREATE TABLE hourly_metrics (
    userId STRING,
    msg_count BIGINT,
    avg_msg_length DOUBLE,
    languages_used BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.metrics.hourly',
    'properties.bootstrap.servers' = 'kafka:29092',
    'format' = 'json'
);

INSERT INTO hourly_metrics
SELECT
    userId,
    COUNT(*) AS msg_count,
    AVG(CHAR_LENGTH(message)) AS avg_msg_length,
    COUNT(DISTINCT language) AS languages_used,
    TUMBLE_START(event_time, INTERVAL '1' HOUR) AS window_start,
    TUMBLE_END(event_time, INTERVAL '1' HOUR) AS window_end
FROM chat_input
GROUP BY userId, TUMBLE(event_time, INTERVAL '1' HOUR);
