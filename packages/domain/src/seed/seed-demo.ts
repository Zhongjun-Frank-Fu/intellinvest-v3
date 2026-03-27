/**
 * Comprehensive demo seed script — Phase 2.1 (Data Architecture v0.2)
 *
 * Seeds the database with all entities that previously lived in
 * apps/web/src/lib/mock-data.ts. After running this seed, both
 * Production and Demo frontend tracks fetch from the same API.
 *
 * Usage: pnpm seed:demo
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from '../schema/index.js';
import { users } from '../schema/users.js';
import { userGoals, strategies, strategyVersions } from '../schema/strategies.js';
import { tactics } from '../schema/tactics.js';
import { tasks } from '../schema/tasks.js';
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

// Demo accounts — must match AuthForm.tsx DEMO_ACCOUNTS
const DEMO_ACCOUNTS = [
  { email: 'demo@intellinvest.dev', password: 'DemoUser2026!secure', displayName: 'Demo User', onboardingStatus: 'completed' as const },
  { email: 'alice@demo.intellinvest.dev', password: 'AliceDemo2026!', displayName: 'Alice Chen', onboardingStatus: 'pending' as const },
  { email: 'bob@demo.intellinvest.dev', password: 'BobDemo2026!', displayName: 'Bob Martinez', onboardingStatus: 'pending' as const },
  { email: 'charlie@demo.intellinvest.dev', password: 'CharlieDemo2026!', displayName: 'Charlie Wang', onboardingStatus: 'pending' as const },
  { email: 'diana@demo.intellinvest.dev', password: 'DianaDemo2026!', displayName: 'Diana Kim', onboardingStatus: 'pending' as const },
  { email: 'evan@demo.intellinvest.dev', password: 'EvanDemo2026!', displayName: 'Evan Taylor', onboardingStatus: 'pending' as const },
];

async function seedDemo() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });

  console.log('=== IntelliInvest Demo Seed ===\n');

  // ── 1. Demo Users (all 6 accounts with real password hashes) ──
  const createdUsers: Array<{ id: string; email: string }> = [];
  for (const account of DEMO_ACCOUNTS) {
    const hash = await hashPassword(account.password);
    const [user] = await db
      .insert(users)
      .values({
        email: account.email,
        passwordHash: hash,
        displayName: account.displayName,
        status: 'active',
        onboardingStatus: account.onboardingStatus,
      })
      .returning();
    createdUsers.push({ id: user!.id, email: user!.email });
  }
  const demoUser = createdUsers[0]!;
  const userId = demoUser.id;
  console.log(`  [1/12] Users: ${createdUsers.length} demo accounts created`);

  // ── 2. Goals ──
  const [goal1] = await db
    .insert(userGoals)
    .values({
      userId,
      title: 'Retirement Fund',
      description: 'Build a diversified retirement portfolio for long-term growth',
      targetAmount: '500000',
      targetDate: '2045-01-01',
      priority: 1,
      status: 'active',
    })
    .returning();
  const [goal2] = await db
    .insert(userGoals)
    .values({
      userId,
      title: 'Emergency Fund',
      description: '6 months of living expenses in liquid assets',
      targetAmount: '30000',
      targetDate: '2026-12-31',
      priority: 2,
      status: 'active',
    })
    .returning();
  console.log(`  [2/12] Goals: ${goal1!.title}, ${goal2!.title}`);

  // ── 3. Strategies ──
  const [strat1] = await db
    .insert(strategies)
    .values({ userId, goalId: goal1!.id, name: 'Growth & Dividend Blend', currentVersion: 2, status: 'active' })
    .returning();
  const [strat2] = await db
    .insert(strategies)
    .values({ userId, goalId: goal1!.id, name: 'Tech Innovation Focus', currentVersion: 1, status: 'draft' })
    .returning();
  const [strat3] = await db
    .insert(strategies)
    .values({ userId, goalId: goal2!.id, name: 'Conservative Income', currentVersion: 1, status: 'active' })
    .returning();
  await db
    .insert(strategies)
    .values({ userId, goalId: goal1!.id, name: 'Global Macro Allocation', currentVersion: 1, status: 'paused' });
  console.log(`  [3/12] Strategies: 4 created`);

  // ── 4. Strategy Versions ──
  const [sv1] = await db
    .insert(strategyVersions)
    .values({
      strategyId: strat1!.id,
      version: 2,
      methodology: 'Diversified growth with dividend reinvestment',
      assetAllocation: { stocks: 60, bonds: 25, crypto: 5, cash: 10 },
      riskParameters: { maxDrawdown: 20, rebalanceThreshold: 5 },
      rationale: 'Balanced approach combining growth and income',
    })
    .returning();
  const [sv2] = await db
    .insert(strategyVersions)
    .values({
      strategyId: strat2!.id,
      version: 1,
      methodology: 'Concentrated tech innovation plays',
      assetAllocation: { techStocks: 70, growthETFs: 20, cash: 10 },
      riskParameters: { maxDrawdown: 30, stopLoss: 15 },
      rationale: 'High conviction bets on AI and cloud computing',
    })
    .returning();
  const [sv3] = await db
    .insert(strategyVersions)
    .values({
      strategyId: strat3!.id,
      version: 1,
      methodology: 'Conservative income generation',
      assetAllocation: { bonds: 50, dividendStocks: 35, cash: 15 },
      riskParameters: { maxDrawdown: 10, minYield: 3 },
      rationale: 'Stable income with capital preservation',
    })
    .returning();
  console.log(`  [4/12] StrategyVersions: 3 created`);

  // ── 5. Tactics ──
  const [tac1] = await db.insert(tactics).values({ strategyVersionId: sv1!.id, title: 'Monthly DCA into US equities', description: 'Dollar-cost average $500/month into VTI.', actionType: 'buy', targetAsset: 'VTI', frequency: 'monthly', priority: 1, status: 'active', parameters: { amount: 500, asset: 'VTI' } }).returning();
  const [tac2] = await db.insert(tactics).values({ strategyVersionId: sv1!.id, title: 'Rebalance bond allocation quarterly', description: 'Maintain 25% bond allocation by rebalancing BND.', actionType: 'rebalance', targetAsset: 'BND', frequency: 'quarterly', priority: 2, status: 'active', parameters: { target_pct: 25, asset: 'BND' } }).returning();
  const [tac3] = await db.insert(tactics).values({ strategyVersionId: sv1!.id, title: 'Monitor tech sector exposure', description: 'Track AAPL+NVDA+MSFT weight, alert if >40%.', actionType: 'monitor', targetAsset: null, frequency: 'weekly', priority: 3, status: 'active', parameters: { max_pct: 40 } }).returning();
  await db.insert(tactics).values({ strategyVersionId: sv3!.id, title: 'Research high-yield dividend stocks', description: 'Identify dividend aristocrats with yield >3%.', actionType: 'research', targetAsset: null, frequency: 'monthly', priority: 1, status: 'active', parameters: { min_yield: 3, max_payout: 60 } });
  await db.insert(tactics).values({ strategyVersionId: sv2!.id, title: 'Sell underperforming tech holdings', description: 'Exit positions >15% below cost basis within 90 days.', actionType: 'sell', targetAsset: null, frequency: 'daily', priority: 1, status: 'paused', parameters: { loss_threshold: -15, holding_period: 90 } });
  console.log(`  [5/12] Tactics: 5 created`);

  // ── 6. Tasks ──
  const today = new Date().toISOString().slice(0, 10);
  await db.insert(tasks).values([
    { tacticId: tac1!.id, title: 'Review AAPL Q1 earnings report', description: 'Apple reports Q1 earnings. Review results and assess impact.', actionType: 'research', targetAsset: 'AAPL', dueDate: today, status: 'pending' },
    { tacticId: tac2!.id, title: 'Rebalance bond allocation to 25%', description: 'Current bond allocation is 22%. Buy BND to reach 25%.', actionType: 'rebalance', targetAsset: 'BND', targetQuantity: '45', dueDate: today, status: 'pending' },
    { tacticId: tac3!.id, title: 'Set stop-loss for NVDA position', description: 'Place trailing stop-loss at 8% below current price.', actionType: 'monitor', targetAsset: 'NVDA', dueDate: today, status: 'pending' },
    { tacticId: tac1!.id, title: 'Buy VTI shares (monthly DCA)', description: 'Monthly dollar-cost averaging: purchase $500 of VTI.', actionType: 'buy', targetAsset: 'VTI', targetQuantity: '2', dueDate: today, status: 'completed' },
    { tacticId: tac2!.id, title: 'Check Fed interest rate decision impact', description: 'FOMC meeting results released. Review bond market impact.', actionType: 'research', dueDate: today, status: 'skipped' },
  ]);
  console.log(`  [6/12] Tasks: 5 created`);

  // ── 7. Portfolio & Positions ──
  const [port] = await db
    .insert(portfolios)
    .values({ userId, name: 'Main Portfolio', portfolioType: 'paper', baseCurrency: 'USD', status: 'active' })
    .returning();
  const portId = port!.id;

  await db.insert(positions).values([
    { portfolioId: portId, symbol: 'VTI', assetType: 'etf', quantity: '120', costBasis: '225.50', currentPrice: '248.30', marketValue: '29796.00', unrealizedPnl: '2736.00' },
    { portfolioId: portId, symbol: 'AAPL', assetType: 'stock', quantity: '50', costBasis: '178.20', currentPrice: '195.40', marketValue: '9770.00', unrealizedPnl: '860.00' },
    { portfolioId: portId, symbol: 'NVDA', assetType: 'stock', quantity: '15', costBasis: '680.00', currentPrice: '875.20', marketValue: '13128.00', unrealizedPnl: '2928.00' },
    { portfolioId: portId, symbol: 'BND', assetType: 'etf', quantity: '200', costBasis: '72.80', currentPrice: '73.50', marketValue: '14700.00', unrealizedPnl: '140.00' },
    { portfolioId: portId, symbol: 'MSFT', assetType: 'stock', quantity: '25', costBasis: '380.00', currentPrice: '412.60', marketValue: '10315.00', unrealizedPnl: '815.00' },
    { portfolioId: portId, symbol: 'BTC', assetType: 'crypto', quantity: '0.15', costBasis: '62000.00', currentPrice: '71500.00', marketValue: '10725.00', unrealizedPnl: '1425.00' },
  ]);
  console.log(`  [7/12] Portfolio: ${port!.name} with 6 positions`);

  // ── 8. Market Data ──
  // Stock quotes from DEMO_MARKET_DATA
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

  // Market snapshots
  await db.insert(marketSnapshots).values({
    snapshotDate: today,
    snapshotTime: '16:00:00',
    indices: {
      'S&P 500': { value: 5842.31, change: '+0.78%' },
      'NASDAQ': { value: 18924.56, change: '+1.12%' },
      'Dow Jones': { value: 42156.78, change: '+0.45%' },
      'Russell 2000': { value: 2156.34, change: '-0.23%' },
      'VIX': { value: 16.8, change: '-4.2%' },
    },
    trendBias: 'bullish',
    volatilityRegime: 'normal',
    keyDrivers: ['Tech earnings beat expectations', 'Fed holds rates steady', 'Strong jobs data'],
    source: 'seed',
  });

  // Sentiment
  await db.insert(sentimentSnapshots).values({
    snapshotDate: today,
    sentimentRegime: 'greed',
    fearGreedIndex: 72,
    confidence: '0.85',
    dataSources: ['CNN Fear & Greed', 'VIX', 'Put/Call Ratio', 'Social Media Sentiment'],
  });

  // News
  await db.insert(newsItems).values([
    { title: 'Apple Reports Record Q1 Revenue, Services Growth Accelerates', summary: 'Apple posted quarterly revenue of $124.3B, beating estimates by $3.1B.', sourceName: 'Bloomberg', sourceUrl: 'https://bloomberg.com/apple-q1', publishedAt: `${today}T14:30:00Z`, relevanceScore: '0.95', symbols: ['AAPL'], sentiment: 'positive' },
    { title: 'Fed Holds Rates at 4.25%, Signals Potential Cut in June', summary: 'The Federal Reserve maintained its benchmark rate. Chair Powell hinted at easing.', sourceName: 'Reuters', sourceUrl: 'https://reuters.com/fed-rates', publishedAt: `${today}T13:00:00Z`, relevanceScore: '0.92', symbols: ['BND', 'TLT'], sentiment: 'positive' },
    { title: 'NVIDIA Announces Next-Gen AI Chip Architecture at GTC 2026', summary: 'NVIDIA unveiled Blackwell Ultra, claiming 4x performance improvement.', sourceName: 'TechCrunch', sourceUrl: 'https://techcrunch.com/nvidia-gtc', publishedAt: `${today}T10:00:00Z`, relevanceScore: '0.88', symbols: ['NVDA', 'AMD'], sentiment: 'positive' },
    { title: 'Bond Market Signals Caution as Yield Curve Steepens', summary: 'The 10Y-2Y spread widened to 45bps. Analysts note potential rotation.', sourceName: 'Financial Times', sourceUrl: 'https://ft.com/yield-curve', publishedAt: `${today}T08:00:00Z`, relevanceScore: '0.75', symbols: ['BND', 'VTI'], sentiment: 'neutral' },
    { title: 'Crypto Markets Rally as Bitcoin ETF Inflows Hit $1.2B Weekly Record', summary: 'Bitcoin surged past $71,000 as institutional inflows reached records.', sourceName: 'CoinDesk', sourceUrl: 'https://coindesk.com/btc-etf', publishedAt: `${today}T16:00:00Z`, relevanceScore: '0.70', symbols: ['BTC'], sentiment: 'positive' },
    { title: 'Small-Cap Stocks Underperform as Risk Appetite Narrows', summary: 'Russell 2000 fell 0.89% as investors rotated into mega-cap safety.', sourceName: 'MarketWatch', sourceUrl: 'https://marketwatch.com/small-cap', publishedAt: `${today}T15:30:00Z`, relevanceScore: '0.60', symbols: [], sentiment: 'negative' },
  ]);

  // Sector performance
  const sectors = [
    { sector: 'Technology', changePct: '2.34' },
    { sector: 'Healthcare', changePct: '0.89' },
    { sector: 'Financials', changePct: '1.12' },
    { sector: 'Consumer Discretionary', changePct: '-0.45' },
    { sector: 'Industrials', changePct: '0.67' },
    { sector: 'Communication', changePct: '1.56' },
    { sector: 'Utilities', changePct: '-0.23' },
    { sector: 'Real Estate', changePct: '-0.78' },
    { sector: 'Energy', changePct: '0.34' },
    { sector: 'Consumer Staples', changePct: '0.12' },
    { sector: 'Materials', changePct: '-0.56' },
  ];
  await db.insert(sectorPerformance).values(sectors.map((s) => ({ ...s, snapshotDate: today })));

  // Market movers
  await db.insert(marketMovers).values([
    { symbol: 'SMCI', name: 'Super Micro Computer', price: '892.30', changePct: '12.34', volume: 45000000, moverType: 'gainer' as const, snapshotDate: today },
    { symbol: 'PLTR', name: 'Palantir Technologies', price: '24.56', changePct: '8.72', volume: 38000000, moverType: 'gainer' as const, snapshotDate: today },
    { symbol: 'MSTR', name: 'MicroStrategy', price: '1524.00', changePct: '7.23', volume: 12000000, moverType: 'gainer' as const, snapshotDate: today },
    { symbol: 'MRNA', name: 'Moderna', price: '89.45', changePct: '-6.51', volume: 22000000, moverType: 'loser' as const, snapshotDate: today },
    { symbol: 'ENPH', name: 'Enphase Energy', price: '112.30', changePct: '-5.23', volume: 8000000, moverType: 'loser' as const, snapshotDate: today },
    { symbol: 'RIVN', name: 'Rivian', price: '15.67', changePct: '-4.82', volume: 31000000, moverType: 'loser' as const, snapshotDate: today },
  ]);
  console.log(`  [8/12] Market data: ${Object.keys(DEMO_MARKET_DATA).length} quotes, 1 snapshot, 6 news, 11 sectors, 6 movers`);

  // ── 9. Execution Intents & Orders ──
  const [ei1] = await db.insert(executionIntents).values({
    userId, portfolioId: portId, intentType: 'buy', symbol: 'VTI', quantity: '2',
    rationale: 'Monthly DCA — scheduled buy of $500 worth of VTI.',
    riskLevel: 'low', riskWarnings: [], status: 'approved', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  }).returning();
  await db.insert(executionIntents).values({
    userId, portfolioId: portId, intentType: 'buy', symbol: 'BND', quantity: '45',
    rationale: 'Rebalance bond allocation from 22% to 25%.',
    riskLevel: 'low', riskWarnings: ['Bond prices may decline if rates rise'], status: 'proposed', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  });
  await db.insert(executionIntents).values({
    userId, portfolioId: portId, intentType: 'sell', symbol: 'AAPL', quantity: '10',
    rationale: 'Take partial profits on AAPL (+9.7% gain). Reduce concentration.',
    riskLevel: 'medium', riskWarnings: ['AAPL earnings next week', 'Short-term capital gains tax'], status: 'proposed', proposedBy: 'ai',
    expiresAt: `${today}T23:59:59Z`,
  });

  const [or1] = await db.insert(orderRequests).values({
    executionIntentId: ei1!.id, portfolioId: portId, orderType: 'market', side: 'buy',
    symbol: 'VTI', quantity: '2', timeInForce: 'day',
    idempotencyKey: `seed-or-${Date.now()}`, approvedBy: userId, approvedAt: `${today}T09:00:00Z`,
    status: 'filled',
  }).returning();

  await db.insert(orderResults).values({
    orderRequestId: or1!.id, externalOrderId: 'ALPACA-ORD-78234',
    filledQuantity: '2', filledPrice: '248.15', commission: '0.00',
    status: 'filled', completedAt: `${today}T09:30:12Z`,
  });
  console.log(`  [9/12] Execution: 3 intents, 1 order, 1 fill`);

  // ── 10. Conversations ──
  const [conv] = await db
    .insert(conversations)
    .values({ userId, title: 'Portfolio Review' })
    .returning();
  await db.insert(conversationMessages).values([
    { conversationId: conv!.id, role: 'user', content: 'How is my portfolio performing this week?' },
    { conversationId: conv!.id, role: 'assistant', content: 'Your portfolio is up 2.3% this week, outperforming the S&P 500 by 0.8%. NVDA (+5.2%) and AAPL (+3.1%) were your top gainers. Bond allocation (BND) is slightly below target at 22%.' },
    { conversationId: conv!.id, role: 'user', content: 'Should I increase my tech exposure?' },
    { conversationId: conv!.id, role: 'assistant', content: 'Based on your moderate risk profile, your current tech allocation (35%) is already at the upper end. I\'d recommend holding steady.' },
  ]);
  console.log(`  [10/12] Conversations: 1 with 4 messages`);

  // ── 11. Notifications ──
  await db.insert(notifications).values([
    { userId, type: 'success', title: 'VTI Order Filled', description: '2 shares of VTI bought at $248.15', icon: 'check_circle' },
    { userId, type: 'info', title: '5 Tasks for Today', description: 'You have 3 pending tasks to review', icon: 'task_alt' },
    { userId, type: 'warning', title: 'Tech Concentration Warning', description: 'Tech allocation at 35%, approaching 40% threshold', icon: 'warning' },
    { userId, type: 'info', title: 'Market Snapshot Available', description: 'Bullish trend with low volatility. Fed holds rates.', icon: 'trending_up' },
  ]);
  console.log(`  [11/12] Notifications: 4 created`);

  // ── 12. Audit Events ──
  await db.insert(auditEvents).values([
    { traceId: 'seed-tr-001', actorId: userId, actorType: 'user', module: 'execution', action: 'approve_intent', entityType: 'execution_intent', entityId: ei1!.id, metadata: { symbol: 'VTI', quantity: '2' } },
    { traceId: 'seed-tr-002', actorId: 'system', actorType: 'system', module: 'execution', action: 'order_filled', entityType: 'order_request', entityId: or1!.id, metadata: { symbol: 'VTI', filled_price: '248.15' } },
    { traceId: 'seed-tr-003', actorId: 'ai-orchestrator', actorType: 'ai', module: 'tasks', action: 'generate_tasks', entityType: 'daily_task', entityId: 'seed', metadata: { count: 5, strategy: 'Growth & Dividend Blend' } },
  ]);
  console.log(`  [12/12] Audit: 3 events`);

  console.log('\n=== Demo seed complete ===');
  for (const u of createdUsers) {
    const acct = DEMO_ACCOUNTS.find(a => a.email === u.email)!;
    console.log(`  ${acct.displayName}: ${acct.email} / ${acct.password}`);
  }
  console.log(`  Total entities: ~70+\n`);
  client.close();
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
