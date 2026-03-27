/**
 * Test data factories — generate realistic domain objects for testing.
 * Each factory returns a typed object matching the contract interface.
 * All fields use snake_case to match @intellinvest/contracts types.
 */
import type {
  User,
  UserGoal,
  Strategy,
  StrategyVersion,
  Tactic,
  Task,
  DailyTask,
  Portfolio,
  Position,
} from '@intellinvest/contracts';

let counter = 0;

function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter.toString().padStart(6, '0')}`;
}

function now(): string {
  return new Date().toISOString();
}

/** Reset the global counter — useful in beforeEach() hooks. */
export function resetFactoryCounter(): void {
  counter = 0;
}

// ─── User ───────────────────────────────────────────────

export function createMockUser(overrides?: Partial<User>): User {
  const id = nextId('user');
  return {
    id,
    email: `${id}@test.intellinvest.dev`,
    password_hash: '$argon2id$v=19$m=65536,t=3,p=4$test-salt$test-hash',
    display_name: `Test User ${id}`,
    status: 'active',
    onboarding_status: 'completed',
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

// ─── Goal ───────────────────────────────────────────────

export function createMockGoal(overrides?: Partial<UserGoal>): UserGoal {
  const id = nextId('goal');
  return {
    id,
    user_id: nextId('user'),
    title: `Investment Goal ${id}`,
    description: 'Build long-term wealth through diversified investing',
    target_amount: '100000',
    target_date: '2028-12-31',
    priority: 3,
    status: 'active',
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

// ─── Strategy ───────────────────────────────────────────

export function createMockStrategy(overrides?: Partial<Strategy>): Strategy {
  const id = nextId('strat');
  return {
    id,
    user_id: nextId('user'),
    goal_id: nextId('goal'),
    name: `Strategy ${id}`,
    current_version: 1,
    status: 'draft',
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

// ─── Strategy Version ───────────────────────────────────

export function createMockStrategyVersion(overrides?: Partial<StrategyVersion>): StrategyVersion {
  const id = nextId('sv');
  return {
    id,
    strategy_id: nextId('strat'),
    version: 1,
    methodology: 'diversified',
    asset_allocation: { stocks: 60, bonds: 30, cash: 10 },
    risk_parameters: { max_drawdown: 15, volatility_target: 12 },
    constraints: null,
    rationale: 'AI-generated balanced portfolio strategy',
    ai_run_id: null,
    change_reason: null,
    created_at: now(),
    ...overrides,
  };
}

// ─── Tactic ─────────────────────────────────────────────

export function createMockTactic(overrides?: Partial<Tactic>): Tactic {
  const id = nextId('tactic');
  return {
    id,
    strategy_version_id: nextId('sv'),
    title: `Tactic ${id}`,
    description: 'Accumulate broad market ETFs on a regular schedule',
    action_type: 'buy',
    target_asset: 'VTI',
    frequency: 'monthly',
    parameters: { amount: 1000 },
    priority: 1,
    status: 'active',
    ai_run_id: null,
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

// ─── Task ───────────────────────────────────────────────

export function createMockTask(overrides?: Partial<Task>): Task {
  const id = nextId('task');
  return {
    id,
    tactic_id: nextId('tactic'),
    title: `Task ${id}`,
    description: 'Purchase VTI shares per monthly DCA plan',
    action_type: 'buy',
    target_asset: 'VTI',
    target_quantity: '10',
    due_date: '2026-04-01',
    status: 'pending',
    ai_run_id: null,
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

// ─── Daily Task ─────────────────────────────────────────

export function createMockDailyTask(overrides?: Partial<DailyTask>): DailyTask {
  const id = nextId('dtask');
  return {
    id,
    task_id: nextId('task'),
    scheduled_date: new Date().toISOString().slice(0, 10),
    category: 'should',
    status: 'pending',
    completion_note: null,
    completed_at: null,
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

// ─── Portfolio ──────────────────────────────────────────

export function createMockPortfolio(overrides?: Partial<Portfolio>): Portfolio {
  const id = nextId('port');
  return {
    id,
    user_id: nextId('user'),
    connector_account_id: null,
    name: `Portfolio ${id}`,
    portfolio_type: 'paper',
    base_currency: 'USD',
    status: 'active',
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

// ─── Position ───────────────────────────────────────────

export function createMockPosition(overrides?: Partial<Position>): Position {
  const id = nextId('pos');
  return {
    id,
    portfolio_id: nextId('port'),
    symbol: 'VTI',
    asset_type: 'etf',
    quantity: '100',
    cost_basis: '22000',
    current_price: '230.00',
    market_value: '23000',
    unrealized_pnl: '1000',
    last_synced_at: null,
    updated_at: now(),
    ...overrides,
  };
}

// ─── Legacy aliases (backward compat) ───────────────────
// These map old buildX functions to the new createMockX API.

/** @deprecated Use createMockUser instead */
export const buildUser = (overrides?: Record<string, unknown>) =>
  createMockUser(overrides as Partial<User>);

/** @deprecated Use createMockGoal instead */
export const buildGoal = (userId: string, overrides?: Record<string, unknown>) =>
  createMockGoal({ user_id: userId, ...overrides } as Partial<UserGoal>);

/** @deprecated Use createMockStrategy instead */
export const buildStrategy = (userId: string, goalId: string, overrides?: Record<string, unknown>) =>
  createMockStrategy({ user_id: userId, goal_id: goalId, ...overrides } as Partial<Strategy>);

/** @deprecated Use createMockStrategyVersion instead */
export const buildStrategyVersion = (strategyId: string, overrides?: Record<string, unknown>) =>
  createMockStrategyVersion({ strategy_id: strategyId, ...overrides } as Partial<StrategyVersion>);

/** @deprecated Use createMockPortfolio instead */
export const buildPortfolio = (userId: string, overrides?: Record<string, unknown>) =>
  createMockPortfolio({ user_id: userId, ...overrides } as Partial<Portfolio>);

/** @deprecated Use createMockPosition instead */
export const buildPosition = (portfolioId: string, overrides?: Record<string, unknown>) =>
  createMockPosition({ portfolio_id: portfolioId, ...overrides } as Partial<Position>);

/** @deprecated Use buildExecutionIntent is not yet migrated */
export function buildExecutionIntent(userId: string, portfolioId: string, overrides: Record<string, unknown> = {}) {
  const id = nextId('ei');
  return {
    id,
    user_id: userId,
    portfolio_id: portfolioId,
    daily_task_id: null,
    intent_type: 'buy',
    symbol: 'VTI',
    quantity: '10',
    rationale: 'Monthly DCA purchase',
    risk_level: 'low',
    risk_warnings: '[]',
    status: 'proposed',
    proposed_by: 'ai',
    ai_run_id: null,
    expires_at: null,
    created_at: now(),
    updated_at: now(),
    ...overrides,
  };
}

/** @deprecated Use buildMarketSnapshot is not yet migrated */
export function buildMarketSnapshot(overrides: Record<string, unknown> = {}) {
  const id = nextId('ms');
  return {
    id,
    snapshot_date: new Date().toISOString().slice(0, 10),
    snapshot_time: now(),
    indices: JSON.stringify({ SPX: 5200, NDX: 18500, DJI: 39000 }),
    trend_bias: 'bullish',
    volatility_regime: 'low',
    key_drivers: '["earnings season","fed policy"]',
    source: 'mock',
    created_at: now(),
    ...overrides,
  };
}

/** @deprecated Use buildNewsItem is not yet migrated */
export function buildNewsItem(overrides: Record<string, unknown> = {}) {
  const id = nextId('ni');
  return {
    id,
    title: `Market Update ${id}`,
    summary: 'Markets continue to rally on strong earnings',
    source_name: 'MockNews',
    source_url: 'https://example.com/news',
    published_at: now(),
    relevance_score: '0.85',
    symbols: '["SPY","QQQ"]',
    sentiment: 'positive',
    created_at: now(),
    ...overrides,
  };
}
