import Fastify from 'fastify';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import * as schema from '@intellinvest/domain/schema';
import { MockBrokerAdapter, createMarketAdapterManager } from '@intellinvest/connectors';
import {
  UserRepository,
  GoalRepository,
  StrategyRepository,
  DailyTaskRepository,
  PortfolioRepository,
  TacticRepository,
  ExecutionRepository,
  MarketRepository,
  NotificationRepository,
  ReportRepository,
  ConnectorRepository,
  SettingsRepository,
  CommunityRepository,
  MemoryRepository,
  ConversationRepository,
  OhlcvRepository,
  FinancialsRepository,
  CompanyProfileRepository,
  AnalystRatingRepository,
  EarningsCalendarRepository,
  EconomicIndicatorRepository,
  EventRepository,
  PortfolioSnapshotRepository,
  PromptRepository,
  FeatureFlagRepository,
  AuditRepository,
  AiTaskRunRepository,
  EvalRepository,
  SemanticContextRepository,
} from '@intellinvest/domain/repositories';
import { InProcessEventBus, PersistingEventBus } from '@intellinvest/domain/events';
import { InMemorySessionStore } from '@intellinvest/domain/session';
import { InMemoryTokenBudget } from '@intellinvest/domain/budget';
import type { Env } from '@intellinvest/config';
import type { Container } from '../../container.js';
import type { DatabaseClient } from '@intellinvest/domain';
import { RateLimiter } from '../../utils/rate-limiter.js';
import { InMemoryRevocationStore } from '../../utils/token-revocation.js';
import { InMemoryAiTaskQueue } from '../../utils/ai-task-queue.js';
import { createNoopTelemetry } from '../../utils/telemetry.js';
import { registerPlugins } from '../../plugins/index.js';
import { registerModules } from '../../modules/index.js';
import { MarketCache } from '../../utils/market-cache.js';
import { createMarketDataGateway } from '../../services/market-data-gateway.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB_DRIVER: 'sqlite',
    SQLITE_PATH: ':memory:',
    AI_PROVIDER: 'anthropic',
    ANTHROPIC_API_KEY: 'sk-test',
    JWT_SECRET,
    JWT_EXPIRY: '15m',
    REFRESH_TOKEN_EXPIRY: '7d',
    FF_COMMUNITY_ENABLED: false,
    FF_STREAMING_ENABLED: true,
    EVENT_BUS_IMPL: 'in-process',
    LOG_LEVEL: 'info',
    SERVICE_NAME: 'test',
    NODE_ENV: 'development',
    ...overrides,
  } as Env;
}

function createMemoryDb() {
  const client = createClient({ url: ':memory:' });
  return drizzle(client, { schema });
}

async function migrate(db: DatabaseClient) {
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      onboarding_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS user_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      description TEXT,
      target_amount TEXT,
      target_date TEXT,
      priority INTEGER NOT NULL DEFAULT 3,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS user_goals_user_id_idx ON user_goals(user_id)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS strategies (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      goal_id TEXT NOT NULL REFERENCES user_goals(id),
      name TEXT NOT NULL,
      current_version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS strategies_user_id_idx ON strategies(user_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS strategies_goal_id_idx ON strategies(goal_id)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS strategy_versions (
      id TEXT PRIMARY KEY,
      strategy_id TEXT NOT NULL REFERENCES strategies(id),
      version INTEGER NOT NULL,
      methodology TEXT NOT NULL,
      asset_allocation TEXT NOT NULL,
      risk_parameters TEXT NOT NULL,
      constraints TEXT,
      rationale TEXT,
      ai_run_id TEXT,
      change_reason TEXT,
      fitness_score INTEGER,
      fitness_evaluated_at TEXT,
      expected_return REAL,
      risk_score REAL,
      diversification_score REAL,
      max_drawdown_estimate REAL,
      sharpe_estimate REAL,
      backtest_config TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS strategy_versions_strategy_id_idx ON strategy_versions(strategy_id)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS tactics (
      id TEXT PRIMARY KEY,
      strategy_version_id TEXT NOT NULL REFERENCES strategy_versions(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_asset TEXT,
      frequency TEXT NOT NULL,
      parameters TEXT,
      priority INTEGER NOT NULL DEFAULT 3,
      status TEXT NOT NULL DEFAULT 'active',
      ai_run_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS tactics_strategy_version_id_idx ON tactics(strategy_version_id)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      tactic_id TEXT NOT NULL REFERENCES tactics(id),
      title TEXT NOT NULL,
      description TEXT,
      action_type TEXT NOT NULL,
      target_asset TEXT,
      target_quantity TEXT,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      candidate_task_type TEXT,
      generation_run_id TEXT,
      superseded_by_task_id TEXT,
      confidence_score REAL,
      ai_run_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS tasks_tactic_id_idx ON tasks(tactic_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS tasks_generation_run_id_idx ON tasks(generation_run_id)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS daily_tasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id),
      scheduled_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'should',
      status TEXT NOT NULL DEFAULT 'pending',
      completion_note TEXT,
      completed_at TEXT,
      refresh_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS daily_tasks_task_id_idx ON daily_tasks(task_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS daily_tasks_scheduled_date_idx ON daily_tasks(scheduled_date)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS portfolios (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      connector_account_id TEXT,
      name TEXT NOT NULL,
      portfolio_type TEXT NOT NULL,
      base_currency TEXT NOT NULL DEFAULT 'USD',
      initial_cash TEXT DEFAULT '100000',
      linked_strategy_id TEXT REFERENCES strategies(id),
      linked_goal_id TEXT REFERENCES user_goals(id),
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS portfolios_user_id_idx ON portfolios(user_id)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS positions (
      id TEXT PRIMARY KEY,
      portfolio_id TEXT NOT NULL REFERENCES portfolios(id),
      symbol TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      quantity TEXT NOT NULL,
      cost_basis TEXT NOT NULL,
      current_price TEXT,
      market_value TEXT,
      unrealized_pnl TEXT,
      last_synced_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS positions_portfolio_id_idx ON positions(portfolio_id)`);

  // ─── Execution tables ───────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS execution_intents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      portfolio_id TEXT NOT NULL REFERENCES portfolios(id),
      daily_task_id TEXT,
      intent_type TEXT NOT NULL,
      symbol TEXT NOT NULL,
      quantity TEXT NOT NULL,
      rationale TEXT,
      risk_level TEXT NOT NULL,
      risk_warnings TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'proposed',
      proposed_by TEXT NOT NULL,
      ai_run_id TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS order_requests (
      id TEXT PRIMARY KEY,
      execution_intent_id TEXT NOT NULL REFERENCES execution_intents(id),
      portfolio_id TEXT NOT NULL REFERENCES portfolios(id),
      order_type TEXT NOT NULL,
      side TEXT NOT NULL,
      symbol TEXT NOT NULL,
      quantity TEXT NOT NULL,
      limit_price TEXT,
      time_in_force TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      approved_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS order_requests_idempotency_key_idx ON order_requests(idempotency_key)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS order_results (
      id TEXT PRIMARY KEY,
      order_request_id TEXT NOT NULL REFERENCES order_requests(id),
      external_order_id TEXT,
      filled_quantity TEXT NOT NULL,
      filled_price TEXT NOT NULL,
      commission TEXT,
      status TEXT NOT NULL,
      raw_response TEXT,
      completed_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // ─── Market tables ──────────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS market_snapshots (
      id TEXT PRIMARY KEY,
      snapshot_date TEXT NOT NULL,
      snapshot_time TEXT NOT NULL,
      indices TEXT NOT NULL,
      trend_bias TEXT NOT NULL,
      volatility_regime TEXT NOT NULL,
      key_drivers TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS news_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT,
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      published_at TEXT NOT NULL,
      relevance_score TEXT NOT NULL,
      symbols TEXT NOT NULL DEFAULT '[]',
      sentiment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS sentiment_snapshots (
      id TEXT PRIMARY KEY,
      snapshot_date TEXT NOT NULL,
      sentiment_regime TEXT NOT NULL,
      fear_greed_index INTEGER NOT NULL,
      confidence TEXT NOT NULL,
      data_sources TEXT NOT NULL,
      ai_run_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // ─── Technical Indicators & Sector Performance (Round 2) ──
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS technical_indicators (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL UNIQUE,
      indicator_data TEXT NOT NULL DEFAULT '{}',
      source TEXT NOT NULL DEFAULT 'fmp',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS sector_performance (
      id TEXT PRIMARY KEY,
      sector TEXT NOT NULL,
      change_pct TEXT NOT NULL,
      snapshot_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS stock_quotes (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL UNIQUE,
      price TEXT NOT NULL,
      change TEXT NOT NULL DEFAULT '0',
      change_pct TEXT NOT NULL DEFAULT '0',
      volume INTEGER,
      market_cap TEXT,
      pe_ratio TEXT,
      day_high TEXT,
      day_low TEXT,
      open TEXT,
      previous_close TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS market_movers (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      price TEXT NOT NULL,
      change_pct TEXT NOT NULL,
      volume INTEGER,
      mover_type TEXT NOT NULL,
      snapshot_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // ─── Notification tables ───────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      icon TEXT NOT NULL DEFAULT 'info',
      href TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS notifications_user_id_idx ON notifications(user_id)`);

  // ─── Settings tables ─────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS user_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
      theme TEXT NOT NULL DEFAULT 'auto',
      language TEXT NOT NULL DEFAULT 'en',
      currency TEXT NOT NULL DEFAULT 'USD',
      timezone TEXT NOT NULL DEFAULT 'America/New_York',
      notifications_enabled TEXT NOT NULL DEFAULT '{"execution":true,"task":true,"market":true,"portfolio":true,"system":true}',
      trading_defaults TEXT NOT NULL DEFAULT '{"order_type":"market","time_in_force":"day","confirm_before_execute":true}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // ─── AI tables ──────────────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS ai_runs (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      use_case TEXT NOT NULL,
      prompt_id TEXT NOT NULL,
      prompt_version TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      model_id TEXT NOT NULL,
      input_hash TEXT NOT NULL,
      output_valid INTEGER NOT NULL,
      fallback_used INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL,
      token_input INTEGER NOT NULL,
      token_output INTEGER NOT NULL,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS ai_runs_created_at_idx ON ai_runs(created_at)`);

  // ─── AI Task Runs (T-005) ──────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS ai_task_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      use_case TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      input TEXT,
      output TEXT,
      error_message TEXT,
      ai_run_id TEXT,
      trace_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      completed_at TEXT
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS ai_task_runs_user_id_idx ON ai_task_runs(user_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS ai_task_runs_status_idx ON ai_task_runs(status)`);

  // ─── Audit tables ──────────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_type TEXT NOT NULL,
      module TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      before_snapshot TEXT,
      after_snapshot TEXT,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // ─── Connector tables ──────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS connector_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      connector_type TEXT NOT NULL,
      provider_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'disconnected',
      credentials_ref TEXT NOT NULL,
      metadata TEXT,
      last_synced_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS connector_actions (
      id TEXT PRIMARY KEY,
      connector_account_id TEXT NOT NULL REFERENCES connector_accounts(id),
      action_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      result TEXT,
      error_message TEXT,
      idempotency_key TEXT NOT NULL,
      trace_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS connector_actions_idempotency_key_idx ON connector_actions(idempotency_key)`);

  // ─── Report tables ─────────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      report_type TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      current_version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'generating',
      content TEXT,
      strategy_id TEXT REFERENCES strategies(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // ─── Community tables ─────────────────────────────────
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS published_strategies (
      id TEXT PRIMARY KEY,
      strategy_id TEXT NOT NULL REFERENCES strategies(id),
      author_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      description TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      risk_level TEXT NOT NULL,
      expected_return TEXT,
      status TEXT NOT NULL DEFAULT 'published',
      clone_count INTEGER NOT NULL DEFAULT 0,
      avg_rating TEXT NOT NULL DEFAULT '0',
      review_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS strategy_reviews (
      id TEXT PRIMARY KEY,
      published_strategy_id TEXT NOT NULL REFERENCES published_strategies(id),
      author_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL,
      comment TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS strategy_clones (
      id TEXT PRIMARY KEY,
      published_strategy_id TEXT NOT NULL REFERENCES published_strategies(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      cloned_strategy_id TEXT NOT NULL REFERENCES strategies(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // --- User Memory tables ---
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS user_memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      category TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS user_memories_user_category_key_idx ON user_memories(user_id, category, key)`);

  // --- Conversation tables ---
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL DEFAULT 'New Conversation',
      context TEXT,
      session_state TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS conversations_user_id_idx ON conversations(user_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS conversations_user_status_idx ON conversations(user_id, status)`);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS conversation_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id),
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      card_data TEXT,
      emotion TEXT,
      setup_state TEXT,
      session_state TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await db.run(sql`CREATE INDEX IF NOT EXISTS conv_messages_conversation_id_idx ON conversation_messages(conversation_id)`);

  // ── Data Architecture v0.2 tables ──

  await db.run(sql`CREATE TABLE IF NOT EXISTS ohlcv_bars (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    bar_date TEXT NOT NULL,
    timeframe TEXT NOT NULL DEFAULT 'daily',
    open TEXT NOT NULL,
    high TEXT NOT NULL,
    low TEXT NOT NULL,
    close TEXT NOT NULL,
    volume INTEGER,
    adj_close TEXT,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS ohlcv_symbol_date_tf_idx ON ohlcv_bars(symbol, bar_date, timeframe)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS financial_statements (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    statement_type TEXT NOT NULL,
    period TEXT NOT NULL,
    fiscal_date TEXT NOT NULL,
    filed_date TEXT,
    data TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS fin_stmt_unique_idx ON financial_statements(symbol, statement_type, period, fiscal_date)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS company_profiles (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sector TEXT,
    industry TEXT,
    market_cap TEXT,
    description TEXT,
    ceo TEXT,
    website TEXT,
    employees INTEGER,
    ipo_date TEXT,
    exchange TEXT,
    country TEXT,
    logo_url TEXT,
    source TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS analyst_ratings (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    analyst_name TEXT,
    firm TEXT NOT NULL,
    rating TEXT NOT NULL,
    target_price TEXT,
    published_at TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS earnings_calendar (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    earnings_date TEXT NOT NULL,
    fiscal_quarter TEXT,
    eps_estimate TEXT,
    eps_actual TEXT,
    revenue_estimate TEXT,
    revenue_actual TEXT,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS economic_indicators (
    id TEXT PRIMARY KEY,
    indicator_name TEXT NOT NULL,
    value TEXT NOT NULL,
    period TEXT NOT NULL,
    released_at TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS domain_events (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    trace_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_type TEXT NOT NULL,
    source_module TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    schema_version TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
    processed_at TEXT
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS de_event_type_occurred_idx ON domain_events(event_type, occurred_at)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS de_trace_id_idx ON domain_events(trace_id)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS portfolio_snapshots (
    id TEXT PRIMARY KEY,
    portfolio_id TEXT NOT NULL,
    snapshot_date TEXT NOT NULL,
    total_value TEXT NOT NULL,
    cash_balance TEXT NOT NULL,
    invested_value TEXT NOT NULL,
    day_pnl TEXT,
    day_pnl_pct TEXT,
    total_pnl TEXT,
    total_pnl_pct TEXT,
    positions_data TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS ps_portfolio_date_idx ON portfolio_snapshots(portfolio_id, snapshot_date)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS embeddings (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL DEFAULT 0,
    content_hash TEXT NOT NULL,
    embedding_model TEXT NOT NULL,
    dimensions INTEGER NOT NULL,
    vector TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS prompt_versions (
    id TEXT PRIMARY KEY,
    prompt_id TEXT NOT NULL,
    version TEXT NOT NULL,
    use_case TEXT NOT NULL,
    system_prompt TEXT NOT NULL,
    user_template TEXT NOT NULL,
    model TEXT NOT NULL,
    max_tokens INTEGER NOT NULL,
    temperature TEXT NOT NULL,
    output_schema_ref TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS pv_prompt_version_idx ON prompt_versions(prompt_id, version)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS feature_flags (
    id TEXT PRIMARY KEY,
    flag_key TEXT NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 0,
    description TEXT,
    scope TEXT NOT NULL DEFAULT 'global',
    metadata TEXT,
    updated_by TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  // ── Task Generation Pipeline (Contract v0.1) ──────────
  await db.run(sql`CREATE TABLE IF NOT EXISTS task_generation_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tactic_id TEXT NOT NULL,
    trigger TEXT NOT NULL,
    model TEXT,
    prompt_version TEXT,
    system_prompt_hash TEXT,
    input_hash TEXT,
    output_hash TEXT,
    latency_ms INTEGER,
    token_input INTEGER,
    token_output INTEGER,
    validation_result TEXT,
    candidates_produced INTEGER DEFAULT 0,
    candidates_valid INTEGER DEFAULT 0,
    decomposition_depth INTEGER DEFAULT 0,
    stopped_reason TEXT,
    skipped_areas TEXT,
    source TEXT NOT NULL DEFAULT 'rule',
    parent_run_id TEXT,
    ai_run_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS tgr_user_id_idx ON task_generation_runs(user_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS tgr_tactic_id_idx ON task_generation_runs(tactic_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS tgr_created_at_idx ON task_generation_runs(created_at)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS candidate_tasks (
    id TEXT PRIMARY KEY,
    candidate_id TEXT NOT NULL,
    generation_run_id TEXT NOT NULL,
    task_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    reasoning TEXT NOT NULL,
    target_assets TEXT NOT NULL,
    priority_hint TEXT NOT NULL,
    needs_further_decomposition INTEGER NOT NULL DEFAULT 0,
    expansion_hints TEXT,
    complexity_score INTEGER,
    route_decision TEXT,
    confidence REAL,
    supersedes_task_id TEXT,
    validation_status TEXT,
    validation_errors TEXT,
    materialized_task_id TEXT REFERENCES tasks(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS ct_generation_run_id_idx ON candidate_tasks(generation_run_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS ct_materialized_task_id_idx ON candidate_tasks(materialized_task_id)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS task_evidence_refs (
    id TEXT PRIMARY KEY,
    candidate_task_id TEXT NOT NULL,
    ref_type TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS ter_candidate_task_id_idx ON task_evidence_refs(candidate_task_id)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS constraint_violations (
    id TEXT PRIMARY KEY,
    generation_run_id TEXT NOT NULL,
    constraint_type TEXT NOT NULL,
    constraint_key TEXT NOT NULL,
    current_value TEXT,
    threshold_value TEXT,
    severity TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS cv_generation_run_id_idx ON constraint_violations(generation_run_id)`);

  // ── Eval tables ──
  await db.run(sql`CREATE TABLE IF NOT EXISTS eval_runs (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL,
    status TEXT NOT NULL,
    dataset_version TEXT,
    total_cases INTEGER,
    passed_cases INTEGER,
    failed_cases INTEGER,
    total_eval_tokens INTEGER,
    total_ai_tokens INTEGER,
    duration_ms INTEGER,
    git_commit TEXT,
    git_branch TEXT,
    summary TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS eval_runs_created_at_idx ON eval_runs(created_at)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS eval_runs_mode_idx ON eval_runs(mode)`);

  await db.run(sql`CREATE TABLE IF NOT EXISTS eval_results (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    use_case TEXT NOT NULL,
    test_case_id TEXT NOT NULL,
    dimension TEXT NOT NULL,
    metric_name TEXT NOT NULL,
    score REAL NOT NULL,
    passed INTEGER NOT NULL,
    reason TEXT,
    prompt_id TEXT,
    prompt_version TEXT,
    ai_run_id TEXT,
    eval_tokens_used INTEGER,
    eval_latency_ms INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS eval_results_run_id_idx ON eval_results(run_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS eval_results_dimension_idx ON eval_results(dimension)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS eval_results_test_case_idx ON eval_results(test_case_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS eval_results_use_case_idx ON eval_results(use_case)`);

  // ── Semantic Context Snapshots (Layer C — Phase 4) ──
  await db.run(sql`CREATE TABLE IF NOT EXISTS semantic_context_snapshots (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    conversation_id TEXT,
    tickers TEXT NOT NULL DEFAULT '[]',
    sectors TEXT NOT NULL DEFAULT '[]',
    style_hints TEXT NOT NULL DEFAULT '[]',
    risk_preference TEXT,
    time_horizon TEXT,
    dialog_act TEXT NOT NULL DEFAULT 'inquiry',
    is_complex INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS scs_user_id_idx ON semantic_context_snapshots(user_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS scs_user_created_idx ON semantic_context_snapshots(user_id, created_at)`);

  // ── Semantic Feedback Signals (Phase 5 — Feedback Loop) ──
  await db.run(sql`CREATE TABLE IF NOT EXISTS semantic_feedback_signals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    signal_type TEXT NOT NULL,
    outcome TEXT NOT NULL,
    tickers TEXT NOT NULL DEFAULT '[]',
    sectors TEXT NOT NULL DEFAULT '[]',
    source_entity_id TEXT,
    trace_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS sfs_user_id_idx ON semantic_feedback_signals(user_id)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS sfs_user_ticker_idx ON semantic_feedback_signals(user_id, signal_type)`);
}

/** Stub AIOrchestrator that returns deterministic mock output for each use_case. */
export function createMockOrchestrator() {
  const mockOutputs: Record<string, unknown> = {
    'strategy.generate': { methodology: 'diversified', asset_allocation: { stocks: 60, bonds: 30, cash: 10 }, risk_parameters: { max_drawdown: 15 }, rationale: 'Mock strategy' },
    'tactic.generate': { tactics: [{ title: 'Buy ETF', description: 'Buy diversified ETF', action_type: 'buy', target_asset: 'VTI', frequency: 'monthly', priority: 2 }] },
    'task.generate': { tasks: [{ title: 'Buy VTI', description: 'Purchase VTI shares', action_type: 'buy', target_asset: 'VTI', target_quantity: '10', due_date: new Date().toISOString().slice(0, 10) }] },
    'chat.respond': { response_text: 'Mock AI response', intent: null, suggested_actions: [] },
    'strategy.setup': { ready: true, parameters: { goal_title: 'Mock Goal', target_amount: '100000', target_date: null, risk_tolerance: 'moderate', investment_horizon: 'medium', monthly_budget: null, experience_level: 'intermediate', preferred_assets: null, existing_goal_name: null }, missing: [], clarification_question: null, confidence: 0.7 },
    'chat.emotion': { emotion_tag: 'neutral', confidence: 0.8 },
    'risk.evaluate': { risk_level: 'low', warnings: [], suggestions: [] },
    'report.setup': { intent_subtype: 'generate', report_type: 'weekly', period: 'this_week', period_start: null, period_end: null, strategy_filter: null, compare_with: null, confidence: 0.9 },
    'report.generate': { summary: 'Mock report summary for the period.', performance_analysis: { portfolio_return: '+2.7%', benchmark_comparison: '+1.8%', top_performers: ['VOO (+3.2%)'], underperformers: ['GLD (-0.5%)'] }, task_analysis: { execution_summary: '8/12 completed', completion_assessment: '67% rate', deviation_analysis: 'Minor' }, market_context: { market_summary: 'Bullish week', sentiment_assessment: 'Optimistic', key_events: ['CPI data released'] }, recommendations: { strategy_adjustments: ['Consider defensive allocation'], task_improvements: ['Improve completion rate'], risk_alerts: ['Watch FOMC'] }, metrics: { overall_score: 82, discipline_score: 85, performance_score: 79 } },
    'market.interpret': { interpretation: 'Markets are stable', sentiment: 'neutral' },
    'memory.extract': { memories: [] },
    'goal.setup': { ready: true, parameters: { title: 'Mock Goal', target_amount: null, target_date: null, description: null, priority: null }, missing: [], intent_subtype: 'create', clarification_question: null, confidence: 0.7, existing_goal_match: null, update_fields: null },
    'task.setup': { intent_subtype: 'today', strategy_name: null, task_identifier: null, action: 'complete', note: null, time_range: 'today', date: null, confidence: 0.9 },
  };
  return {
    async execute(params: { use_case: string; input: unknown; user_id: string; trace_id: string }) {
      return { output: mockOutputs[params.use_case] ?? {}, ai_run_id: 'mock-run-id', usage: { input_tokens: 100, output_tokens: 50, total_tokens: 150 }, latency_ms: 10, provider_id: 'mock', model_id: 'mock', fallback_used: false, degraded: false };
    },
    /**
     * Mock streaming — yields chat.respond JSON in chunks so chat-stream tests
     * can consume SSE events end-to-end without a real LLM provider.
     */
    async *stream(params: { use_case: string }) {
      const output = mockOutputs[params.use_case] ?? { response_text: 'Mock streamed response.', intent: null, suggested_actions: [] };
      const json = JSON.stringify(output);
      // Emit the JSON in 3 chunks to exercise the streaming path
      const third = Math.ceil(json.length / 3);
      yield { type: 'text', delta: json.slice(0, third) };
      yield { type: 'text', delta: json.slice(third, third * 2) };
      yield { type: 'text', delta: json.slice(third * 2) };
      yield { type: 'done', usage: { input_tokens: 100, output_tokens: 50, total_tokens: 150 }, ai_run_id: 'mock-run-id', provider_id: 'mock', model_id: 'mock' };
    },
  };
}

export async function createFullTestApp(opts?: { withAI?: boolean }) {
  const db = createMemoryDb();
  await migrate(db);

  const env = makeEnv();
  const eventRepo = new EventRepository(db);
  const inProcessBus = new InProcessEventBus();
  const eventBus = new PersistingEventBus(eventRepo, inProcessBus);

  const marketRepo = new MarketRepository(db);
  const ohlcvRepo = new OhlcvRepository(db);
  const marketAdapters = createMarketAdapterManager({ provider: 'mock' });
  const marketCache = new MarketCache(100);
  const testLogger = { info: () => {}, warn: () => {}, error: () => {} };
  const marketDataGateway = createMarketDataGateway({
    adapters: marketAdapters,
    marketRepo,
    ohlcvRepo,
    cache: marketCache,
    log: testLogger,
  });

  const container: Container = {
    env,
    db,
    eventBus,
    userRepo: new UserRepository(db),
    goalRepo: new GoalRepository(db),
    strategyRepo: new StrategyRepository(db),
    dailyTaskRepo: new DailyTaskRepository(db),
    portfolioRepo: new PortfolioRepository(db),
    tacticRepo: new TacticRepository(db),
    executionRepo: new ExecutionRepository(db),
    marketRepo,
    notificationRepo: new NotificationRepository(db),
    reportRepo: new ReportRepository(db),
    connectorRepo: new ConnectorRepository(db),
    settingsRepo: new SettingsRepository(db),
    communityRepo: new CommunityRepository(db),
    memoryRepo: new MemoryRepository(db),
    conversationRepo: new ConversationRepository(db),
    ohlcvRepo,
    financialsRepo: new FinancialsRepository(db),
    companyProfileRepo: new CompanyProfileRepository(db),
    analystRatingRepo: new AnalystRatingRepository(db),
    earningsCalendarRepo: new EarningsCalendarRepository(db),
    economicIndicatorRepo: new EconomicIndicatorRepository(db),
    eventRepo,
    portfolioSnapshotRepo: new PortfolioSnapshotRepository(db),
    promptRepo: new PromptRepository(db),
    featureFlagRepo: new FeatureFlagRepository(db),
    auditRepo: new AuditRepository(db),
    aiTaskRunRepo: new AiTaskRunRepository(db),
    evalRepo: new EvalRepository(db),
    semanticContextRepo: new SemanticContextRepository(db),
    aiTaskQueue: new InMemoryAiTaskQueue(new AiTaskRunRepository(db), undefined),
    broker: new MockBrokerAdapter(),
    marketAdapters,
    marketCache,
    marketDataGateway,
    aiRateLimiter: new RateLimiter(20, 60_000),
    sessionStore: new InMemorySessionStore(),
    tokenBudget: new InMemoryTokenBudget(100_000, 2_000_000),
    revocationStore: new InMemoryRevocationStore(),
    streamBus: { publish: async () => {}, subscribe: async () => {}, createStream: async function* () {}, disconnect: async () => {}, isHealthy: async () => true } as unknown as Container['streamBus'],
    telemetry: createNoopTelemetry(),
    anomalyEngine: undefined,
    ...(opts?.withAI ? { orchestrator: createMockOrchestrator() as unknown as Container['orchestrator'] } : {}),
  };

  const app = Fastify({ logger: false });
  app.decorate('container', container);

  await registerPlugins(app, container);
  await registerModules(app, container);
  await app.ready();

  return { app, container };
}

/** Helper: register a user and get a JWT token */
export async function registerAndLogin(
  app: ReturnType<typeof Fastify>,
  email = 'test@example.com',
  password = 'password12345',
  displayName = 'Test User',
) {
  const res = await app.inject({
    method: 'POST',
    url: '/v3/identity/register',
    payload: { email, password, display_name: displayName },
  });
  const body = res.json();
  return {
    user: body.data?.user,
    token: body.data?.token as string,
    statusCode: res.statusCode,
  };
}
