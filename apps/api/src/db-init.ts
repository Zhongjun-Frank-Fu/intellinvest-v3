/**
 * Initialize the SQLite database with all required tables.
 * Run: npx tsx apps/api/src/db-init.ts
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
const dbPath = process.env.SQLITE_PATH ?? './dev.db';
console.log(`[db-init] Initializing SQLite database at: ${dbPath}`);

const client = createClient({ url: `file:${dbPath}` });
const db = drizzle(client);

const statements = [
  // SQLite pragmas for reliability and performance
  `PRAGMA journal_mode = WAL`,
  `PRAGMA foreign_keys = ON`,
  `PRAGMA synchronous = NORMAL`,
  `PRAGMA busy_timeout = 5000`,
  // Users
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL, password_hash TEXT NOT NULL, display_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'active', onboarding_status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email)`,
  // Goals
  `CREATE TABLE IF NOT EXISTS user_goals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, description TEXT, target_amount TEXT, target_date TEXT, priority INTEGER NOT NULL DEFAULT 3, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Strategies
  `CREATE TABLE IF NOT EXISTS strategies (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), goal_id TEXT NOT NULL REFERENCES user_goals(id), name TEXT NOT NULL, current_version INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'draft', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Strategy Versions
  `CREATE TABLE IF NOT EXISTS strategy_versions (id TEXT PRIMARY KEY, strategy_id TEXT NOT NULL REFERENCES strategies(id), version INTEGER NOT NULL, methodology TEXT NOT NULL, asset_allocation TEXT NOT NULL, risk_parameters TEXT NOT NULL, constraints TEXT, rationale TEXT, ai_run_id TEXT, change_reason TEXT, fitness_score INTEGER, fitness_evaluated_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Tactics
  `CREATE TABLE IF NOT EXISTS tactics (id TEXT PRIMARY KEY, strategy_version_id TEXT NOT NULL REFERENCES strategy_versions(id), title TEXT NOT NULL, description TEXT NOT NULL, action_type TEXT NOT NULL, target_asset TEXT, frequency TEXT NOT NULL, parameters TEXT, priority INTEGER NOT NULL DEFAULT 3, status TEXT NOT NULL DEFAULT 'active', ai_run_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Tasks
  `CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, tactic_id TEXT NOT NULL REFERENCES tactics(id), title TEXT NOT NULL, description TEXT, action_type TEXT NOT NULL, target_asset TEXT, target_quantity TEXT, due_date TEXT, status TEXT NOT NULL DEFAULT 'pending', ai_run_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Daily Tasks
  `CREATE TABLE IF NOT EXISTS daily_tasks (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), scheduled_date TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'should', status TEXT NOT NULL DEFAULT 'pending', completion_note TEXT, completed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Portfolios
  `CREATE TABLE IF NOT EXISTS portfolios (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), connector_account_id TEXT, name TEXT NOT NULL, portfolio_type TEXT NOT NULL, base_currency TEXT NOT NULL DEFAULT 'USD', status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Positions
  `CREATE TABLE IF NOT EXISTS positions (id TEXT PRIMARY KEY, portfolio_id TEXT NOT NULL REFERENCES portfolios(id), symbol TEXT NOT NULL, asset_type TEXT NOT NULL, quantity TEXT NOT NULL, cost_basis TEXT NOT NULL, current_price TEXT, market_value TEXT, unrealized_pnl TEXT, last_synced_at TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Execution
  `CREATE TABLE IF NOT EXISTS execution_intents (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), portfolio_id TEXT NOT NULL REFERENCES portfolios(id), daily_task_id TEXT, intent_type TEXT NOT NULL, symbol TEXT NOT NULL, quantity TEXT NOT NULL, rationale TEXT, risk_level TEXT NOT NULL, risk_warnings TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'proposed', proposed_by TEXT NOT NULL, ai_run_id TEXT, expires_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS order_requests (id TEXT PRIMARY KEY, execution_intent_id TEXT NOT NULL, portfolio_id TEXT NOT NULL, order_type TEXT NOT NULL, side TEXT NOT NULL, symbol TEXT NOT NULL, quantity TEXT NOT NULL, limit_price TEXT, time_in_force TEXT NOT NULL, idempotency_key TEXT NOT NULL, approved_by TEXT NOT NULL, approved_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS order_results (id TEXT PRIMARY KEY, order_request_id TEXT NOT NULL, external_order_id TEXT, filled_quantity TEXT NOT NULL, filled_price TEXT NOT NULL, commission TEXT, status TEXT NOT NULL, raw_response TEXT, completed_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Market
  `CREATE TABLE IF NOT EXISTS market_snapshots (id TEXT PRIMARY KEY, snapshot_date TEXT NOT NULL, snapshot_time TEXT NOT NULL, indices TEXT NOT NULL, trend_bias TEXT NOT NULL, volatility_regime TEXT NOT NULL, key_drivers TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS news_items (id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT, source_name TEXT NOT NULL, source_url TEXT NOT NULL, published_at TEXT NOT NULL, relevance_score TEXT NOT NULL, symbols TEXT NOT NULL DEFAULT '[]', sentiment TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS sentiment_snapshots (id TEXT PRIMARY KEY, snapshot_date TEXT NOT NULL, sentiment_regime TEXT NOT NULL, fear_greed_index INTEGER NOT NULL, confidence TEXT NOT NULL, data_sources TEXT NOT NULL, ai_run_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // AI Runs
  `CREATE TABLE IF NOT EXISTS ai_runs (id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, use_case TEXT NOT NULL, prompt_id TEXT NOT NULL, prompt_version TEXT NOT NULL, provider_id TEXT NOT NULL, model_id TEXT NOT NULL, input_hash TEXT NOT NULL, output_valid INTEGER NOT NULL, fallback_used INTEGER NOT NULL DEFAULT 0, latency_ms INTEGER NOT NULL, token_input INTEGER NOT NULL, token_output INTEGER NOT NULL, error_message TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Audit
  `CREATE TABLE IF NOT EXISTS audit_events (id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, actor_id TEXT NOT NULL, actor_type TEXT NOT NULL, module TEXT NOT NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, before_snapshot TEXT, after_snapshot TEXT, metadata TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Reports
  `CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), report_type TEXT NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL, current_version INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'generating', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Notifications
  `CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), type TEXT NOT NULL, title TEXT NOT NULL, description TEXT, icon TEXT NOT NULL DEFAULT 'info', href TEXT, read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Settings
  `CREATE TABLE IF NOT EXISTS user_settings (id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id), theme TEXT NOT NULL DEFAULT 'auto', language TEXT NOT NULL DEFAULT 'en', currency TEXT NOT NULL DEFAULT 'USD', timezone TEXT NOT NULL DEFAULT 'America/New_York', notifications_enabled TEXT NOT NULL DEFAULT '{"execution":true,"task":true,"market":true,"portfolio":true,"system":true}', trading_defaults TEXT NOT NULL DEFAULT '{"order_type":"market","time_in_force":"day","confirm_before_execute":true}', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Community
  `CREATE TABLE IF NOT EXISTS published_strategies (id TEXT PRIMARY KEY, strategy_id TEXT NOT NULL, author_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT, tags TEXT NOT NULL DEFAULT '[]', risk_level TEXT NOT NULL, expected_return TEXT, status TEXT NOT NULL DEFAULT 'published', clone_count INTEGER NOT NULL DEFAULT 0, avg_rating TEXT NOT NULL DEFAULT '0', review_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS strategy_reviews (id TEXT PRIMARY KEY, published_strategy_id TEXT NOT NULL, author_id TEXT NOT NULL, rating INTEGER NOT NULL, comment TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS strategy_clones (id TEXT PRIMARY KEY, published_strategy_id TEXT NOT NULL, user_id TEXT NOT NULL, cloned_strategy_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Connectors
  `CREATE TABLE IF NOT EXISTS connector_accounts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), connector_type TEXT NOT NULL, provider_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'disconnected', credentials_ref TEXT NOT NULL, metadata TEXT, last_synced_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS connector_actions (id TEXT PRIMARY KEY, connector_account_id TEXT NOT NULL, action_type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', result TEXT, error_message TEXT, idempotency_key TEXT NOT NULL, trace_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // User Memories
  `CREATE TABLE IF NOT EXISTS user_memories (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), category TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS user_memories_user_category_key_idx ON user_memories(user_id, category, key)`,
  // Conversations
  `CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT 'New Conversation', context TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS conversations_user_id_idx ON conversations(user_id)`,
  `CREATE INDEX IF NOT EXISTS conversations_user_status_idx ON conversations(user_id, status)`,
  `CREATE TABLE IF NOT EXISTS conversation_messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id), role TEXT NOT NULL, content TEXT NOT NULL, card_data TEXT, emotion TEXT, setup_state TEXT, session_state TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS conv_messages_conversation_id_idx ON conversation_messages(conversation_id)`,
  // Market data — aligned with Drizzle schema (packages/domain/src/schema/market.ts)
  `CREATE TABLE IF NOT EXISTS stock_quotes (id TEXT PRIMARY KEY, symbol TEXT NOT NULL UNIQUE, price TEXT NOT NULL, change TEXT NOT NULL, change_pct TEXT NOT NULL, volume INTEGER, market_cap TEXT, pe_ratio TEXT, day_high TEXT, day_low TEXT, open TEXT, previous_close TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS technical_indicators (id TEXT PRIMARY KEY, symbol TEXT NOT NULL UNIQUE, indicator_data TEXT NOT NULL, source TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS sector_performance (id TEXT PRIMARY KEY, sector TEXT NOT NULL, change_pct TEXT NOT NULL, snapshot_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS market_movers (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, name TEXT NOT NULL, price TEXT NOT NULL, change_pct TEXT NOT NULL, volume INTEGER, mover_type TEXT NOT NULL, snapshot_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  // Data Architecture v0.2 — new market data tables
  `CREATE TABLE IF NOT EXISTS ohlcv_bars (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, bar_date TEXT NOT NULL, timeframe TEXT NOT NULL, open TEXT NOT NULL, high TEXT NOT NULL, low TEXT NOT NULL, close TEXT NOT NULL, volume INTEGER, adj_close TEXT, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ohlcv_symbol_date_tf_idx ON ohlcv_bars(symbol, bar_date, timeframe)`,
  `CREATE INDEX IF NOT EXISTS ohlcv_symbol_date_idx ON ohlcv_bars(symbol, bar_date)`,
  `CREATE TABLE IF NOT EXISTS financial_statements (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, statement_type TEXT NOT NULL, period TEXT NOT NULL, fiscal_date TEXT NOT NULL, filed_date TEXT, data TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS fin_stmt_unique_idx ON financial_statements(symbol, statement_type, period, fiscal_date)`,
  `CREATE TABLE IF NOT EXISTS company_profiles (id TEXT PRIMARY KEY, symbol TEXT NOT NULL UNIQUE, name TEXT NOT NULL, sector TEXT, industry TEXT, market_cap TEXT, description TEXT, ceo TEXT, website TEXT, employees INTEGER, ipo_date TEXT, exchange TEXT, country TEXT, logo_url TEXT, source TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS analyst_ratings (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, analyst_name TEXT, firm TEXT NOT NULL, rating TEXT NOT NULL, target_price TEXT, published_at TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS analyst_ratings_symbol_idx ON analyst_ratings(symbol)`,
  `CREATE TABLE IF NOT EXISTS earnings_calendar (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, earnings_date TEXT NOT NULL, fiscal_quarter TEXT, eps_estimate TEXT, eps_actual TEXT, revenue_estimate TEXT, revenue_actual TEXT, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS earnings_symbol_date_idx ON earnings_calendar(symbol, earnings_date)`,
  `CREATE TABLE IF NOT EXISTS economic_indicators (id TEXT PRIMARY KEY, indicator_name TEXT NOT NULL, value TEXT NOT NULL, period TEXT NOT NULL, released_at TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS econ_ind_name_period_idx ON economic_indicators(indicator_name, period)`,
];

for (const stmt of statements) {
  await db.run(sql.raw(stmt));
}

console.log(`[db-init] Created ${statements.length} tables/indexes successfully`);
client.close();
