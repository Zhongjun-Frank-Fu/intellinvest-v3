-- ═══════════════════════════════════════════════════════════════
-- OLAP Materialized Views — P04-S14-T01
-- TimescaleDB continuous aggregates for Admin Analytics APIs
--
-- These views auto-refresh on schedule, providing fast queries
-- for the Admin Dashboard without scanning raw data.
--
-- Run after schema.sql:
--   psql $DATABASE_URL -f infrastructure/olap/materialized-views.sql
-- ═══════════════════════════════════════════════════════════════

-- ══════════════════════════════════════════════════════════
-- 1. Intent distribution — hourly aggregation
-- API: GET /v3/admin/analytics/intent-distribution
-- ══════════════════════════════════════════════════════════

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_intent_hourly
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
    schedule_interval => INTERVAL '1 hour',
    if_not_exists => TRUE);

-- ══════════════════════════════════════════════════════════
-- 2. Session quality — hourly aggregation
-- API: GET /v3/admin/analytics/session-quality
-- ══════════════════════════════════════════════════════════

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_quality_hourly
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', time) AS bucket,
    avg(quality_score) AS avg_quality,
    min(quality_score) AS min_quality,
    max(quality_score) AS max_quality,
    avg(avg_latency_ms) AS avg_latency,
    count(*) AS session_count
FROM analytics.session_quality
GROUP BY bucket
WITH NO DATA;

SELECT add_continuous_aggregate_policy('analytics.mv_quality_hourly',
    start_offset => INTERVAL '3 hours',
    end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '1 hour',
    if_not_exists => TRUE);

-- ══════════════════════════════════════════════════════════
-- 3. Card usage — daily aggregation
-- API: GET /v3/admin/analytics/card-usage
-- ══════════════════════════════════════════════════════════

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_card_daily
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

SELECT add_continuous_aggregate_policy('analytics.mv_card_daily',
    start_offset => INTERVAL '3 days',
    end_offset => INTERVAL '1 day',
    schedule_interval => INTERVAL '1 day',
    if_not_exists => TRUE);

-- ══════════════════════════════════════════════════════════
-- 4. Command distribution — daily aggregation
-- API: GET /v3/admin/analytics/ai-cost (command volume proxy)
-- ══════════════════════════════════════════════════════════

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_commands_daily
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 day', time) AS bucket,
    command,
    count(*) AS cmd_count
FROM analytics.chat_commands
GROUP BY bucket, command
WITH NO DATA;

SELECT add_continuous_aggregate_policy('analytics.mv_commands_daily',
    start_offset => INTERVAL '3 days',
    end_offset => INTERVAL '1 day',
    schedule_interval => INTERVAL '1 day',
    if_not_exists => TRUE);
