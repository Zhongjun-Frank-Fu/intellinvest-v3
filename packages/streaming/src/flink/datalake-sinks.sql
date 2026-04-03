-- ═══════════════════════════════════════════════════════════════
-- Flink Data Lake Sinks (P04-S13-T01)
-- 5 Kafka topics → S3 Parquet (raw event archival)
--
-- These sinks archive raw events to the data lake for OLAP queries.
-- Separate from aggregation jobs — these store the full event payload.
--
-- Deploy: flink sql-client -f datalake-sinks.sql
-- ═══════════════════════════════════════════════════════════════

-- ══════════════════════════════════════════════════════════
-- 1. chat.semantic → datalake
-- ══════════════════════════════════════════════════════════

CREATE TABLE dl_source_semantic (
    userId STRING,
    conversationId STRING,
    intent STRING,
    confidence DOUBLE,
    flow_id STRING,
    language STRING,
    trace_id STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.semantic',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset',
    'properties.group.id' = 'flink-datalake-semantic'
);

CREATE TABLE datalake_chat_semantic (
    userId STRING,
    conversationId STRING,
    intent STRING,
    confidence DOUBLE,
    flow_id STRING,
    language STRING,
    trace_id STRING,
    event_time TIMESTAMP(3),
    dt STRING
) PARTITIONED BY (dt)
WITH (
    'connector' = 'filesystem',
    'path' = 's3://${FLINK_S3_BUCKET}/chat-semantic/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

INSERT INTO datalake_chat_semantic
SELECT userId, conversationId, intent, confidence, flow_id, language, trace_id,
       event_time, DATE_FORMAT(event_time, 'yyyy-MM-dd') AS dt
FROM dl_source_semantic;

-- ══════════════════════════════════════════════════════════
-- 2. chat.state-changes → datalake
-- ══════════════════════════════════════════════════════════

CREATE TABLE dl_source_state_changes (
    conversationId STRING,
    from_state STRING,
    to_state STRING,
    trigger_intent STRING,
    active_flow STRING,
    turn_id INT,
    trace_id STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.state-changes',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset',
    'properties.group.id' = 'flink-datalake-state'
);

CREATE TABLE datalake_chat_state_changes (
    conversationId STRING,
    from_state STRING,
    to_state STRING,
    trigger_intent STRING,
    active_flow STRING,
    turn_id INT,
    trace_id STRING,
    event_time TIMESTAMP(3),
    dt STRING
) PARTITIONED BY (dt)
WITH (
    'connector' = 'filesystem',
    'path' = 's3://${FLINK_S3_BUCKET}/chat-state-changes/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

INSERT INTO datalake_chat_state_changes
SELECT conversationId, from_state, to_state, trigger_intent, active_flow, turn_id, trace_id,
       event_time, DATE_FORMAT(event_time, 'yyyy-MM-dd') AS dt
FROM dl_source_state_changes;

-- ══════════════════════════════════════════════════════════
-- 3. chat.responses → datalake
-- ══════════════════════════════════════════════════════════

CREATE TABLE dl_source_responses (
    conversationId STRING,
    traceId STRING,
    type STRING,
    card_type STRING,
    latency_ms BIGINT,
    response_type STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.responses',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset',
    'properties.group.id' = 'flink-datalake-responses'
);

CREATE TABLE datalake_chat_responses (
    conversationId STRING,
    traceId STRING,
    type STRING,
    card_type STRING,
    latency_ms BIGINT,
    response_type STRING,
    event_time TIMESTAMP(3),
    dt STRING
) PARTITIONED BY (dt)
WITH (
    'connector' = 'filesystem',
    'path' = 's3://${FLINK_S3_BUCKET}/chat-responses/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

INSERT INTO datalake_chat_responses
SELECT conversationId, traceId, type, card_type, latency_ms, response_type,
       event_time, DATE_FORMAT(event_time, 'yyyy-MM-dd') AS dt
FROM dl_source_responses;

-- ══════════════════════════════════════════════════════════
-- 4. chat.commands → datalake
-- ══════════════════════════════════════════════════════════

CREATE TABLE dl_source_commands (
    userId STRING,
    conversationId STRING,
    command STRING,
    module STRING,
    trace_id STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.commands',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset',
    'properties.group.id' = 'flink-datalake-commands'
);

CREATE TABLE datalake_chat_commands (
    userId STRING,
    conversationId STRING,
    command STRING,
    module STRING,
    trace_id STRING,
    event_time TIMESTAMP(3),
    dt STRING
) PARTITIONED BY (dt)
WITH (
    'connector' = 'filesystem',
    'path' = 's3://${FLINK_S3_BUCKET}/chat-commands/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

INSERT INTO datalake_chat_commands
SELECT userId, conversationId, command, module, trace_id,
       event_time, DATE_FORMAT(event_time, 'yyyy-MM-dd') AS dt
FROM dl_source_commands;

-- ══════════════════════════════════════════════════════════
-- 5. chat.cards → datalake (raw events, not aggregated)
-- ══════════════════════════════════════════════════════════

CREATE TABLE dl_source_cards (
    conversationId STRING,
    card_type STRING,
    render_mode STRING,
    trace_id STRING,
    `timestamp` BIGINT,
    event_time AS TO_TIMESTAMP_LTZ(`timestamp`, 3),
    WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND
) WITH (
    'connector' = 'kafka',
    'topic' = 'chat.cards',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'format' = 'json',
    'scan.startup.mode' = 'latest-offset',
    'properties.group.id' = 'flink-datalake-cards'
);

CREATE TABLE datalake_chat_cards (
    conversationId STRING,
    card_type STRING,
    render_mode STRING,
    trace_id STRING,
    event_time TIMESTAMP(3),
    dt STRING
) PARTITIONED BY (dt)
WITH (
    'connector' = 'filesystem',
    'path' = 's3://${FLINK_S3_BUCKET}/chat-cards/',
    'format' = 'parquet',
    'sink.rolling-policy.rollover-interval' = '1 h',
    'sink.rolling-policy.file-size' = '128MB',
    'sink.partition-commit.policy.kind' = 'success-file',
    'sink.partition-commit.trigger' = 'partition-time',
    'partition.time-extractor.timestamp-pattern' = 'yyyy-MM-dd'
);

INSERT INTO datalake_chat_cards
SELECT conversationId, card_type, render_mode, trace_id,
       event_time, DATE_FORMAT(event_time, 'yyyy-MM-dd') AS dt
FROM dl_source_cards;
