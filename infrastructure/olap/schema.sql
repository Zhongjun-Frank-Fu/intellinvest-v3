-- ═══════════════════════════════════════════════════════════════
-- OLAP Schema — P04-S14-T01
-- Target: TimescaleDB (Neon PostgreSQL with TimescaleDB extension)
--
-- Creates analytics schema with 5 hypertables for time-series data:
--   1. chat_semantic — intent analytics
--   2. session_quality — session quality scores
--   3. chat_commands — command audit trail
--   4. chat_cards — card usage events
--   5. chat_state_changes — state transitions (event replay)
--
-- Run: psql $DATABASE_URL -f infrastructure/olap/schema.sql
-- ═══════════════════════════════════════════════════════════════

-- Enable TimescaleDB
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

-- Create analytics schema (isolated from app tables)
CREATE SCHEMA IF NOT EXISTS analytics;

-- ══════════════════════════════════════════════════════════
-- 1. Intent Analytics
-- ══════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS analytics.chat_semantic (
    time TIMESTAMPTZ NOT NULL,
    user_id TEXT NOT NULL,
    conversation_id TEXT,
    intent TEXT,
    confidence DOUBLE PRECISION,
    flow_id TEXT,
    language TEXT,
    trace_id TEXT
);

SELECT create_hypertable('analytics.chat_semantic', 'time', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_semantic_user ON analytics.chat_semantic (user_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_semantic_intent ON analytics.chat_semantic (intent, time DESC);

-- ══════════════════════════════════════════════════════════
-- 2. Session Quality
-- ══════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS analytics.session_quality (
    time TIMESTAMPTZ NOT NULL,
    conversation_id TEXT NOT NULL,
    card_success_rate DOUBLE PRECISION,
    avg_latency_ms DOUBLE PRECISION,
    p95_latency_ms DOUBLE PRECISION,
    error_rate DOUBLE PRECISION,
    quality_score DOUBLE PRECISION,
    message_count INTEGER
);

SELECT create_hypertable('analytics.session_quality', 'time', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_quality_conv ON analytics.session_quality (conversation_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_quality_score ON analytics.session_quality (quality_score, time DESC);

-- ══════════════════════════════════════════════════════════
-- 3. Command Audit Trail
-- ══════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS analytics.chat_commands (
    time TIMESTAMPTZ NOT NULL,
    user_id TEXT NOT NULL,
    conversation_id TEXT,
    command TEXT,
    module TEXT,
    trace_id TEXT
);

SELECT create_hypertable('analytics.chat_commands', 'time', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_commands_user ON analytics.chat_commands (user_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_commands_cmd ON analytics.chat_commands (command, time DESC);

-- ══════════════════════════════════════════════════════════
-- 4. Card Usage Events
-- ══════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS analytics.chat_cards (
    time TIMESTAMPTZ NOT NULL,
    card_type TEXT NOT NULL,
    usage_count BIGINT DEFAULT 1,
    react_count BIGINT DEFAULT 0,
    html_bridge_count BIGINT DEFAULT 0
);

SELECT create_hypertable('analytics.chat_cards', 'time', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_cards_type ON analytics.chat_cards (card_type, time DESC);

-- ══════════════════════════════════════════════════════════
-- 5. State Transitions (Event Replay)
-- ══════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS analytics.chat_state_changes (
    time TIMESTAMPTZ NOT NULL,
    conversation_id TEXT NOT NULL,
    from_state TEXT,
    to_state TEXT,
    trigger_intent TEXT,
    active_flow TEXT,
    turn_id INTEGER,
    trace_id TEXT
);

SELECT create_hypertable('analytics.chat_state_changes', 'time', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_state_conv ON analytics.chat_state_changes (conversation_id, time ASC);
