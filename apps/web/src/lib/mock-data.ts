/**
 * @deprecated Data Architecture v0.2 — This file is deprecated.
 * All demo data is now seeded into the database via `pnpm seed:demo`.
 * Both Production and Demo tracks should fetch data from the API.
 * This file will be removed once all Astro pages are migrated off direct mock imports.
 */
// Static demo data — used when no API backend is available

// ── New User Mode Toggle ──
// @deprecated — Use `import { IS_NEW_USER } from '../lib/auth-state'` instead.
// Kept here ONLY for backward-compatible conditional exports at bottom of file.
// Default: true (new user). Will be replaced by runtime auth check.
const IS_NEW_USER = true;

export const mockUsers = [
  {
    id: 'usr-demo-001',
    email: 'demo@intellinvest.dev',
    password_hash: '$scrypt$...',
    display_name: 'Demo User',
    status: 'active' as const,
    onboarding_status: 'completed' as const,
    created_at: '2026-01-15T08:00:00Z',
    updated_at: '2026-03-14T10:00:00Z',
  },
  {
    id: 'usr-demo-002',
    email: 'alice@demo.intellinvest.dev',
    password_hash: '$scrypt$...',
    display_name: 'Alice Chen',
    status: 'active' as const,
    onboarding_status: 'pending' as const,
    created_at: '2026-02-01T09:00:00Z',
    updated_at: '2026-03-20T11:00:00Z',
  },
  {
    id: 'usr-demo-003',
    email: 'bob@demo.intellinvest.dev',
    password_hash: '$scrypt$...',
    display_name: 'Bob Martinez',
    status: 'active' as const,
    onboarding_status: 'pending' as const,
    created_at: '2026-02-05T10:00:00Z',
    updated_at: '2026-03-18T14:00:00Z',
  },
  {
    id: 'usr-demo-004',
    email: 'charlie@demo.intellinvest.dev',
    password_hash: '$scrypt$...',
    display_name: 'Charlie Wang',
    status: 'active' as const,
    onboarding_status: 'pending' as const,
    created_at: '2026-02-10T08:30:00Z',
    updated_at: '2026-03-22T09:00:00Z',
  },
  {
    id: 'usr-demo-005',
    email: 'diana@demo.intellinvest.dev',
    password_hash: '$scrypt$...',
    display_name: 'Diana Kim',
    status: 'active' as const,
    onboarding_status: 'pending' as const,
    created_at: '2026-02-15T11:00:00Z',
    updated_at: '2026-03-25T16:00:00Z',
  },
  {
    id: 'usr-demo-006',
    email: 'evan@demo.intellinvest.dev',
    password_hash: '$scrypt$...',
    display_name: 'Evan Taylor',
    status: 'active' as const,
    onboarding_status: 'pending' as const,
    created_at: '2026-02-20T13:00:00Z',
    updated_at: '2026-03-28T10:00:00Z',
  },
];

/** Primary demo user — backward compat alias */
export const mockUser = mockUsers[0];

export const mockGoals = [
  {
    id: 'goal-001',
    user_id: mockUser.id,
    title: 'Retirement Fund',
    description: 'Build a diversified retirement portfolio for long-term growth',
    target_amount: '500000',
    target_date: '2045-01-01',
    priority: 1,
    status: 'active' as const,
    created_at: '2026-01-20T09:00:00Z',
    updated_at: '2026-03-10T12:00:00Z',
  },
  {
    id: 'goal-002',
    user_id: mockUser.id,
    title: 'Emergency Fund',
    description: '6 months of living expenses in liquid assets',
    target_amount: '30000',
    target_date: '2026-12-31',
    priority: 2,
    status: 'active' as const,
    created_at: '2026-02-01T10:00:00Z',
    updated_at: '2026-03-12T08:00:00Z',
  },
];

export const mockStrategies = [
  {
    id: 'strat-001',
    user_id: mockUser.id,
    goal_id: 'goal-001',
    name: 'Growth & Dividend Blend',
    current_version: 2,
    status: 'active' as const,
    created_at: '2026-02-01T09:00:00Z',
    updated_at: '2026-03-10T15:00:00Z',
  },
  {
    id: 'strat-002',
    user_id: mockUser.id,
    goal_id: 'goal-001',
    name: 'Tech Innovation Focus',
    current_version: 1,
    status: 'draft' as const,
    created_at: '2026-03-05T14:00:00Z',
    updated_at: '2026-03-05T14:00:00Z',
  },
  {
    id: 'strat-003',
    user_id: mockUser.id,
    goal_id: 'goal-002',
    name: 'Conservative Income',
    current_version: 1,
    status: 'active' as const,
    created_at: '2026-02-10T11:00:00Z',
    updated_at: '2026-03-08T09:00:00Z',
  },
  {
    id: 'strat-004',
    user_id: mockUser.id,
    goal_id: 'goal-001',
    name: 'Global Macro Allocation',
    current_version: 1,
    status: 'paused' as const,
    created_at: '2026-01-25T16:00:00Z',
    updated_at: '2026-03-01T10:00:00Z',
  },
];

export const mockStrategyVersions = [
  {
    id: 'sv-001',
    strategy_id: 'strat-001',
    version: 2,
    methodology: 'Diversified growth with dividend reinvestment',
    asset_allocation: { stocks: 60, bonds: 25, crypto: 5, cash: 10 },
    risk_parameters: { maxDrawdown: 20, rebalanceThreshold: 5, volatilityTarget: 14 },
    constraints: null,
    rationale: 'Balanced approach combining growth and income for long-term compounding',
    ai_run_id: 'ai-run-010',
    change_reason: 'Reduced crypto allocation from 10% to 5% based on volatility analysis',
    fitness_score: 82,
    fitness_evaluated_at: '2026-04-05T08:00:00Z',
    expected_return: 9.2,
    risk_score: 5.8,
    diversification_score: 8.1,
    max_drawdown_estimate: 18.5,
    sharpe_estimate: 0.72,
    backtest_config: { period: '10y', benchmark: 'SPY', startDate: '2016-01-01' },
    created_at: '2026-03-10T15:00:00Z',
  },
  {
    id: 'sv-001-v1',
    strategy_id: 'strat-001',
    version: 1,
    methodology: 'Growth-heavy allocation with crypto exposure',
    asset_allocation: { stocks: 55, bonds: 20, crypto: 10, cash: 15 },
    risk_parameters: { maxDrawdown: 25, rebalanceThreshold: 5 },
    constraints: null,
    rationale: 'Initial allocation with higher crypto for growth upside',
    ai_run_id: 'ai-run-005',
    change_reason: null,
    fitness_score: 71,
    fitness_evaluated_at: '2026-02-01T09:00:00Z',
    expected_return: 10.5,
    risk_score: 7.2,
    diversification_score: 6.5,
    max_drawdown_estimate: 24.0,
    sharpe_estimate: 0.58,
    backtest_config: null,
    created_at: '2026-02-01T09:00:00Z',
  },
  {
    id: 'sv-002',
    strategy_id: 'strat-002',
    version: 1,
    methodology: 'Concentrated tech innovation plays with momentum signals',
    asset_allocation: { techStocks: 70, growthETFs: 20, cash: 10 },
    risk_parameters: { maxDrawdown: 30, stopLoss: 15, positionSizeMax: 25 },
    constraints: null,
    rationale: 'High conviction bets on AI infrastructure and cloud computing',
    ai_run_id: 'ai-run-012',
    change_reason: null,
    fitness_score: 68,
    fitness_evaluated_at: '2026-04-05T08:00:00Z',
    expected_return: 15.4,
    risk_score: 8.2,
    diversification_score: 3.5,
    max_drawdown_estimate: 32.0,
    sharpe_estimate: 0.58,
    backtest_config: null,
    created_at: '2026-03-05T14:00:00Z',
  },
  {
    id: 'sv-003',
    strategy_id: 'strat-003',
    version: 1,
    methodology: 'Conservative income generation via high-quality bonds and dividend stocks',
    asset_allocation: { bonds: 50, dividendStocks: 35, cash: 15 },
    risk_parameters: { maxDrawdown: 10, minYield: 3, durationTarget: 5 },
    constraints: null,
    rationale: 'Stable income with capital preservation for emergency liquidity',
    ai_run_id: 'ai-run-008',
    change_reason: null,
    fitness_score: 76,
    fitness_evaluated_at: '2026-04-05T08:00:00Z',
    expected_return: 5.1,
    risk_score: 3.2,
    diversification_score: 7.0,
    max_drawdown_estimate: 8.5,
    sharpe_estimate: 0.85,
    backtest_config: null,
    created_at: '2026-02-10T11:00:00Z',
  },
  {
    id: 'sv-004',
    strategy_id: 'strat-004',
    version: 1,
    methodology: 'Risk parity across equities, bonds, commodities, and currencies',
    asset_allocation: { equities: 30, bonds: 30, commodities: 20, crypto: 10, cash: 10 },
    risk_parameters: { maxDrawdown: 20, riskBudget: { equities: 25, bonds: 25, commodities: 25, crypto: 25 } },
    constraints: null,
    rationale: 'Equal risk contribution across asset classes for all-weather performance',
    ai_run_id: 'ai-run-006',
    change_reason: null,
    fitness_score: 73,
    fitness_evaluated_at: '2026-03-01T10:00:00Z',
    expected_return: 8.8,
    risk_score: 5.0,
    diversification_score: 9.2,
    max_drawdown_estimate: 16.0,
    sharpe_estimate: 0.75,
    backtest_config: { period: '10y', benchmark: 'RPAR', startDate: '2016-01-01' },
    created_at: '2026-01-25T16:00:00Z',
  },
];

export const mockTasks = [
  {
    id: 'task-001',
    tactic_id: 'tactic-001',
    user_id: mockUser.id,
    title: 'Review AAPL Q1 earnings report',
    description: 'Apple reports Q1 earnings today. Review results and assess impact on portfolio allocation.',
    action_type: 'research' as const,
    target_asset: 'AAPL',
    target_quantity: null,
    due_date: '2026-04-05',
    status: 'pending' as const,
    candidate_task_type: 'research_task' as const,
    confidence_score: 0.92,
    generation_run_id: 'gen-run-001',
    superseded_by_task_id: null,
    ai_run_id: null,
    created_at: '2026-04-05T06:00:00Z',
    updated_at: '2026-04-05T06:00:00Z',
  },
  {
    id: 'task-002',
    tactic_id: 'tactic-002',
    user_id: mockUser.id,
    title: 'Rebalance bond allocation to 25%',
    description: 'Current bond allocation is 22%. Buy BND to reach target 25%.',
    action_type: 'rebalance' as const,
    target_asset: 'BND',
    target_quantity: '45',
    due_date: '2026-04-05',
    status: 'pending' as const,
    candidate_task_type: 'rebalance_review' as const,
    confidence_score: 0.88,
    generation_run_id: 'gen-run-001',
    superseded_by_task_id: null,
    ai_run_id: 'ai-run-012',
    created_at: '2026-04-05T06:00:00Z',
    updated_at: '2026-04-05T06:00:00Z',
  },
  {
    id: 'task-003',
    tactic_id: 'tactic-003',
    user_id: mockUser.id,
    title: 'Set stop-loss for NVDA position',
    description: 'Place a trailing stop-loss at 8% below current price for risk management.',
    action_type: 'monitor' as const,
    target_asset: 'NVDA',
    target_quantity: null,
    due_date: '2026-04-05',
    status: 'pending' as const,
    candidate_task_type: 'risk_alert' as const,
    confidence_score: 0.85,
    generation_run_id: 'gen-run-001',
    superseded_by_task_id: null,
    ai_run_id: null,
    created_at: '2026-04-05T06:00:00Z',
    updated_at: '2026-04-05T06:00:00Z',
  },
  {
    id: 'task-004',
    tactic_id: 'tactic-001',
    user_id: mockUser.id,
    title: 'Buy VTI shares (monthly DCA)',
    description: 'Monthly dollar-cost averaging: purchase $500 of VTI.',
    action_type: 'buy' as const,
    target_asset: 'VTI',
    target_quantity: '2',
    due_date: '2026-04-05',
    status: 'completed' as const,
    candidate_task_type: 'execution_check' as const,
    confidence_score: 0.95,
    generation_run_id: 'gen-run-001',
    superseded_by_task_id: null,
    ai_run_id: null,
    created_at: '2026-04-05T06:00:00Z',
    updated_at: '2026-04-05T09:30:00Z',
  },
  {
    id: 'task-005',
    tactic_id: 'tactic-002',
    user_id: mockUser.id,
    title: 'Check Fed interest rate decision impact',
    description: 'FOMC meeting results released. Review bond market impact.',
    action_type: 'research' as const,
    target_asset: null,
    target_quantity: null,
    due_date: '2026-04-05',
    status: 'skipped' as const,
    candidate_task_type: 'research_task' as const,
    confidence_score: 0.78,
    generation_run_id: 'gen-run-001',
    superseded_by_task_id: null,
    ai_run_id: null,
    created_at: '2026-04-05T06:00:00Z',
    updated_at: '2026-04-05T08:00:00Z',
  },
];

export const mockDailyTasks = [
  { id: 'dt-001', task_id: 'task-001', scheduled_date: '2026-04-05', category: 'must' as const, status: 'pending' as const, completion_note: null, completed_at: null, refresh_reason: null, created_at: '2026-04-05T06:00:00Z', updated_at: '2026-04-05T06:00:00Z' },
  { id: 'dt-002', task_id: 'task-002', scheduled_date: '2026-04-05', category: 'should' as const, status: 'pending' as const, completion_note: null, completed_at: null, refresh_reason: null, created_at: '2026-04-05T06:00:00Z', updated_at: '2026-04-05T06:00:00Z' },
  { id: 'dt-003', task_id: 'task-003', scheduled_date: '2026-04-05', category: 'optional' as const, status: 'pending' as const, completion_note: null, completed_at: null, refresh_reason: null, created_at: '2026-04-05T06:00:00Z', updated_at: '2026-04-05T06:00:00Z' },
  { id: 'dt-004', task_id: 'task-004', scheduled_date: '2026-04-05', category: 'must' as const, status: 'completed' as const, completion_note: '2 shares VTI bought at $248.15', completed_at: '2026-04-05T09:30:00Z', refresh_reason: null, created_at: '2026-04-05T06:00:00Z', updated_at: '2026-04-05T09:30:00Z' },
  { id: 'dt-005', task_id: 'task-005', scheduled_date: '2026-04-05', category: 'should' as const, status: 'skipped' as const, completion_note: null, completed_at: null, refresh_reason: null, created_at: '2026-04-05T06:00:00Z', updated_at: '2026-04-05T08:00:00Z' },
];

export const mockPositions = [
  {
    id: 'pos-000',
    portfolio_id: 'port-001',
    symbol: 'USD',
    asset_type: 'cash' as const,
    quantity: '11566.00',
    cost_basis: '11566.00',
    current_price: null,
    market_value: '11566.00',
    unrealized_pnl: '0.00',
    last_synced_at: null,
    updated_at: '2026-04-05T16:00:00Z',
  },
  {
    id: 'pos-001',
    portfolio_id: 'port-001',
    symbol: 'VTI',
    asset_type: 'etf' as const,
    quantity: '120',
    cost_basis: '225.50',
    current_price: '248.30',
    market_value: '29796.00',
    unrealized_pnl: '2736.00',
    last_synced_at: '2026-04-05T16:00:00Z',
    updated_at: '2026-04-05T16:00:00Z',
  },
  {
    id: 'pos-002',
    portfolio_id: 'port-001',
    symbol: 'AAPL',
    asset_type: 'stock' as const,
    quantity: '50',
    cost_basis: '178.20',
    current_price: '195.40',
    market_value: '9770.00',
    unrealized_pnl: '860.00',
    last_synced_at: '2026-04-05T16:00:00Z',
    updated_at: '2026-04-05T16:00:00Z',
  },
  {
    id: 'pos-003',
    portfolio_id: 'port-001',
    symbol: 'NVDA',
    asset_type: 'stock' as const,
    quantity: '15',
    cost_basis: '680.00',
    current_price: '875.20',
    market_value: '13128.00',
    unrealized_pnl: '2928.00',
    last_synced_at: '2026-04-05T16:00:00Z',
    updated_at: '2026-04-05T16:00:00Z',
  },
  {
    id: 'pos-004',
    portfolio_id: 'port-001',
    symbol: 'BND',
    asset_type: 'etf' as const,
    quantity: '200',
    cost_basis: '72.80',
    current_price: '73.50',
    market_value: '14700.00',
    unrealized_pnl: '140.00',
    last_synced_at: '2026-04-05T16:00:00Z',
    updated_at: '2026-04-05T16:00:00Z',
  },
  {
    id: 'pos-005',
    portfolio_id: 'port-001',
    symbol: 'MSFT',
    asset_type: 'stock' as const,
    quantity: '25',
    cost_basis: '380.00',
    current_price: '412.60',
    market_value: '10315.00',
    unrealized_pnl: '815.00',
    last_synced_at: '2026-04-05T16:00:00Z',
    updated_at: '2026-04-05T16:00:00Z',
  },
  {
    id: 'pos-006',
    portfolio_id: 'port-001',
    symbol: 'BTC',
    asset_type: 'crypto' as const,
    quantity: '0.15',
    cost_basis: '62000.00',
    current_price: '71500.00',
    market_value: '10725.00',
    unrealized_pnl: '1425.00',
    last_synced_at: '2026-04-05T16:00:00Z',
    updated_at: '2026-04-05T16:00:00Z',
  },
];

export const mockPortfolio = {
  id: 'port-001',
  user_id: mockUser.id,
  name: 'Main Portfolio',
  portfolio_type: 'paper' as const,
  base_currency: 'USD',
  initial_cash: '100000',
  linked_strategy_id: 'strat-001',
  linked_goal_id: 'goal-001',
  status: 'active' as const,
  connector_account_id: null,
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-04-05T16:00:00Z',
};

export const mockChatMessages = [
  {
    id: 'chat-001',
    role: 'user' as const,
    text: 'How is my portfolio performing this week?',
    timestamp: Date.now() - 120000,
  },
  {
    id: 'chat-002',
    role: 'assistant' as const,
    text: 'Your portfolio is up 2.3% this week, outperforming the S&P 500 by 0.8%. NVDA (+5.2%) and AAPL (+3.1%) were your top gainers. Bond allocation (BND) is slightly below target at 22% — I\'ve created a rebalancing task for today.',
    timestamp: Date.now() - 115000,
  },
  {
    id: 'chat-003',
    role: 'user' as const,
    text: 'Should I increase my tech exposure?',
    timestamp: Date.now() - 60000,
  },
  {
    id: 'chat-004',
    role: 'assistant' as const,
    text: 'Based on your moderate risk profile, your current tech allocation (35%) is already at the upper end. I\'d recommend holding steady rather than increasing. The Tech Innovation Focus strategy in draft status would push tech to 50% — consider your risk tolerance before activating it.',
    timestamp: Date.now() - 55000,
  },
];

// --- Reports mock data ---

export const mockReports = [
  {
    id: 'rpt-001',
    title: 'Monthly Performance Summary',
    subtitle: 'February 2026',
    type: 'performance' as const,
    generated_at: '2026-03-01T08:00:00Z',
    icon: 'trending_up',
    metrics: {
      totalReturn: '+4.8%',
      benchmark: '+3.2%',
      alpha: '+1.6%',
      sharpe: '1.38',
      maxDrawdown: '-3.2%',
      winRate: '68%',
    },
  },
  {
    id: 'rpt-002',
    title: 'Risk Analysis Report',
    subtitle: 'Q1 2026',
    type: 'risk' as const,
    generated_at: '2026-03-10T14:00:00Z',
    icon: 'shield',
    metrics: {
      portfolioBeta: '1.12',
      valueAtRisk: '$4,230',
      sectorConcentration: '45%',
      correlationScore: '0.72',
      stressTestResult: 'Pass',
      riskScore: '62/100',
    },
  },
  {
    id: 'rpt-003',
    title: 'Tax Optimization Report',
    subtitle: 'YTD 2026',
    type: 'tax' as const,
    generated_at: '2026-03-14T06:00:00Z',
    icon: 'receipt_long',
    metrics: {
      realizedGains: '$1,240',
      unrealizedGains: '$8,904',
      taxLossHarvesting: '$320',
      estimatedTax: '$186',
      washSaleAlerts: '0',
      holdingPeriod: '85% long-term',
    },
  },
  {
    id: 'rpt-004',
    title: 'AI Strategy Backtest',
    subtitle: 'Growth & Dividend Blend',
    type: 'backtest' as const,
    generated_at: '2026-03-12T10:00:00Z',
    icon: 'science',
    metrics: {
      backtestPeriod: '3 years',
      cagr: '+14.2%',
      maxDrawdown: '-18.5%',
      sharpe: '1.24',
      sortinoRatio: '1.68',
      winRate: '62%',
    },
  },
];

export const mockPerformanceHistory = [
  { month: 'Oct', portfolio: 2.1, benchmark: 1.8 },
  { month: 'Nov', portfolio: -1.2, benchmark: -0.8 },
  { month: 'Dec', portfolio: 3.5, benchmark: 2.9 },
  { month: 'Jan', portfolio: 1.8, benchmark: 2.1 },
  { month: 'Feb', portfolio: 4.8, benchmark: 3.2 },
  { month: 'Mar', portfolio: 2.3, benchmark: 1.5 },
];

// --- Community mock data ---

export const mockCommunityStrategies = [
  {
    id: 'cs-001',
    name: 'AI Momentum Alpha',
    author: 'Alice Chen',
    avatar: 'AC',
    description:
      'Machine learning-driven momentum strategy focusing on large-cap tech with volatility filters.',
    returnYtd: '+22.4%',
    followers: 1847,
    risk: 'high' as const,
    tags: ['AI/ML', 'Momentum', 'Large Cap'],
    rating: 4.8,
    reviews: 124,
  },
  {
    id: 'cs-002',
    name: 'Dividend Aristocrats Plus',
    author: 'Bob Martinez',
    avatar: 'BM',
    description:
      'Enhanced dividend aristocrats strategy with quality screening and sector rotation.',
    returnYtd: '+8.7%',
    followers: 3215,
    risk: 'low' as const,
    tags: ['Dividends', 'Value', 'Blue Chip'],
    rating: 4.6,
    reviews: 287,
  },
  {
    id: 'cs-003',
    name: 'Global Macro Momentum',
    author: 'Charlie Wang',
    avatar: 'CW',
    description:
      'Cross-asset momentum strategy spanning equities, bonds, commodities, and currencies.',
    returnYtd: '+15.3%',
    followers: 962,
    risk: 'moderate' as const,
    tags: ['Macro', 'Multi-Asset', 'Momentum'],
    rating: 4.4,
    reviews: 89,
  },
  {
    id: 'cs-004',
    name: 'ESG Growth Leaders',
    author: 'Diana Kim',
    avatar: 'DK',
    description:
      'Sustainable investing strategy targeting high-growth companies with top ESG scores.',
    returnYtd: '+11.9%',
    followers: 1523,
    risk: 'moderate' as const,
    tags: ['ESG', 'Growth', 'Sustainable'],
    rating: 4.5,
    reviews: 156,
  },
];

export const mockLeaderboard = [
  { rank: 1, name: 'Alice Chen', avatar: 'AC', returnYtd: '+28.4%', winRate: '74%', followers: 1847 },
  { rank: 2, name: 'Evan Taylor', avatar: 'ET', returnYtd: '+24.1%', winRate: '71%', followers: 2103 },
  { rank: 3, name: 'Bob Martinez', avatar: 'BM', returnYtd: '+19.8%', winRate: '68%', followers: 1256 },
  { rank: 4, name: 'Charlie Wang', avatar: 'CW', returnYtd: '+15.3%', winRate: '65%', followers: 962 },
  { rank: 5, name: 'Diana Kim', avatar: 'DK', returnYtd: '+11.9%', winRate: '63%', followers: 1523 },
];

export const mockDiscussions = [
  {
    id: 'disc-001',
    title: 'Best approach for hedging tech exposure in Q2?',
    author: 'Charlie Wang',
    avatar: 'CW',
    replies: 34,
    likes: 89,
    timeAgo: '2h ago',
    tags: ['Hedging', 'Tech'],
  },
  {
    id: 'disc-002',
    title: 'AI-generated strategies vs manual: My 6-month comparison',
    author: 'Alice Chen',
    avatar: 'AC',
    replies: 67,
    likes: 215,
    timeAgo: '5h ago',
    tags: ['AI', 'Performance'],
  },
  {
    id: 'disc-003',
    title: 'Tax-loss harvesting automation — anyone tried it?',
    author: 'Evan Taylor',
    avatar: 'ET',
    replies: 22,
    likes: 56,
    timeAgo: '1d ago',
    tags: ['Tax', 'Automation'],
  },
];

// --- Tactics mock data (strategy → tactic → task chain) ---

export const mockTactics = [
  {
    id: 'tactic-001',
    strategy_version_id: 'sv-001',
    strategy_name: 'Growth & Dividend Blend',
    title: 'Monthly DCA into US equities',
    description: 'Dollar-cost average $500/month into VTI to build core US equity position.',
    action_type: 'buy' as const,
    target_asset: 'VTI',
    frequency: 'monthly' as const,
    priority: 1,
    status: 'active' as const,
    parameters: { amount: 500, asset: 'VTI' },
    ai_run_id: 'ai-run-010',
    created_at: '2026-02-01T09:00:00Z',
    updated_at: '2026-03-10T15:00:00Z',
  },
  {
    id: 'tactic-002',
    strategy_version_id: 'sv-001',
    strategy_name: 'Growth & Dividend Blend',
    title: 'Rebalance bond allocation quarterly',
    description: 'Maintain 25% bond allocation by rebalancing BND position each quarter.',
    action_type: 'rebalance' as const,
    target_asset: 'BND',
    frequency: 'quarterly' as const,
    priority: 2,
    status: 'active' as const,
    parameters: { target_pct: 25, asset: 'BND' },
    ai_run_id: 'ai-run-010',
    created_at: '2026-02-01T09:00:00Z',
    updated_at: '2026-03-10T15:00:00Z',
  },
  {
    id: 'tactic-003',
    strategy_version_id: 'sv-001',
    strategy_name: 'Growth & Dividend Blend',
    title: 'Monitor tech sector exposure',
    description: 'Track combined AAPL+NVDA+MSFT weight and alert if >40% of portfolio.',
    action_type: 'monitor' as const,
    target_asset: null,
    frequency: 'weekly' as const,
    priority: 3,
    status: 'active' as const,
    parameters: { max_pct: 40, assets: ['AAPL', 'NVDA', 'MSFT'] },
    ai_run_id: null,
    created_at: '2026-02-05T10:00:00Z',
    updated_at: '2026-03-10T15:00:00Z',
  },
  {
    id: 'tactic-004',
    strategy_version_id: 'sv-003',
    strategy_name: 'Conservative Income',
    title: 'Research high-yield dividend stocks',
    description: 'Identify dividend aristocrats with yield >3% and payout ratio <60%.',
    action_type: 'research' as const,
    target_asset: null,
    frequency: 'monthly' as const,
    priority: 1,
    status: 'active' as const,
    parameters: { min_yield: 3, max_payout: 60 },
    ai_run_id: 'ai-run-015',
    created_at: '2026-02-10T11:00:00Z',
    updated_at: '2026-03-08T09:00:00Z',
  },
  {
    id: 'tactic-005',
    strategy_version_id: 'sv-002',
    strategy_name: 'Tech Innovation Focus',
    title: 'Sell underperforming tech holdings',
    description: 'Exit positions that drop >15% below cost basis within 90 days.',
    action_type: 'sell' as const,
    target_asset: null,
    frequency: 'daily' as const,
    priority: 1,
    status: 'paused' as const,
    parameters: { loss_threshold: -15, holding_period: 90 },
    ai_run_id: null,
    created_at: '2026-03-05T14:00:00Z',
    updated_at: '2026-03-05T14:00:00Z',
  },
];

// --- Execution Intents mock data ---

export const mockExecutionIntents = [
  {
    id: 'ei-001',
    user_id: mockUser.id,
    portfolio_id: 'port-001',
    daily_task_id: 'task-004',
    intent_type: 'buy' as const,
    symbol: 'VTI',
    quantity: '2',
    rationale: 'Monthly DCA — scheduled buy of $500 worth of VTI per Growth & Dividend strategy.',
    risk_level: 'low' as const,
    risk_warnings: [],
    status: 'approved' as const,
    proposed_by: 'ai' as const,
    ai_run_id: 'ai-run-020',
    expires_at: '2026-03-15T00:00:00Z',
    created_at: '2026-03-14T06:30:00Z',
    updated_at: '2026-03-14T09:00:00Z',
  },
  {
    id: 'ei-002',
    user_id: mockUser.id,
    portfolio_id: 'port-001',
    daily_task_id: 'task-002',
    intent_type: 'buy' as const,
    symbol: 'BND',
    quantity: '45',
    rationale: 'Rebalance bond allocation from 22% to 25%. Requires purchasing ~45 shares of BND.',
    risk_level: 'low' as const,
    risk_warnings: ['Bond prices may decline if rates rise further'],
    status: 'proposed' as const,
    proposed_by: 'ai' as const,
    ai_run_id: 'ai-run-021',
    expires_at: '2026-03-15T00:00:00Z',
    created_at: '2026-03-14T07:00:00Z',
    updated_at: '2026-03-14T07:00:00Z',
  },
  {
    id: 'ei-003',
    user_id: mockUser.id,
    portfolio_id: 'port-001',
    daily_task_id: null,
    intent_type: 'sell' as const,
    symbol: 'AAPL',
    quantity: '10',
    rationale: 'Take partial profits on AAPL (+9.7% gain). Reduce single-stock concentration.',
    risk_level: 'medium' as const,
    risk_warnings: ['AAPL earnings next week — selling before may miss upside', 'Short-term capital gains tax applies'],
    status: 'proposed' as const,
    proposed_by: 'ai' as const,
    ai_run_id: 'ai-run-022',
    expires_at: '2026-03-16T00:00:00Z',
    created_at: '2026-03-14T08:00:00Z',
    updated_at: '2026-03-14T08:00:00Z',
  },
  {
    id: 'ei-004',
    user_id: mockUser.id,
    portfolio_id: 'port-001',
    daily_task_id: null,
    intent_type: 'rebalance' as const,
    symbol: 'VXUS',
    quantity: '30',
    rationale: 'International allocation below target (15% vs 20%). Buy VXUS to rebalance.',
    risk_level: 'medium' as const,
    risk_warnings: ['FX risk — USD/EUR volatility elevated'],
    status: 'rejected' as const,
    proposed_by: 'ai' as const,
    ai_run_id: 'ai-run-019',
    expires_at: '2026-03-13T00:00:00Z',
    created_at: '2026-03-12T10:00:00Z',
    updated_at: '2026-03-12T14:00:00Z',
  },
];

// --- Order Requests & Results mock data ---

export const mockOrderRequests = [
  {
    id: 'or-001',
    execution_intent_id: 'ei-001',
    portfolio_id: 'port-001',
    order_type: 'market' as const,
    side: 'buy' as const,
    symbol: 'VTI',
    quantity: '2',
    limit_price: null,
    time_in_force: 'day' as const,
    approved_by: mockUser.id,
    approved_at: '2026-03-14T09:00:00Z',
    status: 'filled' as const,
    created_at: '2026-03-14T09:00:00Z',
    updated_at: '2026-03-14T09:30:00Z',
  },
  {
    id: 'or-002',
    execution_intent_id: 'ei-004',
    portfolio_id: 'port-001',
    order_type: 'limit' as const,
    side: 'buy' as const,
    symbol: 'VXUS',
    quantity: '30',
    limit_price: '58.50',
    time_in_force: 'gtc' as const,
    approved_by: mockUser.id,
    approved_at: '2026-03-10T11:00:00Z',
    status: 'cancelled' as const,
    created_at: '2026-03-10T11:00:00Z',
    updated_at: '2026-03-12T14:00:00Z',
  },
];

export const mockOrderResults = [
  {
    id: 'ores-001',
    order_request_id: 'or-001',
    external_order_id: 'ALPACA-ORD-78234',
    filled_quantity: '2',
    filled_price: '248.15',
    commission: '0.00',
    status: 'filled' as const,
    completed_at: '2026-03-14T09:30:12Z',
    created_at: '2026-03-14T09:30:12Z',
  },
];

// --- Market Snapshots mock data ---

export const mockMarketSnapshots = [
  {
    id: 'ms-001',
    snapshot_date: '2026-03-14',
    snapshot_time: '16:00:00',
    indices: {
      'S&P 500': { value: 5842.31, change: '+0.78%' },
      'NASDAQ': { value: 18924.56, change: '+1.12%' },
      'Dow Jones': { value: 42156.78, change: '+0.45%' },
      'Russell 2000': { value: 2156.34, change: '-0.23%' },
      'VIX': { value: 16.8, change: '-4.2%' },
    },
    trend_bias: 'bullish' as const,
    volatility_regime: 'normal' as const,
    key_drivers: ['Tech earnings beat expectations', 'Fed holds rates steady', 'Strong jobs data'],
    source: 'market.interpret',
    created_at: '2026-03-14T16:05:00Z',
  },
  {
    id: 'ms-002',
    snapshot_date: '2026-03-13',
    snapshot_time: '16:00:00',
    indices: {
      'S&P 500': { value: 5797.02, change: '-0.32%' },
      'NASDAQ': { value: 18714.89, change: '-0.55%' },
      'Dow Jones': { value: 41967.45, change: '+0.12%' },
      'Russell 2000': { value: 2161.31, change: '-0.89%' },
      'VIX': { value: 17.5, change: '+8.1%' },
    },
    trend_bias: 'neutral' as const,
    volatility_regime: 'normal' as const,
    key_drivers: ['Mixed economic data', 'Treasury yields rise', 'Oil prices stabilize'],
    source: 'market.interpret',
    created_at: '2026-03-13T16:05:00Z',
  },
];

// --- News Items mock data ---

export const mockNewsItems = [
  {
    id: 'news-001',
    title: 'Apple Reports Record Q1 Revenue, Services Growth Accelerates',
    summary: 'Apple Inc. posted quarterly revenue of $124.3B, beating estimates by $3.1B. Services segment grew 18% YoY to $26.3B.',
    source_name: 'Bloomberg',
    source_url: '#',
    published_at: '2026-03-14T14:30:00Z',
    relevance_score: '0.95',
    symbols: ['AAPL'],
    sentiment: 'positive' as const,
    created_at: '2026-03-14T14:35:00Z',
  },
  {
    id: 'news-002',
    title: 'Fed Holds Rates at 4.25%, Signals Potential Cut in June',
    summary: 'The Federal Reserve maintained its benchmark interest rate, but Chair Powell hinted at easing if inflation continues to cool.',
    source_name: 'Reuters',
    source_url: '#',
    published_at: '2026-03-14T13:00:00Z',
    relevance_score: '0.92',
    symbols: ['BND', 'TLT'],
    sentiment: 'positive' as const,
    created_at: '2026-03-14T13:05:00Z',
  },
  {
    id: 'news-003',
    title: 'NVIDIA Announces Next-Gen AI Chip Architecture at GTC 2026',
    summary: 'NVIDIA unveiled its Blackwell Ultra architecture, claiming 4x performance improvement for AI training workloads.',
    source_name: 'TechCrunch',
    source_url: '#',
    published_at: '2026-03-14T10:00:00Z',
    relevance_score: '0.88',
    symbols: ['NVDA', 'AMD'],
    sentiment: 'positive' as const,
    created_at: '2026-03-14T10:05:00Z',
  },
  {
    id: 'news-004',
    title: 'Bond Market Signals Caution as Yield Curve Steepens',
    summary: 'The 10Y-2Y spread widened to 45bps, the steepest since 2024. Analysts note potential rotation from growth to value.',
    source_name: 'Financial Times',
    source_url: '#',
    published_at: '2026-03-14T08:00:00Z',
    relevance_score: '0.75',
    symbols: ['BND', 'VTI'],
    sentiment: 'neutral' as const,
    created_at: '2026-03-14T08:05:00Z',
  },
  {
    id: 'news-005',
    title: 'Crypto Markets Rally as Bitcoin ETF Inflows Hit $1.2B Weekly Record',
    summary: 'Bitcoin surged past $71,000 as institutional inflows into spot Bitcoin ETFs reached record levels.',
    source_name: 'CoinDesk',
    source_url: '#',
    published_at: '2026-03-13T16:00:00Z',
    relevance_score: '0.70',
    symbols: ['BTC'],
    sentiment: 'positive' as const,
    created_at: '2026-03-13T16:05:00Z',
  },
  {
    id: 'news-006',
    title: 'Small-Cap Stocks Underperform as Risk Appetite Narrows',
    summary: 'The Russell 2000 fell 0.89% as investors rotated into mega-cap safety. Breadth indicators weaken.',
    source_name: 'MarketWatch',
    source_url: '#',
    published_at: '2026-03-13T15:30:00Z',
    relevance_score: '0.60',
    symbols: [],
    sentiment: 'negative' as const,
    created_at: '2026-03-13T15:35:00Z',
  },
];

// --- Sentiment Snapshots mock data ---

export const mockSentimentSnapshots = [
  {
    id: 'sent-001',
    snapshot_date: '2026-03-14',
    sentiment_regime: 'greed' as const,
    fear_greed_index: 72,
    confidence: '0.85',
    data_sources: ['CNN Fear & Greed', 'VIX', 'Put/Call Ratio', 'Social Media Sentiment'],
    ai_run_id: 'ai-run-025',
    created_at: '2026-03-14T16:30:00Z',
  },
  {
    id: 'sent-002',
    snapshot_date: '2026-03-13',
    sentiment_regime: 'neutral' as const,
    fear_greed_index: 55,
    confidence: '0.78',
    data_sources: ['CNN Fear & Greed', 'VIX', 'Put/Call Ratio'],
    ai_run_id: 'ai-run-024',
    created_at: '2026-03-13T16:30:00Z',
  },
  {
    id: 'sent-003',
    snapshot_date: '2026-03-12',
    sentiment_regime: 'neutral' as const,
    fear_greed_index: 48,
    confidence: '0.80',
    data_sources: ['CNN Fear & Greed', 'VIX', 'Put/Call Ratio'],
    ai_run_id: 'ai-run-023',
    created_at: '2026-03-12T16:30:00Z',
  },
];

// --- Audit Events mock data ---

export const mockAuditEvents = [
  {
    id: 'audit-001',
    trace_id: 'tr-001',
    actor_id: mockUser.id,
    actor_type: 'user' as const,
    module: 'execution',
    action: 'approve_intent',
    entity_type: 'execution_intent',
    entity_id: 'ei-001',
    metadata: { symbol: 'VTI', quantity: '2', side: 'buy' },
    created_at: '2026-03-14T09:00:00Z',
  },
  {
    id: 'audit-002',
    trace_id: 'tr-002',
    actor_id: 'system',
    actor_type: 'system' as const,
    module: 'execution',
    action: 'order_filled',
    entity_type: 'order_request',
    entity_id: 'or-001',
    metadata: { symbol: 'VTI', filled_qty: '2', filled_price: '248.15' },
    created_at: '2026-03-14T09:30:12Z',
  },
  {
    id: 'audit-003',
    trace_id: 'tr-003',
    actor_id: 'ai-orchestrator',
    actor_type: 'ai' as const,
    module: 'tasks',
    action: 'generate_tasks',
    entity_type: 'daily_task',
    entity_id: 'task-001',
    metadata: { count: 5, strategy: 'Growth & Dividend Blend' },
    created_at: '2026-03-14T06:00:00Z',
  },
  {
    id: 'audit-004',
    trace_id: 'tr-004',
    actor_id: 'ai-orchestrator',
    actor_type: 'ai' as const,
    module: 'execution',
    action: 'propose_intent',
    entity_type: 'execution_intent',
    entity_id: 'ei-002',
    metadata: { symbol: 'BND', quantity: '45', rationale: 'Rebalance bonds to 25%' },
    created_at: '2026-03-14T07:00:00Z',
  },
  {
    id: 'audit-005',
    trace_id: 'tr-005',
    actor_id: mockUser.id,
    actor_type: 'user' as const,
    module: 'tasks',
    action: 'complete_task',
    entity_type: 'daily_task',
    entity_id: 'task-004',
    metadata: { title: 'Buy VTI shares (monthly DCA)' },
    created_at: '2026-03-14T09:30:00Z',
  },
  {
    id: 'audit-006',
    trace_id: 'tr-006',
    actor_id: mockUser.id,
    actor_type: 'user' as const,
    module: 'tasks',
    action: 'skip_task',
    entity_type: 'daily_task',
    entity_id: 'task-005',
    metadata: { title: 'Check Fed interest rate decision impact' },
    created_at: '2026-03-14T08:00:00Z',
  },
  {
    id: 'audit-007',
    trace_id: 'tr-007',
    actor_id: 'ai-orchestrator',
    actor_type: 'ai' as const,
    module: 'market',
    action: 'interpret_snapshot',
    entity_type: 'market_snapshot',
    entity_id: 'ms-001',
    metadata: { trend_bias: 'bullish', volatility: 'normal' },
    created_at: '2026-03-14T16:05:00Z',
  },
  {
    id: 'audit-008',
    trace_id: 'tr-008',
    actor_id: mockUser.id,
    actor_type: 'user' as const,
    module: 'execution',
    action: 'reject_intent',
    entity_type: 'execution_intent',
    entity_id: 'ei-004',
    metadata: { symbol: 'VXUS', reason: 'FX risk too high currently' },
    created_at: '2026-03-12T14:00:00Z',
  },
  {
    id: 'audit-009',
    trace_id: 'tr-009',
    actor_id: 'ai-orchestrator',
    actor_type: 'ai' as const,
    module: 'sentiment',
    action: 'analyze_sentiment',
    entity_type: 'sentiment_snapshot',
    entity_id: 'sent-001',
    metadata: { fear_greed_index: 72, regime: 'greed' },
    created_at: '2026-03-14T16:30:00Z',
  },
  {
    id: 'audit-010',
    trace_id: 'tr-010',
    actor_id: mockUser.id,
    actor_type: 'user' as const,
    module: 'strategy',
    action: 'update_strategy',
    entity_type: 'strategy',
    entity_id: 'strat-001',
    metadata: { field: 'status', old: 'draft', new: 'active' },
    created_at: '2026-03-10T15:00:00Z',
  },
];

// --- Notifications mock data ---

export const mockNotifications = [
  {
    id: 'notif-001',
    type: 'action' as const,
    icon: 'gavel',
    color: 'var(--color-warning)',
    title: '2 execution intents pending approval',
    description: 'BND rebalance and AAPL profit-taking require your review.',
    href: '/conduct',
    time: '7m ago',
    read: false,
    i18nTitle: 'notif.exec_pending',
    i18nDesc: 'notif.exec_pending_desc',
  },
  {
    id: 'notif-002',
    type: 'info' as const,
    icon: 'checklist',
    color: 'var(--color-primary)',
    title: '3 tasks pending for today',
    description: 'Review AAPL earnings, rebalance bonds, set NVDA stop-loss.',
    href: '/tasks',
    time: '1h ago',
    read: false,
    i18nTitle: 'notif.tasks_pending',
    i18nDesc: 'notif.tasks_pending_desc',
  },
  {
    id: 'notif-003',
    type: 'info' as const,
    icon: 'trending_up',
    color: 'var(--color-accent)',
    title: 'Market update: Bullish momentum',
    description: 'S&P 500 +0.78%, NASDAQ +1.12%. Tech earnings beat expectations.',
    href: '/market',
    time: '2h ago',
    read: true,
    i18nTitle: 'notif.market_bullish',
    i18nDesc: 'notif.market_bullish_desc',
  },
  {
    id: 'notif-004',
    type: 'warning' as const,
    icon: 'warning',
    color: 'var(--color-danger)',
    title: 'Concentration warning: Tech at 37.5%',
    description: 'Combined AAPL+NVDA+MSFT weight exceeds 35% threshold.',
    href: '/portfolio',
    time: '3h ago',
    read: true,
    i18nTitle: 'notif.concentration',
    i18nDesc: 'notif.concentration_desc',
  },
  {
    id: 'notif-005',
    type: 'success' as const,
    icon: 'check_circle',
    color: 'var(--color-accent)',
    title: 'VTI buy order filled',
    description: '2 shares @ $248.15. Monthly DCA complete.',
    href: '/conduct',
    time: '5h ago',
    read: true,
    i18nTitle: 'notif.vti_filled',
    i18nDesc: 'notif.vti_filled_desc',
  },
];

// --- Market page derived data ---

export const mockTrendingSectors = [
  { name: 'Artificial Intelligence', change: '+8.2%', pct: 82, positive: true },
  { name: 'Cloud Infrastructure', change: '+5.4%', pct: 54, positive: true },
  { name: 'Cybersecurity', change: '+3.1%', pct: 31, positive: true },
  { name: 'Semiconductor', change: '-1.8%', pct: 18, positive: false },
  { name: 'Biotechnology', change: '-2.8%', pct: 28, positive: false },
];

export const mockMarketLeaders = [
  { symbol: 'NVDA', name: 'Nvidia Corp.', sector: 'Semiconductors', price: '$924.32', change: '+4.58%', positive: true },
  { symbol: 'AAPL', name: 'Apple Inc.', sector: 'Consumer Tech', price: '$195.40', change: '+1.12%', positive: true },
  { symbol: 'MSFT', name: 'Microsoft', sector: 'Software', price: '$412.60', change: '+0.85%', positive: true },
  { symbol: 'TSLA', name: 'Tesla, Inc.', sector: 'Automotive', price: '$168.12', change: '-2.34%', positive: false },
  { symbol: 'AMD', name: 'AMD Inc.', sector: 'Semiconductors', price: '$178.90', change: '-1.15%', positive: false },
];

// --- Stock quotes mock data ---

export const mockStockQuotes = [
  { symbol: 'AAPL', price: '195.40', change: '2.17', change_pct: '1.12', volume: 52340000, market_cap: '3020000000000', pe_ratio: '31.2', day_high: '196.10', day_low: '193.20', open: '193.50', previous_close: '193.23', updated_at: '2026-03-14T16:00:00Z' },
  { symbol: 'NVDA', price: '924.32', change: '40.52', change_pct: '4.58', volume: 45670000, market_cap: '2280000000000', pe_ratio: '65.8', day_high: '928.00', day_low: '882.15', open: '885.00', previous_close: '883.80', updated_at: '2026-03-14T16:00:00Z' },
  { symbol: 'MSFT', price: '412.60', change: '3.48', change_pct: '0.85', volume: 22150000, market_cap: '3070000000000', pe_ratio: '36.1', day_high: '414.20', day_low: '409.80', open: '410.00', previous_close: '409.12', updated_at: '2026-03-14T16:00:00Z' },
  { symbol: 'GOOGL', price: '172.35', change: '1.25', change_pct: '0.73', volume: 18200000, market_cap: '2150000000000', pe_ratio: '25.4', day_high: '173.10', day_low: '170.90', open: '171.20', previous_close: '171.10', updated_at: '2026-03-14T16:00:00Z' },
  { symbol: 'AMZN', price: '186.50', change: '-1.30', change_pct: '-0.69', volume: 31500000, market_cap: '1940000000000', pe_ratio: '42.3', day_high: '188.20', day_low: '185.60', open: '187.80', previous_close: '187.80', updated_at: '2026-03-14T16:00:00Z' },
  { symbol: 'TSLA', price: '178.20', change: '-3.45', change_pct: '-1.90', volume: 67800000, market_cap: '568000000000', pe_ratio: '48.5', day_high: '182.50', day_low: '176.80', open: '181.60', previous_close: '181.65', updated_at: '2026-03-14T16:00:00Z' },
  { symbol: 'META', price: '502.80', change: '8.15', change_pct: '1.65', volume: 14600000, market_cap: '1290000000000', pe_ratio: '28.9', day_high: '505.00', day_low: '494.20', open: '495.00', previous_close: '494.65', updated_at: '2026-03-14T16:00:00Z' },
];

// --- Technical indicators mock data ---

export const mockTechnicalIndicators: Record<string, { sma_20: number; sma_50: number; sma_200: number; rsi_14: number; macd: { value: number; signal: number; histogram: number } }> = {
  AAPL: { sma_20: 191.5, sma_50: 188.2, sma_200: 182.4, rsi_14: 62.3, macd: { value: 2.1, signal: 1.8, histogram: 0.3 } },
  NVDA: { sma_20: 880.0, sma_50: 820.5, sma_200: 650.2, rsi_14: 71.8, macd: { value: 28.4, signal: 22.1, histogram: 6.3 } },
  MSFT: { sma_20: 408.2, sma_50: 400.1, sma_200: 385.6, rsi_14: 55.9, macd: { value: 3.8, signal: 3.2, histogram: 0.6 } },
  GOOGL: { sma_20: 170.1, sma_50: 165.8, sma_200: 155.3, rsi_14: 52.4, macd: { value: 1.5, signal: 1.2, histogram: 0.3 } },
  TSLA: { sma_20: 182.4, sma_50: 190.6, sma_200: 210.8, rsi_14: 38.2, macd: { value: -5.2, signal: -3.8, histogram: -1.4 } },
};

// --- Sector performance mock data ---

export const mockSectorPerformanceData = [
  { sector: 'Technology', change_pct: '2.34', snapshot_date: '2026-03-14' },
  { sector: 'Healthcare', change_pct: '0.89', snapshot_date: '2026-03-14' },
  { sector: 'Financials', change_pct: '1.12', snapshot_date: '2026-03-14' },
  { sector: 'Consumer Discretionary', change_pct: '-0.45', snapshot_date: '2026-03-14' },
  { sector: 'Energy', change_pct: '-1.23', snapshot_date: '2026-03-14' },
  { sector: 'Industrials', change_pct: '0.67', snapshot_date: '2026-03-14' },
  { sector: 'Real Estate', change_pct: '-0.89', snapshot_date: '2026-03-14' },
  { sector: 'Utilities', change_pct: '0.23', snapshot_date: '2026-03-14' },
  { sector: 'Materials', change_pct: '0.45', snapshot_date: '2026-03-14' },
  { sector: 'Communication Services', change_pct: '1.56', snapshot_date: '2026-03-14' },
  { sector: 'Consumer Staples', change_pct: '0.12', snapshot_date: '2026-03-14' },
];

// --- Market movers mock data ---

export const mockMarketMoversData = {
  gainers: [
    { symbol: 'SMCI', name: 'Super Micro Computer', price: '842.50', change_pct: '12.3', volume: 18500000, mover_type: 'gainer' as const },
    { symbol: 'PLTR', name: 'Palantir Technologies', price: '24.80', change_pct: '8.7', volume: 45200000, mover_type: 'gainer' as const },
    { symbol: 'MSTR', name: 'MicroStrategy', price: '1520.00', change_pct: '7.2', volume: 8300000, mover_type: 'gainer' as const },
    { symbol: 'SQ', name: 'Block Inc.', price: '78.40', change_pct: '5.8', volume: 12100000, mover_type: 'gainer' as const },
    { symbol: 'CRWD', name: 'CrowdStrike', price: '345.60', change_pct: '4.9', volume: 6700000, mover_type: 'gainer' as const },
  ],
  losers: [
    { symbol: 'MRNA', name: 'Moderna Inc.', price: '98.20', change_pct: '-6.5', volume: 12300000, mover_type: 'loser' as const },
    { symbol: 'ENPH', name: 'Enphase Energy', price: '112.40', change_pct: '-5.2', volume: 7800000, mover_type: 'loser' as const },
    { symbol: 'RIVN', name: 'Rivian Automotive', price: '12.30', change_pct: '-4.8', volume: 22400000, mover_type: 'loser' as const },
    { symbol: 'COIN', name: 'Coinbase Global', price: '215.60', change_pct: '-3.9', volume: 9500000, mover_type: 'loser' as const },
    { symbol: 'SNAP', name: 'Snap Inc.', price: '11.20', change_pct: '-3.4', volume: 15600000, mover_type: 'loser' as const },
  ],
};

// --- Upcoming tasks for dashboard ---

export const mockUpcomingTasks = [
  { title: 'Monthly DCA — VTI Purchase', date: 'Tomorrow', type: 'buy', asset: 'VTI' },
  { title: 'Rebalance international allocation', date: 'Mar 18', type: 'rebalance', asset: 'VXUS' },
  { title: 'Review Q1 earnings calendar', date: 'Mar 20', type: 'research', asset: null },
];

// --- Community strategy detail data ---

export const mockCommunityStrategyDetails: Record<string, {
  holdings: { symbol: string; weight: number; change: string }[];
  performanceMonths: { month: string; returnPct: number }[];
  reviews: { author: string; avatar: string; rating: number; text: string; timeAgo: string }[];
  discussions: { author: string; avatar: string; text: string; timeAgo: string; likes: number }[];
}> = {
  'cs-001': {
    holdings: [
      { symbol: 'NVDA', weight: 25, change: '+8.2%' },
      { symbol: 'MSFT', weight: 20, change: '+3.1%' },
      { symbol: 'AAPL', weight: 18, change: '+2.8%' },
      { symbol: 'AMZN', weight: 15, change: '+4.5%' },
      { symbol: 'GOOGL', weight: 12, change: '+1.9%' },
      { symbol: 'META', weight: 10, change: '+6.3%' },
    ],
    performanceMonths: [
      { month: 'Oct', returnPct: 3.2 }, { month: 'Nov', returnPct: -1.5 },
      { month: 'Dec', returnPct: 5.8 }, { month: 'Jan', returnPct: 4.1 },
      { month: 'Feb', returnPct: 6.2 }, { month: 'Mar', returnPct: 3.6 },
    ],
    reviews: [
      { author: 'AlphaSeeker', avatar: 'AS', rating: 5, text: 'Excellent momentum picks. Consistently outperforming since I started following.', timeAgo: '3d ago' },
      { author: 'DeepValue99', avatar: 'DV', rating: 4, text: 'Great returns but high volatility. Not for the faint-hearted.', timeAgo: '1w ago' },
      { author: 'IncomeInvestor', avatar: 'II', rating: 5, text: 'The AI-driven rebalancing is genius. Best community strategy I have followed.', timeAgo: '2w ago' },
    ],
    discussions: [
      { author: 'QuantTrader42', avatar: 'QT', text: 'Updated the momentum filter to include volume-weighted signals. Backtest shows +2.1% improvement.', timeAgo: '1d ago', likes: 45 },
      { author: 'MacroHawk', avatar: 'MH', text: 'How does this handle sector rotation? Any plans to add defensive triggers?', timeAgo: '2d ago', likes: 23 },
    ],
  },
  'cs-002': {
    holdings: [
      { symbol: 'JNJ', weight: 18, change: '+1.2%' },
      { symbol: 'PG', weight: 16, change: '+0.8%' },
      { symbol: 'KO', weight: 14, change: '+1.5%' },
      { symbol: 'PEP', weight: 14, change: '+0.9%' },
      { symbol: 'ABBV', weight: 12, change: '+2.1%' },
      { symbol: 'MMM', weight: 10, change: '-0.3%' },
      { symbol: 'XOM', weight: 8, change: '+1.8%' },
      { symbol: 'T', weight: 8, change: '+0.5%' },
    ],
    performanceMonths: [
      { month: 'Oct', returnPct: 1.5 }, { month: 'Nov', returnPct: 0.8 },
      { month: 'Dec', returnPct: 2.1 }, { month: 'Jan', returnPct: 1.2 },
      { month: 'Feb', returnPct: 1.6 }, { month: 'Mar', returnPct: 1.5 },
    ],
    reviews: [
      { author: 'RetiredPro', avatar: 'RP', rating: 5, text: 'Steady income stream. Perfect for my retirement portfolio.', timeAgo: '5d ago' },
      { author: 'DividendKing', avatar: 'DK', rating: 4, text: 'Solid picks but could use more international dividend exposure.', timeAgo: '1w ago' },
    ],
    discussions: [
      { author: 'IncomeInvestor', avatar: 'II', text: 'Added ABBV to the mix — their dividend growth rate is impressive.', timeAgo: '3d ago', likes: 32 },
    ],
  },
  'cs-003': {
    holdings: [
      { symbol: 'GLD', weight: 20, change: '+3.5%' },
      { symbol: 'TLT', weight: 18, change: '-1.2%' },
      { symbol: 'VEA', weight: 16, change: '+2.1%' },
      { symbol: 'USO', weight: 14, change: '+4.8%' },
      { symbol: 'DBA', weight: 12, change: '+1.1%' },
      { symbol: 'VWO', weight: 10, change: '+3.2%' },
      { symbol: 'UUP', weight: 10, change: '-0.5%' },
    ],
    performanceMonths: [
      { month: 'Oct', returnPct: 2.8 }, { month: 'Nov', returnPct: 1.2 },
      { month: 'Dec', returnPct: 3.1 }, { month: 'Jan', returnPct: 2.5 },
      { month: 'Feb', returnPct: 3.8 }, { month: 'Mar', returnPct: 1.9 },
    ],
    reviews: [
      { author: 'GlobalMacro', avatar: 'GM', rating: 4, text: 'Good diversification across asset classes. Commodities allocation is smart.', timeAgo: '4d ago' },
    ],
    discussions: [
      { author: 'MacroHawk', avatar: 'MH', text: 'Considering adding crypto exposure for additional diversification.', timeAgo: '1d ago', likes: 18 },
    ],
  },
  'cs-004': {
    holdings: [
      { symbol: 'ENPH', weight: 18, change: '+5.2%' },
      { symbol: 'NEE', weight: 16, change: '+2.1%' },
      { symbol: 'TSLA', weight: 14, change: '+3.8%' },
      { symbol: 'SEDG', weight: 12, change: '+4.5%' },
      { symbol: 'FSLR', weight: 12, change: '+6.1%' },
      { symbol: 'BEP', weight: 10, change: '+1.9%' },
      { symbol: 'PLUG', weight: 10, change: '-2.3%' },
      { symbol: 'ICLN', weight: 8, change: '+2.8%' },
    ],
    performanceMonths: [
      { month: 'Oct', returnPct: 1.8 }, { month: 'Nov', returnPct: 2.5 },
      { month: 'Dec', returnPct: 3.2 }, { month: 'Jan', returnPct: 1.1 },
      { month: 'Feb', returnPct: 2.0 }, { month: 'Mar', returnPct: 1.3 },
    ],
    reviews: [
      { author: 'GreenInvestor', avatar: 'GI', rating: 5, text: 'Finally a strategy that aligns returns with values. Well curated.', timeAgo: '2d ago' },
      { author: 'CleanTechFan', avatar: 'CT', rating: 4, text: 'Love the focus on solar. Consider adding more wind exposure.', timeAgo: '1w ago' },
    ],
    discussions: [
      { author: 'GreenAlpha', avatar: 'GA', text: 'Q1 rebalance complete. Increased FSLR allocation after strong earnings.', timeAgo: '2d ago', likes: 28 },
    ],
  },
};

// --- Report detail data ---

export const mockReportDetails: Record<string, {
  summary: string;
  sections: { title: string; content: string; icon: string }[];
  metrics: { label: string; value: string; trend?: 'up' | 'down' | 'neutral' }[];
}> = {
  'rpt-001': {
    summary: 'Your portfolio returned +4.8% in February 2026, outperforming the S&P 500 benchmark by 1.6 percentage points. Strong performance was driven by technology holdings (NVDA +8.2%, AAPL +3.1%) while bond allocation provided stability during mid-month volatility.',
    sections: [
      { title: 'Performance Attribution', icon: 'analytics', content: 'NVDA contributed +2.1% to overall returns, followed by AAPL (+0.9%) and MSFT (+0.6%). Bond holdings (BND) added +0.2% with minimal volatility. The crypto allocation (BTC) added +0.8% as Bitcoin rallied on ETF inflows. Total alpha generation was +1.6% versus the benchmark.' },
      { title: 'Risk Metrics', icon: 'shield', content: 'Portfolio beta remained at 1.12, within the target range of 0.9-1.2. Maximum drawdown for the month was -2.1% (Feb 12-14), recovering within 3 trading days. Value at Risk (95% daily) stood at $1,240, representing 1.4% of portfolio value.' },
      { title: 'Sector Analysis', icon: 'donut_large', content: 'Technology sector (45% of portfolio) drove most gains. Consumer discretionary underperformed. Healthcare allocation via index funds provided steady returns. Consider reducing tech concentration to below 40% for better risk management.' },
      { title: 'AI Recommendations', icon: 'auto_awesome', content: 'Based on current market conditions and your risk profile: (1) Rebalance bond allocation from 22% to 25% target, (2) Set trailing stop-loss on NVDA at 8% below current price, (3) Consider adding international equity exposure via VXUS to 15% target.' },
    ],
    metrics: [
      { label: 'Total Return', value: '+4.8%', trend: 'up' },
      { label: 'vs Benchmark', value: '+1.6%', trend: 'up' },
      { label: 'Sharpe Ratio', value: '1.38', trend: 'up' },
      { label: 'Max Drawdown', value: '-2.1%', trend: 'neutral' },
      { label: 'Win Rate', value: '68%', trend: 'up' },
      { label: 'Volatility', value: '12.4%', trend: 'neutral' },
    ],
  },
  'rpt-002': {
    summary: 'Q1 2026 risk analysis shows your portfolio operating within acceptable risk parameters. Portfolio beta of 1.12 indicates slightly higher market sensitivity than target. Key risk: technology sector concentration at 45% exceeds the recommended 40% threshold.',
    sections: [
      { title: 'Beta & Correlation', icon: 'analytics', content: 'Portfolio beta: 1.12 (target: 0.9-1.2). Correlation with S&P 500: 0.72. Your portfolio moves with the market but has meaningful alpha generation from stock selection.' },
      { title: 'Value at Risk', icon: 'warning', content: '95% daily VaR: $4,230 (4.8% of portfolio). 99% monthly VaR: $8,150. Stress test results show portfolio can withstand a 2020-style correction (-34%) with estimated loss of $30,100.' },
      { title: 'Concentration Risk', icon: 'donut_large', content: 'Top 3 holdings represent 60% of portfolio (VTI 34%, NVDA 15%, BND 17%). Technology sector at 45% is above recommended 40% max. Geographic concentration: 85% US, 10% developed international, 5% crypto.' },
    ],
    metrics: [
      { label: 'Portfolio Beta', value: '1.12', trend: 'neutral' },
      { label: 'Value at Risk', value: '$4,230', trend: 'neutral' },
      { label: 'Sector Concentration', value: '45%', trend: 'down' },
      { label: 'Correlation', value: '0.72', trend: 'neutral' },
      { label: 'Stress Test', value: 'Pass', trend: 'up' },
      { label: 'Risk Score', value: '62/100', trend: 'neutral' },
    ],
  },
  'rpt-003': {
    summary: 'Year-to-date tax analysis for 2026. Total realized gains of $1,240 with estimated tax liability of $186. Tax-loss harvesting opportunities identified in bond positions. 85% of holdings qualify for long-term capital gains treatment.',
    sections: [
      { title: 'Realized Gains & Losses', icon: 'receipt_long', content: 'Total realized gains: $1,240 (from VTI DCA sales). No realized losses yet in 2026. Wash sale rule: No violations detected. All trades comply with 30-day wash sale rule.' },
      { title: 'Tax-Loss Harvesting', icon: 'savings', content: 'Potential tax-loss harvesting opportunity: BND position has $320 in unrealized losses that could be harvested. Estimated tax savings: $48 (at 15% long-term rate). Recommended replacement: AGG (iShares Core US Aggregate Bond ETF).' },
      { title: 'Holding Period Analysis', icon: 'schedule', content: '85% of holdings are long-term (>1 year). VTI, BND, and AAPL all qualify for preferential long-term capital gains rates. NVDA and BTC positions are approaching 1-year holding periods in May 2026.' },
    ],
    metrics: [
      { label: 'Realized Gains', value: '$1,240', trend: 'up' },
      { label: 'Unrealized Gains', value: '$8,904', trend: 'up' },
      { label: 'TLH Opportunity', value: '$320', trend: 'neutral' },
      { label: 'Est. Tax', value: '$186', trend: 'neutral' },
      { label: 'Wash Sales', value: '0', trend: 'up' },
      { label: 'Long-term %', value: '85%', trend: 'up' },
    ],
  },
  'rpt-004': {
    summary: 'Backtest results for the Growth & Dividend Blend strategy over a 3-year historical period (2023-2025). The strategy achieved a CAGR of 14.2% with a maximum drawdown of -18.5%, demonstrating strong risk-adjusted returns with a Sharpe ratio of 1.24.',
    sections: [
      { title: 'Return Analysis', icon: 'trending_up', content: 'CAGR: 14.2% vs S&P 500 benchmark of 11.8%. Annualized alpha: +2.4%. Best month: +8.3% (Nov 2024). Worst month: -6.2% (Mar 2023). The strategy outperformed in 21 out of 36 months (58% hit rate).' },
      { title: 'Drawdown Analysis', icon: 'trending_down', content: 'Maximum drawdown: -18.5% (Aug-Oct 2023). Recovery period: 4.2 months. Average drawdown: -5.8%. The maximum drawdown occurred during the 2023 rate hike cycle and recovered by February 2024.' },
      { title: 'Risk-Adjusted Metrics', icon: 'balance', content: 'Sharpe Ratio: 1.24 (above 1.0 is considered good). Sortino Ratio: 1.68 (focuses on downside risk). Calmar Ratio: 0.77. Information Ratio: 0.65. The strategy shows strong downside protection relative to upside capture.' },
    ],
    metrics: [
      { label: 'Backtest Period', value: '3 years', trend: 'neutral' },
      { label: 'CAGR', value: '+14.2%', trend: 'up' },
      { label: 'Max Drawdown', value: '-18.5%', trend: 'neutral' },
      { label: 'Sharpe', value: '1.24', trend: 'up' },
      { label: 'Sortino', value: '1.68', trend: 'up' },
      { label: 'Win Rate', value: '62%', trend: 'up' },
    ],
  },
};

export const mockPostCategories = [
  'Strategy', 'Discussion', 'Question', 'Research', 'Market Analysis',
];

// AI Chat-generated strategies (from chatbot sessions)
export const mockAiGeneratedStrategies = [
  {
    id: 'ai-strat-001',
    name: 'Alpha-7 Tech Pivot',
    session: 'Alpha Projections Q4',
    generatedAt: '2026-03-15T10:48:00Z',
    risk: 'moderate' as const,
    returnEstimate: '+18.4% APY',
    allocation: 'Cloud Infra ETFs (CLOU, SKYY) 25%, Cybersecurity (CIBR) 15%, Treasury Bond (BND) 10%, Semiconductor (NVDA, AMD) -30%',
    description: 'London Session mid-cap tech focus with institutional liquidity optimization. Sharpe ratio 2.84.',
  },
  {
    id: 'ai-strat-002',
    name: 'Defensive Yield Shield',
    session: 'Income Strategy Review',
    generatedAt: '2026-03-12T14:20:00Z',
    risk: 'low' as const,
    returnEstimate: '+9.2% APY',
    allocation: 'BND 30%, SCHD 25%, VIG 20%, AAPL 10%, MSFT 10%, Cash 5%',
    description: 'Conservative income-focused strategy with dividend aristocrats and bond laddering.',
  },
  {
    id: 'ai-strat-003',
    name: 'Emerging Tech Breakout',
    session: 'Growth Exploration',
    generatedAt: '2026-03-08T09:15:00Z',
    risk: 'high' as const,
    returnEstimate: '+31.2% APY',
    allocation: 'NVDA 20%, AMD 15%, PLTR 12%, IONQ 8%, ARKG 10%, QQQ 20%, Cash 15%',
    description: 'High-growth strategy targeting AI, quantum computing, and biotech breakthroughs.',
  },
];

// Computed stats from mock data
const pendingIntents = mockExecutionIntents.filter((e) => e.status === 'proposed').length;
const pendingTasks = mockTasks.filter((t) => t.status === 'pending').length;
const unreadNotifications = mockNotifications.filter((n) => !n.read).length;

export const mockStats = {
  activeStrategies: mockStrategies.filter((s) => s.status === 'active').length,
  todayTasks: mockTasks.filter((t) => t.status === 'pending' || t.status === 'active').length,
  completedTasks: mockTasks.filter((t) => t.status === 'completed').length,
  totalTasks: mockTasks.length,
  portfolioValue: mockPositions.reduce((sum, p) => sum + parseFloat(p.market_value), 0),
  portfolioChange: 2.34,
  portfolioHealth: 82,
  unrealizedPnl: mockPositions.reduce((sum, p) => sum + parseFloat(p.unrealized_pnl), 0),
  positionCount: mockPositions.length,
  pendingIntents,
  pendingTasks,
  unreadNotifications,
  lastSyncedAt: '2026-03-15T09:42:00Z',
};

// ── Conditional exports based on IS_NEW_USER ──
// Pages should import from these instead of the raw mock* arrays.

const emptyStats = {
  activeStrategies: 0,
  todayTasks: 0,
  completedTasks: 0,
  totalTasks: 0,
  portfolioValue: 0,
  portfolioChange: 0,
  portfolioHealth: 0,
  unrealizedPnl: 0,
  positionCount: 0,
  pendingIntents: 0,
  pendingTasks: 0,
  unreadNotifications: 0,
  lastSyncedAt: null as string | null,
};

export const newUser = {
  ...mockUser,
  display_name: 'New User',
  onboarding_status: 'completed' as const,
  created_at: new Date().toISOString(),
};

export const activeUser    = IS_NEW_USER ? newUser               : mockUser;
export const activeGoals   = IS_NEW_USER ? []                    : mockGoals;
export const activeStrategies = IS_NEW_USER ? []                 : mockStrategies;
export const activeStrategyVersions = IS_NEW_USER ? []           : mockStrategyVersions;
export const activeTasks   = IS_NEW_USER ? []                    : mockTasks;
export const activeDailyTasks = IS_NEW_USER ? []                 : mockDailyTasks;
export const activePositions = IS_NEW_USER ? []                  : mockPositions;
export const activePortfolio = IS_NEW_USER ? null                : mockPortfolio;
export const activeChatMessages = IS_NEW_USER ? []               : mockChatMessages;
export const activeReports = IS_NEW_USER ? []                    : mockReports;
export const activeExecutionIntents = IS_NEW_USER ? []           : mockExecutionIntents;
export const activeOrderRequests = IS_NEW_USER ? []              : mockOrderRequests;
export const activeOrderResults = IS_NEW_USER ? []               : mockOrderResults;
export const activeAuditEvents = IS_NEW_USER ? []                : mockAuditEvents;
export const activeNotifications = IS_NEW_USER ? []              : mockNotifications;
export const activeTactics = IS_NEW_USER ? []                    : mockTactics;
export const activeStats   = IS_NEW_USER ? emptyStats            : mockStats;
