/**
 * Comprehensive demo seed script — Phase 2.2 (Strategy System Rebuild)
 *
 * Seeds the database with 6 differentiated demo users, each with their own
 * goals, strategies (with fitness metrics), tactics, tasks, portfolios,
 * execution intents, conversations, and notifications.
 *
 * All schema fields are populated including new columns:
 *   - strategyVersions: fitnessScore, expectedReturn, riskScore, diversificationScore, etc.
 *   - tasks: candidateTaskType, confidenceScore, generationRunId
 *   - dailyTasks: category, refreshReason
 *   - portfolios: linkedStrategyId, linkedGoalId, initialCash
 *
 * Usage: pnpm seed:demo
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { inArray, eq } from 'drizzle-orm';
import * as schema from '../schema/index.js';
import { users } from '../schema/users.js';
import { userGoals, strategies, strategyVersions } from '../schema/strategies.js';
import { tactics } from '../schema/tactics.js';
import { tasks, dailyTasks } from '../schema/tasks.js';
import { portfolios, positions } from '../schema/portfolios.js';
import { executionIntents, orderRequests, orderResults } from '../schema/executions.js';
import {
  marketSnapshots,
  newsItems,
  sentimentSnapshots,
  stockQuotes,
  sectorPerformance,
  marketMovers,
} from '../schema/market.js';
import { conversations, conversationMessages } from '../schema/conversations.js';
import { notifications } from '../schema/notifications.js';
import { auditEvents } from '../schema/audit.js';
import { scrypt, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { DEMO_MARKET_DATA } from './demo-market-data.js';

const scryptAsync = promisify(scrypt);
async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(32).toString('hex');
  const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derivedKey.toString('hex')}`;
}

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

// ── Demo accounts — must match AuthForm.tsx DEMO_ACCOUNTS ──
const DEMO_ACCOUNTS = [
  { email: 'demo@intellinvest.dev', password: 'DemoUser2026!secure', displayName: 'Demo User', role: 'admin' as const, onboardingStatus: 'completed' as const },
  { email: 'alice@demo.intellinvest.dev', password: 'AliceDemo2026!', displayName: 'Alice Chen', role: 'user' as const, onboardingStatus: 'completed' as const },
  { email: 'bob@demo.intellinvest.dev', password: 'BobDemo2026!', displayName: 'Bob Martinez', role: 'user' as const, onboardingStatus: 'completed' as const },
  { email: 'charlie@demo.intellinvest.dev', password: 'CharlieDemo2026!', displayName: 'Charlie Wang', role: 'user' as const, onboardingStatus: 'in_progress' as const },
  { email: 'diana@demo.intellinvest.dev', password: 'DianaDemo2026!', displayName: 'Diana Kim', role: 'user' as const, onboardingStatus: 'completed' as const },
  { email: 'evan@demo.intellinvest.dev', password: 'EvanDemo2026!', displayName: 'Evan Taylor', role: 'user' as const, onboardingStatus: 'pending' as const },
];

async function seedDemo() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });
  const today = new Date().toISOString().slice(0, 10);
  const runId = `seed-run-${Date.now()}`;

  console.log('=== IntelliInvest Demo Seed (Phase 2.2) ===\n');

  // ══════════════════════════════════════════════════════════
  // 0. Cleanup — remove existing demo data (reverse dependency order)
  // ══════════════════════════════════════════════════════════
  const demoEmails = DEMO_ACCOUNTS.map((a) => a.email);
  const existingUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.email, demoEmails));
  const existingUserIds = existingUsers.map((u) => u.id);

  if (existingUserIds.length > 0) {
    console.log(`  [0] Cleaning up ${existingUserIds.length} existing demo users...`);
    // Disable FK checks for bulk cleanup — delete all demo user data via raw SQL
    await client.execute('PRAGMA foreign_keys = OFF;');

    // Delete in bulk using raw SQL with IN clause (avoids Drizzle inArray quirks)
    const idList = existingUserIds.map((id) => `'${id}'`).join(',');

    // Leaf tables first
    await client.execute(`DELETE FROM order_results WHERE order_request_id IN (SELECT id FROM order_requests WHERE portfolio_id IN (SELECT id FROM portfolios WHERE user_id IN (${idList})))`);
    await client.execute(`DELETE FROM order_requests WHERE execution_intent_id IN (SELECT id FROM execution_intents WHERE user_id IN (${idList}))`);
    await client.execute(`DELETE FROM execution_intents WHERE user_id IN (${idList})`);
    await client.execute(`DELETE FROM positions WHERE portfolio_id IN (SELECT id FROM portfolios WHERE user_id IN (${idList}))`);
    await client.execute(`DELETE FROM portfolios WHERE user_id IN (${idList})`);
    await client.execute(`DELETE FROM daily_tasks WHERE task_id IN (SELECT id FROM tasks WHERE tactic_id IN (SELECT id FROM tactics WHERE strategy_version_id IN (SELECT id FROM strategy_versions WHERE strategy_id IN (SELECT id FROM strategies WHERE user_id IN (${idList})))))`);
    await client.execute(`DELETE FROM tasks WHERE tactic_id IN (SELECT id FROM tactics WHERE strategy_version_id IN (SELECT id FROM strategy_versions WHERE strategy_id IN (SELECT id FROM strategies WHERE user_id IN (${idList}))))`);
    await client.execute(`DELETE FROM tactics WHERE strategy_version_id IN (SELECT id FROM strategy_versions WHERE strategy_id IN (SELECT id FROM strategies WHERE user_id IN (${idList})))`);
    await client.execute(`DELETE FROM strategy_versions WHERE strategy_id IN (SELECT id FROM strategies WHERE user_id IN (${idList}))`);
    await client.execute(`DELETE FROM strategies WHERE user_id IN (${idList})`);
    await client.execute(`DELETE FROM user_goals WHERE user_id IN (${idList})`);
    await client.execute(`DELETE FROM conversation_messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id IN (${idList}))`);
    await client.execute(`DELETE FROM conversations WHERE user_id IN (${idList})`);
    await client.execute(`DELETE FROM notifications WHERE user_id IN (${idList})`);
    await client.execute(`DELETE FROM audit_events WHERE actor_id IN (${idList})`);
    await client.execute(`DELETE FROM users WHERE id IN (${idList})`);

    await client.execute('PRAGMA foreign_keys = ON;');
    console.log('  [0] Cleanup complete.\n');
  }

  // ══════════════════════════════════════════════════════════
  // 1. Demo Users
  // ══════════════════════════════════════════════════════════
  const createdUsers: Array<{ id: string; email: string; displayName: string }> = [];
  for (const account of DEMO_ACCOUNTS) {
    const hash = await hashPassword(account.password);
    const [user] = await db
      .insert(users)
      .values({
        email: account.email,
        passwordHash: hash,
        displayName: account.displayName,
        role: account.role,
        status: 'active',
        onboardingStatus: account.onboardingStatus,
      })
      .returning();
    createdUsers.push({ id: user!.id, email: user!.email, displayName: account.displayName });
  }
  const [demo, alice, bob, charlie, diana, _evan] = createdUsers;
  console.log(`  [1/12] Users: ${createdUsers.length} demo accounts`);

  // ══════════════════════════════════════════════════════════
  // 2. Goals — each completed user gets differentiated goals
  // ══════════════════════════════════════════════════════════
  // Demo User: 2 goals (balanced investor)
  const [dGoal1] = await db.insert(userGoals).values({ userId: demo!.id, title: 'Retirement Fund', description: 'Build a diversified retirement portfolio for long-term growth', targetAmount: '500000', targetDate: '2045-01-01', priority: 1, status: 'active' }).returning();
  const [dGoal2] = await db.insert(userGoals).values({ userId: demo!.id, title: 'Emergency Fund', description: '6 months of living expenses in liquid assets', targetAmount: '30000', targetDate: '2026-12-31', priority: 2, status: 'active' }).returning();

  // Alice: aggressive growth investor
  const [aGoal1] = await db.insert(userGoals).values({ userId: alice!.id, title: 'Early Retirement (FIRE)', description: 'Achieve financial independence by 45 through aggressive growth investing', targetAmount: '1200000', targetDate: '2038-06-01', priority: 1, status: 'active' }).returning();
  const [aGoal2] = await db.insert(userGoals).values({ userId: alice!.id, title: 'Tech Startup Fund', description: 'Accumulate capital for angel investing in AI startups', targetAmount: '100000', targetDate: '2028-01-01', priority: 2, status: 'active' }).returning();

  // Bob: conservative dividend investor
  const [bGoal1] = await db.insert(userGoals).values({ userId: bob!.id, title: 'Passive Income Stream', description: 'Generate $2,000/month in dividend income for semi-retirement', targetAmount: '600000', targetDate: '2040-01-01', priority: 1, status: 'active' }).returning();

  // Charlie: learning investor (onboarding in_progress)
  const [cGoal1] = await db.insert(userGoals).values({ userId: charlie!.id, title: 'First Investment Portfolio', description: 'Start investing with a simple index fund strategy', targetAmount: '10000', targetDate: '2027-06-01', priority: 1, status: 'active' }).returning();

  // Diana: macro/multi-asset investor
  const [diGoal1] = await db.insert(userGoals).values({ userId: diana!.id, title: 'Global Macro Portfolio', description: 'Build a multi-asset portfolio spanning equities, bonds, commodities, and crypto', targetAmount: '300000', targetDate: '2035-01-01', priority: 1, status: 'active' }).returning();
  const [diGoal2] = await db.insert(userGoals).values({ userId: diana!.id, title: 'Education Fund (Kids)', description: 'Save for children\'s college education with moderate risk', targetAmount: '200000', targetDate: '2042-09-01', priority: 2, status: 'active' }).returning();

  console.log(`  [2/12] Goals: 8 goals across 5 users`);

  // ══════════════════════════════════════════════════════════
  // 3. Strategies — varied statuses per user
  // ══════════════════════════════════════════════════════════
  // Demo User: 4 strategies (showcase all statuses)
  const [dStrat1] = await db.insert(strategies).values({ userId: demo!.id, goalId: dGoal1!.id, name: 'Growth & Dividend Blend', currentVersion: 2, status: 'active' }).returning();
  const [dStrat2] = await db.insert(strategies).values({ userId: demo!.id, goalId: dGoal1!.id, name: 'Tech Innovation Focus', currentVersion: 1, status: 'draft' }).returning();
  const [dStrat3] = await db.insert(strategies).values({ userId: demo!.id, goalId: dGoal2!.id, name: 'Conservative Income', currentVersion: 1, status: 'active' }).returning();
  await db.insert(strategies).values({ userId: demo!.id, goalId: dGoal1!.id, name: 'Global Macro Allocation', currentVersion: 1, status: 'paused' });

  // Alice: 2 aggressive strategies
  const [aStrat1] = await db.insert(strategies).values({ userId: alice!.id, goalId: aGoal1!.id, name: 'AI & Semiconductor Momentum', currentVersion: 3, status: 'active' }).returning();
  const [aStrat2] = await db.insert(strategies).values({ userId: alice!.id, goalId: aGoal2!.id, name: 'High-Growth Small Cap', currentVersion: 1, status: 'active' }).returning();

  // Bob: 1 conservative strategy
  const [bStrat1] = await db.insert(strategies).values({ userId: bob!.id, goalId: bGoal1!.id, name: 'Dividend Aristocrats Core', currentVersion: 2, status: 'active' }).returning();

  // Charlie: 1 beginner strategy (draft)
  const [cStrat1] = await db.insert(strategies).values({ userId: charlie!.id, goalId: cGoal1!.id, name: 'Simple Index Fund DCA', currentVersion: 1, status: 'draft' }).returning();

  // Diana: 2 multi-asset strategies
  const [diStrat1] = await db.insert(strategies).values({ userId: diana!.id, goalId: diGoal1!.id, name: 'Risk Parity Global', currentVersion: 2, status: 'active' }).returning();
  const [diStrat2] = await db.insert(strategies).values({ userId: diana!.id, goalId: diGoal2!.id, name: 'Target-Date 2042 Blend', currentVersion: 1, status: 'active' }).returning();

  console.log(`  [3/12] Strategies: 10 across 5 users`);

  // ══════════════════════════════════════════════════════════
  // 4. Strategy Versions — with full fitness metrics
  // ══════════════════════════════════════════════════════════
  // Demo: Growth & Dividend v2
  const [dSv1] = await db.insert(strategyVersions).values({
    strategyId: dStrat1!.id, version: 2,
    methodology: 'Diversified growth with dividend reinvestment',
    assetAllocation: { allocations: [
      { asset_class: 'US Equities', target_pct: 60, symbols: ['VTI', 'SPY'], rationale: 'Core growth engine' },
      { asset_class: 'Bonds', target_pct: 25, symbols: ['BND', 'AGG'], rationale: 'Income and stability' },
      { asset_class: 'Crypto', target_pct: 5, symbols: ['BITO'], rationale: 'Alternative exposure' },
      { asset_class: 'Cash', target_pct: 10, symbols: ['SHV'], rationale: 'Liquidity buffer' },
    ] },
    riskParameters: { risk_level: 'moderate', maxDrawdown: 20, rebalanceThreshold: 5, volatilityTarget: 14, stop_loss_pct: 8, rebalance_frequency: 'quarterly' },
    rationale: 'Balanced approach combining growth and income for long-term compounding',
    fitnessScore: 82, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 9.2, riskScore: 5.8, diversificationScore: 8.1,
    maxDrawdownEstimate: 18.5, sharpeEstimate: 0.72,
    backtestConfig: { strategy_type: 'macd', primary_ticker: 'SPY', params: { fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, positionSize: 0.9 } },
  }).returning();

  // Demo: Tech Innovation v1
  const [dSv2] = await db.insert(strategyVersions).values({
    strategyId: dStrat2!.id, version: 1,
    methodology: 'Concentrated tech innovation plays with momentum signals',
    assetAllocation: { allocations: [
      { asset_class: 'Tech Stocks', target_pct: 70, symbols: ['QQQ', 'ARKK', 'SMH'], rationale: 'High-conviction tech exposure' },
      { asset_class: 'Growth ETFs', target_pct: 20, symbols: ['VUG', 'SCHG'], rationale: 'Broad growth tilt' },
      { asset_class: 'Cash', target_pct: 10, symbols: ['SHV'], rationale: 'Dry powder' },
    ] },
    riskParameters: { risk_level: 'aggressive', maxDrawdown: 30, stopLoss: 15, positionSizeMax: 25, stop_loss_pct: 15, rebalance_frequency: 'monthly' },
    rationale: 'High conviction bets on AI infrastructure and cloud computing',
    fitnessScore: 68, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 15.4, riskScore: 8.2, diversificationScore: 3.5,
    maxDrawdownEstimate: 32.0, sharpeEstimate: 0.58,
    backtestConfig: { strategy_type: 'momentum', primary_ticker: 'QQQ', params: { lookbackDays: 10, entryThreshold: 0.03, exitThreshold: -0.02, positionSize: 0.95 } },
  }).returning();

  // Demo: Conservative Income v1
  const [dSv3] = await db.insert(strategyVersions).values({
    strategyId: dStrat3!.id, version: 1,
    methodology: 'Conservative income generation via high-quality bonds and dividend stocks',
    assetAllocation: { allocations: [
      { asset_class: 'Bonds', target_pct: 50, symbols: ['AGG', 'BND'], rationale: 'Income core' },
      { asset_class: 'Dividend Stocks', target_pct: 35, symbols: ['SCHD', 'VYM'], rationale: 'Dividend income' },
      { asset_class: 'Cash', target_pct: 15, symbols: ['SHV'], rationale: 'Liquidity' },
    ] },
    riskParameters: { risk_level: 'conservative', maxDrawdown: 10, minYield: 3, durationTarget: 5, stop_loss_pct: 5, rebalance_frequency: 'quarterly' },
    rationale: 'Stable income with capital preservation for emergency liquidity',
    fitnessScore: 76, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 5.1, riskScore: 3.2, diversificationScore: 7.0,
    maxDrawdownEstimate: 8.5, sharpeEstimate: 0.85,
    backtestConfig: { strategy_type: 'rsi', primary_ticker: 'AGG', params: { period: 14, overbought: 75, oversold: 25, positionSize: 0.7 } },
  }).returning();

  // Alice: AI & Semiconductor Momentum v3
  const [aSv1] = await db.insert(strategyVersions).values({
    strategyId: aStrat1!.id, version: 3,
    methodology: 'Momentum-driven AI/semiconductor allocation with volatility-adjusted sizing',
    assetAllocation: { allocations: [
      { asset_class: 'AI Semiconductors', target_pct: 40, symbols: ['NVDA', 'AMD', 'AVGO'], rationale: 'Core AI chip exposure' },
      { asset_class: 'Cloud Infrastructure', target_pct: 25, symbols: ['AMZN', 'MSFT', 'GOOG'], rationale: 'AI compute demand' },
      { asset_class: 'AI Software', target_pct: 20, symbols: ['CRM', 'NOW', 'PLTR'], rationale: 'AI application layer' },
      { asset_class: 'Cash', target_pct: 15, symbols: ['SHV'], rationale: 'Tactical reserve' },
    ] },
    riskParameters: { risk_level: 'aggressive', maxDrawdown: 35, trailingStop: 12, momentumWindow: 60, stop_loss_pct: 12, rebalance_frequency: 'weekly' },
    rationale: 'Capture secular AI capex cycle with disciplined risk management',
    fitnessScore: 88, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 18.7, riskScore: 8.5, diversificationScore: 4.2,
    maxDrawdownEstimate: 33.0, sharpeEstimate: 0.65,
    backtestConfig: { strategy_type: 'momentum', primary_ticker: 'SOXX', params: { lookbackDays: 10, entryThreshold: 0.03, exitThreshold: -0.02, positionSize: 0.95 } },
  }).returning();

  // Alice: High-Growth Small Cap v1
  const [aSv2] = await db.insert(strategyVersions).values({
    strategyId: aStrat2!.id, version: 1,
    methodology: 'Small-cap growth screening with quality and momentum filters',
    assetAllocation: { allocations: [
      { asset_class: 'Small Cap Growth', target_pct: 60, symbols: ['IWM', 'VBK'], rationale: 'Small-cap growth core' },
      { asset_class: 'Mid Cap Growth', target_pct: 25, symbols: ['IJH', 'VO'], rationale: 'Mid-cap diversification' },
      { asset_class: 'Cash', target_pct: 15, symbols: ['SHV'], rationale: 'Tactical reserve' },
    ] },
    riskParameters: { risk_level: 'aggressive', maxDrawdown: 40, positionSizeMax: 10, minMarketCap: 500, stop_loss_pct: 15, rebalance_frequency: 'monthly' },
    rationale: 'Diversified small-cap exposure for outsized growth potential',
    fitnessScore: 62, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 14.3, riskScore: 9.0, diversificationScore: 6.5,
    maxDrawdownEstimate: 38.0, sharpeEstimate: 0.48,
    backtestConfig: { strategy_type: 'dual_thrust', primary_ticker: 'IWM', params: { lookbackDays: 3, kUp: 0.5, kDown: 0.5, trailingStopPct: 0.02, positionSize: 0.95 } },
  }).returning();

  // Bob: Dividend Aristocrats v2
  const [bSv1] = await db.insert(strategyVersions).values({
    strategyId: bStrat1!.id, version: 2,
    methodology: 'Dividend aristocrats with quality screening and sector diversification',
    assetAllocation: { allocations: [
      { asset_class: 'Dividend Stocks', target_pct: 55, symbols: ['NOBL', 'VIG'], rationale: 'Dividend aristocrat core' },
      { asset_class: 'Dividend ETFs', target_pct: 25, symbols: ['VYM', 'SCHD'], rationale: 'Broad dividend yield' },
      { asset_class: 'Bonds', target_pct: 15, symbols: ['BND'], rationale: 'Stability' },
      { asset_class: 'Cash', target_pct: 5, symbols: ['SHV'], rationale: 'Liquidity' },
    ] },
    riskParameters: { risk_level: 'conservative', maxDrawdown: 15, minYield: 2.5, maxPayoutRatio: 60, stop_loss_pct: 6, rebalance_frequency: 'quarterly' },
    rationale: 'Reliable income stream through 25+ year consecutive dividend growers',
    fitnessScore: 79, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 7.8, riskScore: 4.0, diversificationScore: 7.8,
    maxDrawdownEstimate: 14.0, sharpeEstimate: 0.82,
    backtestConfig: { strategy_type: 'sma_crossover', primary_ticker: 'NOBL', params: { fastPeriod: 20, slowPeriod: 50, positionSize: 0.8 } },
  }).returning();

  // Charlie: Simple Index Fund v1
  const [cSv1] = await db.insert(strategyVersions).values({
    strategyId: cStrat1!.id, version: 1,
    methodology: 'Three-fund portfolio: US total market, international, and bonds',
    assetAllocation: { allocations: [
      { asset_class: 'US Total Market', target_pct: 60, symbols: ['VTI'], rationale: 'Broad US equity exposure' },
      { asset_class: 'International', target_pct: 25, symbols: ['VXUS'], rationale: 'Global diversification' },
      { asset_class: 'Bonds', target_pct: 15, symbols: ['BND'], rationale: 'Fixed income stability' },
    ] },
    riskParameters: { risk_level: 'moderate', maxDrawdown: 25, rebalanceThreshold: 5, stop_loss_pct: 8, rebalance_frequency: 'quarterly' },
    rationale: 'Simple, low-cost index fund approach for beginner investors',
    fitnessScore: 74, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 8.0, riskScore: 5.5, diversificationScore: 8.8,
    maxDrawdownEstimate: 22.0, sharpeEstimate: 0.68,
    backtestConfig: { strategy_type: 'sma_crossover', primary_ticker: 'VTI', params: { fastPeriod: 10, slowPeriod: 30, positionSize: 0.9 } },
  }).returning();

  // Diana: Risk Parity v2
  const [diSv1] = await db.insert(strategyVersions).values({
    strategyId: diStrat1!.id, version: 2,
    methodology: 'Risk parity across equities, bonds, commodities, and crypto',
    assetAllocation: { allocations: [
      { asset_class: 'Equities', target_pct: 30, symbols: ['VTI', 'SPY'], rationale: 'Growth component' },
      { asset_class: 'Bonds', target_pct: 30, symbols: ['BND', 'TLT'], rationale: 'Income & hedge' },
      { asset_class: 'Commodities', target_pct: 20, symbols: ['GLD', 'DBC'], rationale: 'Inflation hedge' },
      { asset_class: 'Crypto', target_pct: 10, symbols: ['BITO'], rationale: 'Alternative alpha' },
      { asset_class: 'Cash', target_pct: 10, symbols: ['SHV'], rationale: 'Tactical reserve' },
    ] },
    riskParameters: { risk_level: 'moderate', maxDrawdown: 20, riskBudget: { equities: 25, bonds: 25, commodities: 25, crypto: 25 }, stop_loss_pct: 8, rebalance_frequency: 'monthly' },
    rationale: 'Equal risk contribution across asset classes for all-weather performance',
    fitnessScore: 85, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 10.5, riskScore: 5.0, diversificationScore: 9.5,
    maxDrawdownEstimate: 16.0, sharpeEstimate: 0.78,
    backtestConfig: { strategy_type: 'bollinger', primary_ticker: 'VTI', params: { period: 20, stdDev: 2.0, mode: 'reversion', positionSize: 0.85 } },
  }).returning();

  // Diana: Target-Date 2042 v1
  const [diSv2] = await db.insert(strategyVersions).values({
    strategyId: diStrat2!.id, version: 1,
    methodology: 'Glide-path allocation shifting from growth to income as target date approaches',
    assetAllocation: { allocations: [
      { asset_class: 'US Stocks', target_pct: 50, symbols: ['VTI', 'VOO'], rationale: 'Growth core' },
      { asset_class: 'International Stocks', target_pct: 20, symbols: ['VXUS', 'VEA'], rationale: 'Global diversification' },
      { asset_class: 'Bonds', target_pct: 20, symbols: ['BND', 'AGG'], rationale: 'Stability' },
      { asset_class: 'TIPS', target_pct: 10, symbols: ['TIP'], rationale: 'Inflation protection' },
    ] },
    riskParameters: { risk_level: 'moderate', maxDrawdown: 20, glidePathStart: 80, glidePathEnd: 30, stop_loss_pct: 8, rebalance_frequency: 'quarterly' },
    rationale: 'Age-appropriate risk for education savings with 16-year horizon',
    fitnessScore: 77, fitnessEvaluatedAt: `${today}T08:00:00Z`,
    expectedReturn: 8.5, riskScore: 5.2, diversificationScore: 8.0,
    maxDrawdownEstimate: 19.0, sharpeEstimate: 0.70,
    backtestConfig: { strategy_type: 'macd', primary_ticker: 'VTI', params: { fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, positionSize: 0.9 } },
  }).returning();

  console.log(`  [4/12] StrategyVersions: 9 with fitness metrics`);

  // ══════════════════════════════════════════════════════════
  // 5. Tactics — per strategy version
  // ══════════════════════════════════════════════════════════
  // Demo: Growth & Dividend tactics
  const [dTac1] = await db.insert(tactics).values({ strategyVersionId: dSv1!.id, title: 'Monthly DCA into US equities', description: 'Dollar-cost average $500/month into VTI.', actionType: 'buy', targetAsset: 'VTI', frequency: 'monthly', priority: 1, status: 'active', parameters: { indicator: 'macd', fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, amount: 500 } }).returning();
  const [dTac2] = await db.insert(tactics).values({ strategyVersionId: dSv1!.id, title: 'Rebalance bond allocation quarterly', description: 'Maintain 25% bond allocation by rebalancing BND.', actionType: 'rebalance', targetAsset: 'BND', frequency: 'quarterly', priority: 2, status: 'active', parameters: { target_pct: 25 } }).returning();
  const [dTac3] = await db.insert(tactics).values({ strategyVersionId: dSv1!.id, title: 'Monitor MACD signals on SPY', description: 'Track MACD crossover signals for position entry/exit timing.', actionType: 'monitor', targetAsset: 'SPY', frequency: 'daily', priority: 3, status: 'active', parameters: { indicator: 'macd', fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 } }).returning();
  await db.insert(tactics).values({ strategyVersionId: dSv3!.id, title: 'Monitor RSI on AGG', description: 'Track RSI overbought/oversold levels for bond timing.', actionType: 'monitor', targetAsset: 'AGG', frequency: 'daily', priority: 1, status: 'active', parameters: { indicator: 'rsi', period: 14, overbought: 75, oversold: 25 } });
  await db.insert(tactics).values({ strategyVersionId: dSv2!.id, title: 'Sell QQQ on momentum reversal', description: 'Exit QQQ when 10-day momentum drops below -2%.', actionType: 'sell', targetAsset: 'QQQ', frequency: 'daily', priority: 1, status: 'paused', parameters: { indicator: 'momentum', lookbackDays: 10, exitThreshold: -0.02 } });

  // Alice: AI momentum tactics
  const [aTac1] = await db.insert(tactics).values({ strategyVersionId: aSv1!.id, title: 'Accumulate NVDA on momentum signal', description: 'Buy NVDA when 10-day return exceeds 3% entry threshold.', actionType: 'buy', targetAsset: 'NVDA', frequency: 'weekly', priority: 1, status: 'active', parameters: { indicator: 'momentum', lookbackDays: 10, entryThreshold: 0.03 } }).returning();
  const [aTac2] = await db.insert(tactics).values({ strategyVersionId: aSv1!.id, title: 'Monitor AMZN momentum signals', description: 'Track momentum on cloud infrastructure leader AMZN.', actionType: 'monitor', targetAsset: 'AMZN', frequency: 'daily', priority: 2, status: 'active', parameters: { indicator: 'momentum', lookbackDays: 10, entryThreshold: 0.03, exitThreshold: -0.02 } }).returning();
  await db.insert(tactics).values({ strategyVersionId: aSv2!.id, title: 'Screen IWM breakout signals', description: 'Monitor Dual Thrust breakout signals on small-cap index.', actionType: 'monitor', targetAsset: 'IWM', frequency: 'daily', priority: 1, status: 'active', parameters: { indicator: 'dual_thrust', lookbackDays: 3, kUp: 0.5, kDown: 0.5 } });

  // Bob: Dividend tactics
  const [bTac1] = await db.insert(tactics).values({ strategyVersionId: bSv1!.id, title: 'Monthly dividend reinvestment', description: 'Reinvest all dividends into highest-yield aristocrat position.', actionType: 'buy', targetAsset: null, frequency: 'monthly', priority: 1, status: 'active', parameters: { reinvest_mode: 'highest_yield' } }).returning();
  await db.insert(tactics).values({ strategyVersionId: bSv1!.id, title: 'Monitor dividend cut risk', description: 'Alert if any holding payout ratio exceeds 60% or earnings decline.', actionType: 'monitor', targetAsset: null, frequency: 'quarterly', priority: 2, status: 'active', parameters: { max_payout: 60 } });

  // Charlie: Simple DCA tactic
  const [cTac1] = await db.insert(tactics).values({ strategyVersionId: cSv1!.id, title: 'Bi-weekly VTI purchase', description: 'Auto-invest $200 into VTI every two weeks.', actionType: 'buy', targetAsset: 'VTI', frequency: 'monthly', priority: 1, status: 'active', parameters: { amount: 200, asset: 'VTI' } }).returning();

  // Diana: Risk parity tactics
  const [diTac1] = await db.insert(tactics).values({ strategyVersionId: diSv1!.id, title: 'Monthly risk parity rebalance', description: 'Rebalance all asset classes to equal risk contribution.', actionType: 'rebalance', targetAsset: null, frequency: 'monthly', priority: 1, status: 'active', parameters: { method: 'equal_risk' } }).returning();
  await db.insert(tactics).values({ strategyVersionId: diSv1!.id, title: 'Commodity trend following', description: 'Increase commodity allocation when 200-day trend is positive.', actionType: 'buy', targetAsset: 'GLD', frequency: 'monthly', priority: 2, status: 'active', parameters: { trend_ma: 200 } });
  await db.insert(tactics).values({ strategyVersionId: diSv2!.id, title: 'Annual glide-path adjustment', description: 'Shift allocation toward bonds by 2% per year.', actionType: 'rebalance', targetAsset: null, frequency: 'quarterly', priority: 1, status: 'active', parameters: { annual_shift_pct: 2 } });

  console.log(`  [5/12] Tactics: 15 across all strategies`);

  // ══════════════════════════════════════════════════════════
  // 6. Tasks + Daily Tasks — with new fields
  // ══════════════════════════════════════════════════════════
  // Demo User tasks
  const demoTasks = await db.insert(tasks).values([
    { tacticId: dTac1!.id, title: 'Review AAPL Q1 earnings report', description: 'Apple reports Q1 earnings. Review results and assess impact on portfolio.', actionType: 'research', targetAsset: 'AAPL', dueDate: today, status: 'pending', candidateTaskType: 'research_task', confidenceScore: 0.92, generationRunId: runId },
    { tacticId: dTac2!.id, title: 'Rebalance bond allocation to 25%', description: 'Current bond allocation is 22%. Buy BND to reach 25% target.', actionType: 'rebalance', targetAsset: 'BND', targetQuantity: '45', dueDate: today, status: 'pending', candidateTaskType: 'rebalance_review', confidenceScore: 0.88, generationRunId: runId },
    { tacticId: dTac3!.id, title: 'Set stop-loss for NVDA position', description: 'Place trailing stop-loss at 8% below current price.', actionType: 'monitor', targetAsset: 'NVDA', dueDate: today, status: 'pending', candidateTaskType: 'risk_alert', confidenceScore: 0.85, generationRunId: runId },
    { tacticId: dTac1!.id, title: 'Buy VTI shares (monthly DCA)', description: 'Monthly dollar-cost averaging: purchase $500 of VTI.', actionType: 'buy', targetAsset: 'VTI', targetQuantity: '2', dueDate: today, status: 'completed', candidateTaskType: 'execution_check', confidenceScore: 0.95, generationRunId: runId },
    { tacticId: dTac2!.id, title: 'Check Fed interest rate decision impact', description: 'FOMC meeting results released. Review bond market impact.', actionType: 'research', dueDate: today, status: 'skipped', candidateTaskType: 'research_task', confidenceScore: 0.78, generationRunId: runId },
  ]).returning();

  // Alice tasks
  const aliceTasks = await db.insert(tasks).values([
    { tacticId: aTac1!.id, title: 'Evaluate NVDA pullback entry', description: 'NVDA dropped 4% — check RSI and 50-day MA for buy signal.', actionType: 'research', targetAsset: 'NVDA', dueDate: today, status: 'pending', candidateTaskType: 'watchlist_action', confidenceScore: 0.90, generationRunId: runId },
    { tacticId: aTac2!.id, title: 'Compare cloud revenue: MSFT vs AMZN', description: 'Q1 cloud revenue growth comparison for portfolio reweighting.', actionType: 'research', dueDate: today, status: 'pending', candidateTaskType: 'research_task', confidenceScore: 0.87, generationRunId: runId },
    { tacticId: aTac1!.id, title: 'Buy AMD on AI accelerator news', description: 'AMD Instinct MI400 announcement. Evaluate entry at current levels.', actionType: 'buy', targetAsset: 'AMD', targetQuantity: '20', dueDate: today, status: 'pending', candidateTaskType: 'execution_check', confidenceScore: 0.82, generationRunId: runId },
  ]).returning();

  // Bob tasks
  const bobTasks = await db.insert(tasks).values([
    { tacticId: bTac1!.id, title: 'Reinvest JNJ dividend', description: 'JNJ ex-dividend date passed. Reinvest $156.80 into highest-yield position.', actionType: 'buy', targetAsset: 'JNJ', targetQuantity: '1', dueDate: today, status: 'pending', candidateTaskType: 'execution_check', confidenceScore: 0.94, generationRunId: runId },
    { tacticId: bTac1!.id, title: 'Review PG quarterly dividend announcement', description: 'Procter & Gamble announces quarterly dividend. Check for increases.', actionType: 'research', targetAsset: 'PG', dueDate: today, status: 'completed', candidateTaskType: 'research_task', confidenceScore: 0.91, generationRunId: runId },
  ]).returning();

  // Charlie tasks
  const charlieTasks = await db.insert(tasks).values([
    { tacticId: cTac1!.id, title: 'Set up first VTI purchase', description: 'Configure automatic bi-weekly purchase of $200 VTI.', actionType: 'buy', targetAsset: 'VTI', targetQuantity: '1', dueDate: today, status: 'pending', candidateTaskType: 'execution_check', confidenceScore: 0.96, generationRunId: runId },
  ]).returning();

  // Diana tasks
  const dianaTasks = await db.insert(tasks).values([
    { tacticId: diTac1!.id, title: 'Monthly risk parity rebalance', description: 'Equities overweight by 3%. Sell SPY, buy GLD and TLT to restore balance.', actionType: 'rebalance', dueDate: today, status: 'pending', candidateTaskType: 'rebalance_review', confidenceScore: 0.89, generationRunId: runId },
    { tacticId: diTac1!.id, title: 'Review BTC allocation volatility', description: 'BTC 30-day volatility spiked to 65%. Consider reducing crypto risk budget.', actionType: 'monitor', targetAsset: 'BTC', dueDate: today, status: 'pending', candidateTaskType: 'risk_alert', confidenceScore: 0.83, generationRunId: runId },
  ]).returning();

  // Daily Tasks — schedule today's tasks with categories
  const allTasks = [...demoTasks, ...aliceTasks, ...bobTasks, ...charlieTasks, ...dianaTasks];
  const dailyTaskValues = allTasks.map((t, i) => ({
    taskId: t.id,
    scheduledDate: today,
    category: (i % 3 === 0 ? 'must' : i % 3 === 1 ? 'should' : 'optional') as 'must' | 'should' | 'optional',
    status: t.status === 'completed' ? 'completed' as const : t.status === 'skipped' ? 'skipped' as const : 'pending' as const,
    completedAt: t.status === 'completed' ? `${today}T10:00:00Z` : null,
  }));
  await db.insert(dailyTasks).values(dailyTaskValues);

  console.log(`  [6/12] Tasks: ${allTasks.length} tasks + ${dailyTaskValues.length} daily tasks`);

  // ══════════════════════════════════════════════════════════
  // 7. Portfolios & Positions — linked to strategies/goals
  // ══════════════════════════════════════════════════════════
  // Demo: Main Portfolio (paper)
  const [dPort] = await db.insert(portfolios).values({ userId: demo!.id, name: 'Main Portfolio', portfolioType: 'paper', baseCurrency: 'USD', initialCash: '100000', linkedStrategyId: dStrat1!.id, linkedGoalId: dGoal1!.id, status: 'active' }).returning();
  await db.insert(positions).values([
    { portfolioId: dPort!.id, symbol: 'USD', assetType: 'cash', quantity: '11566.00', costBasis: '11566.00' },
    { portfolioId: dPort!.id, symbol: 'VTI', assetType: 'etf', quantity: '120', costBasis: '225.50', currentPrice: '248.30', marketValue: '29796.00', unrealizedPnl: '2736.00' },
    { portfolioId: dPort!.id, symbol: 'AAPL', assetType: 'stock', quantity: '50', costBasis: '178.20', currentPrice: '195.40', marketValue: '9770.00', unrealizedPnl: '860.00' },
    { portfolioId: dPort!.id, symbol: 'NVDA', assetType: 'stock', quantity: '15', costBasis: '680.00', currentPrice: '875.20', marketValue: '13128.00', unrealizedPnl: '2928.00' },
    { portfolioId: dPort!.id, symbol: 'BND', assetType: 'etf', quantity: '200', costBasis: '72.80', currentPrice: '73.50', marketValue: '14700.00', unrealizedPnl: '140.00' },
    { portfolioId: dPort!.id, symbol: 'MSFT', assetType: 'stock', quantity: '25', costBasis: '380.00', currentPrice: '412.60', marketValue: '10315.00', unrealizedPnl: '815.00' },
    { portfolioId: dPort!.id, symbol: 'BTC', assetType: 'crypto', quantity: '0.15', costBasis: '62000.00', currentPrice: '71500.00', marketValue: '10725.00', unrealizedPnl: '1425.00' },
  ]);

  // Alice: Aggressive Growth Portfolio
  const [aPort] = await db.insert(portfolios).values({ userId: alice!.id, name: 'Growth Alpha', portfolioType: 'paper', baseCurrency: 'USD', initialCash: '150000', linkedStrategyId: aStrat1!.id, linkedGoalId: aGoal1!.id, status: 'active' }).returning();
  await db.insert(positions).values([
    { portfolioId: aPort!.id, symbol: 'USD', assetType: 'cash', quantity: '18500.00', costBasis: '18500.00' },
    { portfolioId: aPort!.id, symbol: 'NVDA', assetType: 'stock', quantity: '45', costBasis: '720.00', currentPrice: '875.20', marketValue: '39384.00', unrealizedPnl: '6984.00' },
    { portfolioId: aPort!.id, symbol: 'AMD', assetType: 'stock', quantity: '80', costBasis: '145.00', currentPrice: '168.50', marketValue: '13480.00', unrealizedPnl: '1880.00' },
    { portfolioId: aPort!.id, symbol: 'MSFT', assetType: 'stock', quantity: '40', costBasis: '390.00', currentPrice: '412.60', marketValue: '16504.00', unrealizedPnl: '904.00' },
    { portfolioId: aPort!.id, symbol: 'AMZN', assetType: 'stock', quantity: '60', costBasis: '178.00', currentPrice: '195.80', marketValue: '11748.00', unrealizedPnl: '1068.00' },
    { portfolioId: aPort!.id, symbol: 'AVGO', assetType: 'stock', quantity: '20', costBasis: '1450.00', currentPrice: '1680.00', marketValue: '33600.00', unrealizedPnl: '4600.00' },
  ]);

  // Bob: Dividend Income Portfolio
  const [bPort] = await db.insert(portfolios).values({ userId: bob!.id, name: 'Dividend Income', portfolioType: 'paper', baseCurrency: 'USD', initialCash: '80000', linkedStrategyId: bStrat1!.id, linkedGoalId: bGoal1!.id, status: 'active' }).returning();
  await db.insert(positions).values([
    { portfolioId: bPort!.id, symbol: 'USD', assetType: 'cash', quantity: '5200.00', costBasis: '5200.00' },
    { portfolioId: bPort!.id, symbol: 'JNJ', assetType: 'stock', quantity: '60', costBasis: '155.00', currentPrice: '162.30', marketValue: '9738.00', unrealizedPnl: '438.00' },
    { portfolioId: bPort!.id, symbol: 'PG', assetType: 'stock', quantity: '45', costBasis: '148.00', currentPrice: '168.50', marketValue: '7582.50', unrealizedPnl: '922.50' },
    { portfolioId: bPort!.id, symbol: 'KO', assetType: 'stock', quantity: '80', costBasis: '58.00', currentPrice: '63.20', marketValue: '5056.00', unrealizedPnl: '416.00' },
    { portfolioId: bPort!.id, symbol: 'NOBL', assetType: 'etf', quantity: '150', costBasis: '92.00', currentPrice: '98.40', marketValue: '14760.00', unrealizedPnl: '960.00' },
    { portfolioId: bPort!.id, symbol: 'SCHD', assetType: 'etf', quantity: '200', costBasis: '76.00', currentPrice: '82.10', marketValue: '16420.00', unrealizedPnl: '1220.00' },
  ]);

  // Charlie: Starter Portfolio
  const [cPort] = await db.insert(portfolios).values({ userId: charlie!.id, name: 'My First Portfolio', portfolioType: 'paper', baseCurrency: 'USD', initialCash: '5000', linkedStrategyId: cStrat1!.id, linkedGoalId: cGoal1!.id, status: 'active' }).returning();
  await db.insert(positions).values([
    { portfolioId: cPort!.id, symbol: 'USD', assetType: 'cash', quantity: '4800.00', costBasis: '4800.00' },
    { portfolioId: cPort!.id, symbol: 'VTI', assetType: 'etf', quantity: '1', costBasis: '248.00', currentPrice: '248.30', marketValue: '248.30', unrealizedPnl: '0.30' },
  ]);

  // Diana: Global Macro Portfolio
  const [diPort] = await db.insert(portfolios).values({ userId: diana!.id, name: 'Global Macro', portfolioType: 'paper', baseCurrency: 'USD', initialCash: '120000', linkedStrategyId: diStrat1!.id, linkedGoalId: diGoal1!.id, status: 'active' }).returning();
  await db.insert(positions).values([
    { portfolioId: diPort!.id, symbol: 'USD', assetType: 'cash', quantity: '12000.00', costBasis: '12000.00' },
    { portfolioId: diPort!.id, symbol: 'SPY', assetType: 'etf', quantity: '50', costBasis: '520.00', currentPrice: '545.60', marketValue: '27280.00', unrealizedPnl: '1280.00' },
    { portfolioId: diPort!.id, symbol: 'VXUS', assetType: 'etf', quantity: '150', costBasis: '56.00', currentPrice: '59.80', marketValue: '8970.00', unrealizedPnl: '570.00' },
    { portfolioId: diPort!.id, symbol: 'TLT', assetType: 'etf', quantity: '100', costBasis: '92.00', currentPrice: '95.40', marketValue: '9540.00', unrealizedPnl: '340.00' },
    { portfolioId: diPort!.id, symbol: 'GLD', assetType: 'etf', quantity: '60', costBasis: '195.00', currentPrice: '218.50', marketValue: '13110.00', unrealizedPnl: '1410.00' },
    { portfolioId: diPort!.id, symbol: 'BTC', assetType: 'crypto', quantity: '0.25', costBasis: '62000.00', currentPrice: '71500.00', marketValue: '17875.00', unrealizedPnl: '2375.00' },
  ]);

  console.log(`  [7/12] Portfolios: 5 portfolios with positions (linked to strategies/goals)`);

  // ══════════════════════════════════════════════════════════
  // 8. Market Data (shared across all users)
  // ══════════════════════════════════════════════════════════
  for (const [symbol, data] of Object.entries(DEMO_MARKET_DATA)) {
    const vol = data.volume_avg ? parseInt(String(data.volume_avg).replace(/[^0-9]/g, ''), 10) || undefined : undefined;
    await db.insert(stockQuotes).values({
      symbol,
      price: String(data.price),
      change: String(data.change_1d),
      changePct: String(data.change_1d_pct),
      volume: vol,
      marketCap: data.market_cap ?? undefined,
      peRatio: data.pe_ratio ? String(data.pe_ratio) : undefined,
    }).onConflictDoUpdate({ target: stockQuotes.symbol, set: { price: String(data.price) } });
  }

  await db.insert(marketSnapshots).values({
    snapshotDate: today, snapshotTime: '16:00:00',
    indices: {
      'S&P 500': { value: 5842.31, change: '+0.78%' },
      'NASDAQ': { value: 18924.56, change: '+1.12%' },
      'Dow Jones': { value: 42156.78, change: '+0.45%' },
      'Russell 2000': { value: 2156.34, change: '-0.23%' },
      'VIX': { value: 16.8, change: '-4.2%' },
    },
    trendBias: 'bullish', volatilityRegime: 'normal',
    keyDrivers: ['Tech earnings beat expectations', 'Fed holds rates steady', 'Strong jobs data'],
    source: 'seed',
  });

  await db.insert(sentimentSnapshots).values({
    snapshotDate: today, sentimentRegime: 'greed', fearGreedIndex: 72,
    confidence: '0.85',
    dataSources: ['CNN Fear & Greed', 'VIX', 'Put/Call Ratio', 'Social Media Sentiment'],
  });

  await db.insert(newsItems).values([
    { title: 'Apple Reports Record Q1 Revenue, Services Growth Accelerates', summary: 'Apple posted quarterly revenue of $124.3B, beating estimates by $3.1B.', sourceName: 'Bloomberg', sourceUrl: 'https://bloomberg.com/apple-q1', publishedAt: `${today}T14:30:00Z`, relevanceScore: '0.95', symbols: ['AAPL'], sentiment: 'positive' },
    { title: 'Fed Holds Rates at 4.25%, Signals Potential Cut in June', summary: 'The Federal Reserve maintained its benchmark rate. Chair Powell hinted at easing.', sourceName: 'Reuters', sourceUrl: 'https://reuters.com/fed-rates', publishedAt: `${today}T13:00:00Z`, relevanceScore: '0.92', symbols: ['BND', 'TLT'], sentiment: 'positive' },
    { title: 'NVIDIA Announces Next-Gen AI Chip Architecture at GTC 2026', summary: 'NVIDIA unveiled Blackwell Ultra, claiming 4x performance improvement.', sourceName: 'TechCrunch', sourceUrl: 'https://techcrunch.com/nvidia-gtc', publishedAt: `${today}T10:00:00Z`, relevanceScore: '0.88', symbols: ['NVDA', 'AMD'], sentiment: 'positive' },
    { title: 'Bond Market Signals Caution as Yield Curve Steepens', summary: 'The 10Y-2Y spread widened to 45bps. Analysts note potential rotation.', sourceName: 'Financial Times', sourceUrl: 'https://ft.com/yield-curve', publishedAt: `${today}T08:00:00Z`, relevanceScore: '0.75', symbols: ['BND', 'VTI'], sentiment: 'neutral' },
    { title: 'Crypto Markets Rally as Bitcoin ETF Inflows Hit $1.2B Weekly Record', summary: 'Bitcoin surged past $71,000 as institutional inflows reached records.', sourceName: 'CoinDesk', sourceUrl: 'https://coindesk.com/btc-etf', publishedAt: `${today}T16:00:00Z`, relevanceScore: '0.70', symbols: ['BTC'], sentiment: 'positive' },
    { title: 'Small-Cap Stocks Underperform as Risk Appetite Narrows', summary: 'Russell 2000 fell 0.89% as investors rotated into mega-cap safety.', sourceName: 'MarketWatch', sourceUrl: 'https://marketwatch.com/small-cap', publishedAt: `${today}T15:30:00Z`, relevanceScore: '0.60', symbols: [], sentiment: 'negative' },
  ]);

  await db.insert(sectorPerformance).values([
    { sector: 'Technology', changePct: '2.34', snapshotDate: today },
    { sector: 'Healthcare', changePct: '0.89', snapshotDate: today },
    { sector: 'Financials', changePct: '1.12', snapshotDate: today },
    { sector: 'Consumer Discretionary', changePct: '-0.45', snapshotDate: today },
    { sector: 'Industrials', changePct: '0.67', snapshotDate: today },
    { sector: 'Communication', changePct: '1.56', snapshotDate: today },
    { sector: 'Utilities', changePct: '-0.23', snapshotDate: today },
    { sector: 'Real Estate', changePct: '-0.78', snapshotDate: today },
    { sector: 'Energy', changePct: '0.34', snapshotDate: today },
    { sector: 'Consumer Staples', changePct: '0.12', snapshotDate: today },
    { sector: 'Materials', changePct: '-0.56', snapshotDate: today },
  ]);

  await db.insert(marketMovers).values([
    { symbol: 'SMCI', name: 'Super Micro Computer', price: '892.30', changePct: '12.34', volume: 45000000, moverType: 'gainer' as const, snapshotDate: today },
    { symbol: 'PLTR', name: 'Palantir Technologies', price: '24.56', changePct: '8.72', volume: 38000000, moverType: 'gainer' as const, snapshotDate: today },
    { symbol: 'MSTR', name: 'MicroStrategy', price: '1524.00', changePct: '7.23', volume: 12000000, moverType: 'gainer' as const, snapshotDate: today },
    { symbol: 'MRNA', name: 'Moderna', price: '89.45', changePct: '-6.51', volume: 22000000, moverType: 'loser' as const, snapshotDate: today },
    { symbol: 'ENPH', name: 'Enphase Energy', price: '112.30', changePct: '-5.23', volume: 8000000, moverType: 'loser' as const, snapshotDate: today },
    { symbol: 'RIVN', name: 'Rivian', price: '15.67', changePct: '-4.82', volume: 31000000, moverType: 'loser' as const, snapshotDate: today },
  ]);
  console.log(`  [8/12] Market data: ${Object.keys(DEMO_MARKET_DATA).length} quotes, snapshots, news, sectors, movers`);

  // ══════════════════════════════════════════════════════════
  // 9. Execution Intents & Orders — Demo + Alice
  // ══════════════════════════════════════════════════════════
  // Demo execution flow
  const [dEi1] = await db.insert(executionIntents).values({
    userId: demo!.id, portfolioId: dPort!.id, intentType: 'buy', symbol: 'VTI', quantity: '2',
    rationale: 'Monthly DCA — scheduled buy of $500 worth of VTI.',
    riskLevel: 'low', riskWarnings: [], status: 'approved', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  }).returning();
  await db.insert(executionIntents).values({
    userId: demo!.id, portfolioId: dPort!.id, intentType: 'buy', symbol: 'BND', quantity: '45',
    rationale: 'Rebalance bond allocation from 22% to 25%.',
    riskLevel: 'low', riskWarnings: ['Bond prices may decline if rates rise'], status: 'proposed', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  });
  await db.insert(executionIntents).values({
    userId: demo!.id, portfolioId: dPort!.id, intentType: 'sell', symbol: 'AAPL', quantity: '10',
    rationale: 'Take partial profits on AAPL (+9.7% gain). Reduce concentration.',
    riskLevel: 'medium', riskWarnings: ['AAPL earnings next week', 'Short-term capital gains tax'], status: 'proposed', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  });

  const [dOr1] = await db.insert(orderRequests).values({
    executionIntentId: dEi1!.id, portfolioId: dPort!.id, orderType: 'market', side: 'buy',
    symbol: 'VTI', quantity: '2', timeInForce: 'day',
    idempotencyKey: `seed-or-demo-${Date.now()}`, approvedBy: demo!.id, approvedAt: `${today}T09:00:00Z`,
    status: 'filled',
  }).returning();
  await db.insert(orderResults).values({
    orderRequestId: dOr1!.id, externalOrderId: 'ALPACA-ORD-78234',
    filledQuantity: '2', filledPrice: '248.15', commission: '0.00',
    status: 'filled', completedAt: `${today}T09:30:12Z`,
  });

  // Alice execution flow
  const [aEi1] = await db.insert(executionIntents).values({
    userId: alice!.id, portfolioId: aPort!.id, intentType: 'buy', symbol: 'AMD', quantity: '20',
    rationale: 'AMD Instinct MI400 announcement — strong catalyst for AI inference market.',
    riskLevel: 'medium', riskWarnings: ['Earnings in 2 weeks', 'High beta stock'], status: 'proposed', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  }).returning();
  await db.insert(executionIntents).values({
    userId: alice!.id, portfolioId: aPort!.id, intentType: 'sell', symbol: 'AMZN', quantity: '15',
    rationale: 'Trim AMZN to fund AMD position. Cloud growth decelerating.',
    riskLevel: 'low', riskWarnings: [], status: 'proposed', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  });

  // Bob execution
  await db.insert(executionIntents).values({
    userId: bob!.id, portfolioId: bPort!.id, intentType: 'buy', symbol: 'JNJ', quantity: '1',
    rationale: 'Reinvest JNJ dividend ($156.80) into additional shares.',
    riskLevel: 'low', riskWarnings: [], status: 'approved', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  });

  console.log(`  [9/12] Execution: 6 intents, 1 order, 1 fill`);

  // ══════════════════════════════════════════════════════════
  // 10. Conversations — Demo + Alice
  // ══════════════════════════════════════════════════════════
  const [dConv] = await db.insert(conversations).values({ userId: demo!.id, title: 'Portfolio Review' }).returning();
  await db.insert(conversationMessages).values([
    { conversationId: dConv!.id, role: 'user', content: 'How is my portfolio performing this week?' },
    { conversationId: dConv!.id, role: 'assistant', content: 'Your portfolio is up 2.3% this week, outperforming the S&P 500 by 0.8%. NVDA (+5.2%) and AAPL (+3.1%) were your top gainers. Bond allocation (BND) is slightly below target at 22%.' },
    { conversationId: dConv!.id, role: 'user', content: 'Should I increase my tech exposure?' },
    { conversationId: dConv!.id, role: 'assistant', content: 'Based on your moderate risk profile, your current tech allocation (35%) is already at the upper end of your Growth & Dividend Blend strategy parameters. I\'d recommend holding steady and monitoring the 40% threshold.' },
  ]);

  const [aConv] = await db.insert(conversations).values({ userId: alice!.id, title: 'AI Sector Analysis' }).returning();
  await db.insert(conversationMessages).values([
    { conversationId: aConv!.id, role: 'user', content: 'What\'s the latest on NVDA vs AMD for AI inference?' },
    { conversationId: aConv!.id, role: 'assistant', content: 'NVDA maintains ~80% market share in AI training GPUs, but AMD\'s MI400 is closing the gap in inference workloads. Your strategy has NVDA at 30% weight — consider adding AMD for diversification within the AI theme. Current RSI(14) for NVDA is 58, not yet in pullback territory.' },
  ]);

  console.log(`  [10/12] Conversations: 2 conversations`);

  // ══════════════════════════════════════════════════════════
  // 11. Notifications — per user
  // ══════════════════════════════════════════════════════════
  await db.insert(notifications).values([
    // Demo
    { userId: demo!.id, type: 'success', title: 'VTI Order Filled', description: '2 shares of VTI bought at $248.15', icon: 'check_circle' },
    { userId: demo!.id, type: 'info', title: '5 Tasks for Today', description: 'You have 3 pending tasks to review', icon: 'task_alt' },
    { userId: demo!.id, type: 'warning', title: 'Tech Concentration Warning', description: 'Tech allocation at 35%, approaching 40% threshold', icon: 'warning' },
    { userId: demo!.id, type: 'info', title: 'Market Snapshot Available', description: 'Bullish trend with low volatility. Fed holds rates.', icon: 'trending_up' },
    // Alice
    { userId: alice!.id, type: 'info', title: '3 Tasks for Today', description: 'NVDA pullback evaluation and cloud revenue comparison pending', icon: 'task_alt' },
    { userId: alice!.id, type: 'warning', title: 'High Concentration Alert', description: 'NVDA position is 29% of portfolio — above 25% max per strategy', icon: 'warning' },
    // Bob
    { userId: bob!.id, type: 'success', title: 'PG Dividend Increase', description: 'Procter & Gamble raised quarterly dividend by 3%', icon: 'payments' },
    { userId: bob!.id, type: 'info', title: 'Dividend Reinvestment Pending', description: 'JNJ dividend of $156.80 ready for reinvestment', icon: 'autorenew' },
    // Charlie
    { userId: charlie!.id, type: 'info', title: 'Welcome to IntelliInvest!', description: 'Complete your onboarding to start investing', icon: 'waving_hand' },
    // Diana
    { userId: diana!.id, type: 'warning', title: 'Rebalance Needed', description: 'Equities overweight by 3%. Monthly risk parity rebalance due.', icon: 'balance' },
    { userId: diana!.id, type: 'info', title: 'BTC Volatility Spike', description: '30-day BTC volatility at 65% — review crypto risk budget', icon: 'show_chart' },
  ]);
  console.log(`  [11/12] Notifications: 11 across 5 users`);

  // ══════════════════════════════════════════════════════════
  // 12. Audit Events
  // ══════════════════════════════════════════════════════════
  await db.insert(auditEvents).values([
    { traceId: 'seed-tr-001', actorId: demo!.id, actorType: 'user', module: 'execution', action: 'approve_intent', entityType: 'execution_intent', entityId: dEi1!.id, metadata: { symbol: 'VTI', quantity: '2' } },
    { traceId: 'seed-tr-002', actorId: 'system', actorType: 'system', module: 'execution', action: 'order_filled', entityType: 'order_request', entityId: dOr1!.id, metadata: { symbol: 'VTI', filled_price: '248.15' } },
    { traceId: 'seed-tr-003', actorId: 'ai-orchestrator', actorType: 'ai', module: 'tasks', action: 'generate_tasks', entityType: 'daily_task', entityId: 'seed', metadata: { count: allTasks.length, run_id: runId } },
    { traceId: 'seed-tr-004', actorId: alice!.id, actorType: 'user', module: 'strategy', action: 'activate_strategy', entityType: 'strategy', entityId: aStrat1!.id, metadata: { name: 'AI & Semiconductor Momentum', version: 3 } },
    { traceId: 'seed-tr-005', actorId: bob!.id, actorType: 'user', module: 'strategy', action: 'activate_strategy', entityType: 'strategy', entityId: bStrat1!.id, metadata: { name: 'Dividend Aristocrats Core', version: 2 } },
  ]);
  console.log(`  [12/12] Audit: 5 events`);

  // ── Summary ──
  console.log('\n=== Demo seed complete (Phase 2.2) ===');
  for (const u of createdUsers) {
    const acct = DEMO_ACCOUNTS.find(a => a.email === u.email)!;
    console.log(`  ${acct.displayName}: ${acct.email} / ${acct.password} [${acct.onboardingStatus}]`);
  }
  console.log(`  Total entities: ~${allTasks.length + 10 + 9 + 15 + dailyTaskValues.length + 5 + 30 + 6 + 11 + 6 + 11 + 5}+\n`);
  client.close();
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
