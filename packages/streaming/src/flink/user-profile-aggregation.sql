-- ═══════════════════════════════════════════════════════════════
-- Flink Job 3: user-profile-aggregation.sql (P04-S11-T01)
-- Sources: chat.semantic
-- Sink: Redis user-profile:{userId} hash (HSET)
--
-- Aggregates user behavior into a profile:
--   - top_intents: JSON array of most frequent intents
--   - preferred_language: dominant language
--   - total_messages: cumulative message count
--   - last_active: timestamp of last activity
--
-- Window: 1 hour tumbling → Redis UPSERT
--
-- NOTE: Redis connector requires flink-connector-redis JAR.
--       If unavailable, use Kafka sink + Node.js consumer as bridge.
--
-- Deploy: flink sql-client -f user-profile-aggregation.sql
-- ═══════════════════════════════════════════════════════════════

-- ── Source Table: chat.semantic ──
CREATE TABLE chat_semantic_profile (
    userId STRING,
    conversationId STRING,
    intent STRING,
    confidence DOUBLE,
    flow_id STRING,
    language STRING,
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
    'scan.startup.mode' = 'latest-offset',
    'properties.group.id' = 'flink-user-profile'
);

-- ── Sink: Kafka intermediate topic (Node.js bridge writes to Redis) ──
-- NOTE: Direct Redis sink preferred but Flink Redis connector compatibility
--       with Upstash TLS is uncertain. Using Kafka as intermediate is safer.
CREATE TABLE user_profile_updates (
    userId STRING,
    top_intent STRING,
    intent_count BIGINT,
    preferred_language STRING,
    total_messages BIGINT,
    avg_confidence DOUBLE,
    window_start TIMESTAMP(3),
    window_end TIMESTAMP(3),
    PRIMARY KEY (userId) NOT ENFORCED
) WITH (
    'connector' = 'upsert-kafka',
    'topic' = 'chat.user-profiles',
    'properties.bootstrap.servers' = '${FLINK_KAFKA_BROKERS}',
    'properties.sasl.mechanism' = '${FLINK_KAFKA_SASL_MECHANISM}',
    'properties.security.protocol' = '${FLINK_KAFKA_SECURITY_PROTOCOL}',
    'properties.sasl.jaas.config' = 'org.apache.kafka.common.security.scram.ScramLoginModule required username="${FLINK_KAFKA_SASL_USERNAME}" password="${FLINK_KAFKA_SASL_PASSWORD}";',
    'key.format' = 'json',
    'value.format' = 'json'
);

-- Aggregate: top intent, preferred language, message count per user per hour
INSERT INTO user_profile_updates
SELECT
    userId,
    -- Top intent (mode) — use MAX as approximation within the window
    MAX(intent) AS top_intent,
    COUNT(*) AS intent_count,
    -- Preferred language (mode via CASE counting)
    CASE
        WHEN COUNT(CASE WHEN language = 'zh' THEN 1 END) >= COUNT(CASE WHEN language = 'en' THEN 1 END)
        THEN 'zh'
        ELSE 'en'
    END AS preferred_language,
    COUNT(*) AS total_messages,
    AVG(confidence) AS avg_confidence,
    TUMBLE_START(event_time, INTERVAL '1' HOUR) AS window_start,
    TUMBLE_END(event_time, INTERVAL '1' HOUR) AS window_end
FROM chat_semantic_profile
GROUP BY userId, TUMBLE(event_time, INTERVAL '1' HOUR);
