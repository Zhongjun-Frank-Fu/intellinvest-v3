-- ═══════════════════════════════════════════════════════════════
-- Flink Job 4: risk-detection.sql (P04-S11-T02)
-- Source: chat.commands (P0-2)
-- Sinks: chat.alerts.rapid-strategy, chat.alerts.command-flood
--
-- Risk rules:
--   1. Rapid strategy changes — >3 strategy commands in 10min
--   2. Command flood — >20 any commands in 5min
--
-- Complements chat-cep.sql (message-level) with command-level risk.
--
-- Deploy: flink sql-client -f risk-detection.sql
-- ═══════════════════════════════════════════════════════════════

-- ── Source Table: chat.commands ──
CREATE TABLE chat_commands (
    userId STRING,
    conversationId STRING,
    command STRING,
    module STRING,
    trace_id STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.commands',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset'
);

-- ── Sink: Rapid strategy modification alerts (>3 in 10min) ──
CREATE TABLE rapid_strategy_alerts (
    userId STRING,
    strategy_cmd_count BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.rapid-strategy',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json'
);

INSERT INTO rapid_strategy_alerts
SELECT
    userId,
    COUNT(*) AS strategy_cmd_count,
    TUMBLE_START(event_time, INTERVAL '10' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '10' MINUTE) AS window_end
FROM chat_commands
WHERE command IN ('generate-strategy', 'strategy-refine', 'strategy-update')
GROUP BY userId, TUMBLE(event_time, INTERVAL '10' MINUTE)
HAVING COUNT(*) > 3;

-- ── Sink: Command flood alerts (>20 any commands in 5min) ──
CREATE TABLE command_flood_alerts (
    userId STRING,
    total_commands BIGINT,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3)
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.alerts.command-flood',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json'
);

INSERT INTO command_flood_alerts
SELECT
    userId,
    COUNT(*) AS total_commands,
    TUMBLE_START(event_time, INTERVAL '5' MINUTE) AS window_start,
    TUMBLE_END(event_time, INTERVAL '5' MINUTE) AS window_end
FROM chat_commands
GROUP BY userId, TUMBLE(event_time, INTERVAL '5' MINUTE)
HAVING COUNT(*) > 20;
