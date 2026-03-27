/**
 * Task Seed Script — inserts mock tactics, tasks, and daily_tasks for the demo user.
 *
 * Usage: npx tsx apps/api/src/seed/task-seed.ts
 *
 * Prerequisite: Demo user + "Growth & Dividend Blend" strategy must exist.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load .env (same pattern as server.ts)
for (const envPath of ['.env', '../../.env']) {
  const abs = resolve(envPath);
  if (existsSync(abs)) {
    for (const raw of readFileSync(abs, 'utf-8').split('\n')) {
      const t = raw.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq < 0) continue;
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
    break;
  }
}

import { createContainer } from '../container.js';
import { tactics } from '@intellinvest/domain/schema';
import { eq } from 'drizzle-orm';

const STRATEGY_VERSION_ID = 'fa5b7a73-faba-44f6-833f-a8a6c0d28421'; // Growth & Dividend Blend
const TODAY = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
const DEMO_USER_ID = '627670ac-299f-49cc-add3-f84868fad42e';

interface TacticSeed {
  title: string;
  description: string;
  actionType: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research';
  targetAsset?: string;
  frequency: 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly';
  priority: number;
}

interface TaskSeed {
  tacticIndex: number; // index into TACTICS array
  title: string;
  description?: string;
  actionType: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research' | 'alert';
  targetAsset?: string;
  targetQuantity?: string;
  dueDate?: string;
  category: 'must' | 'should' | 'optional';
  dailyStatus: 'pending' | 'completed' | 'skipped';
  completionNote?: string;
}

const TACTICS: TacticSeed[] = [
  {
    title: 'US Growth Equity',
    description: 'Focus on high-growth US tech and innovation stocks',
    actionType: 'buy',
    targetAsset: 'US Equities',
    frequency: 'weekly',
    priority: 1,
  },
  {
    title: 'Dividend Income',
    description: 'Build dividend income stream through ETFs and blue-chips',
    actionType: 'buy',
    targetAsset: 'Dividend ETFs',
    frequency: 'monthly',
    priority: 2,
  },
  {
    title: 'Risk Management',
    description: 'Monitor portfolio risk, set alerts, and rebalance as needed',
    actionType: 'monitor',
    targetAsset: undefined,
    frequency: 'daily',
    priority: 1,
  },
];

const TASKS: TaskSeed[] = [
  // US Growth Equity tactic
  {
    tacticIndex: 0,
    title: 'Buy NVDA shares',
    description: 'Add to NVIDIA position on recent pullback — target 10 shares at current price',
    actionType: 'buy',
    targetAsset: 'NVDA',
    targetQuantity: '10 shares',
    dueDate: TODAY,
    category: 'must',
    dailyStatus: 'pending',
  },
  {
    tacticIndex: 0,
    title: 'Monitor AAPL earnings call',
    description: 'Apple reports Q1 earnings after market close — watch for guidance changes',
    actionType: 'monitor',
    targetAsset: 'AAPL',
    category: 'should',
    dailyStatus: 'completed',
    completionNote: 'Listened to earnings call, revenue beat estimates by 3%',
  },
  {
    tacticIndex: 0,
    title: 'Research AMD valuation',
    description: 'Compare AMD P/E and growth metrics against sector average',
    actionType: 'research',
    targetAsset: 'AMD',
    category: 'optional',
    dailyStatus: 'pending',
  },
  // Dividend Income tactic
  {
    tacticIndex: 1,
    title: 'Buy SCHD ETF',
    description: 'Add $500 to Schwab dividend ETF position for income reinvestment',
    actionType: 'buy',
    targetAsset: 'SCHD',
    targetQuantity: '$500',
    dueDate: TODAY,
    category: 'must',
    dailyStatus: 'pending',
  },
  {
    tacticIndex: 1,
    title: 'Rebalance bond allocation',
    description: 'Bond allocation drifted to 18% — target is 20%. Buy BND to rebalance.',
    actionType: 'rebalance',
    targetAsset: 'BND',
    targetQuantity: '$300',
    category: 'should',
    dailyStatus: 'skipped',
    completionNote: 'Deferred to next week — waiting for rate decision',
  },
  // Risk Management tactic
  {
    tacticIndex: 2,
    title: 'Review portfolio VaR',
    description: 'Check 95% Value-at-Risk is within 2% daily tolerance',
    actionType: 'monitor',
    category: 'must',
    dailyStatus: 'completed',
    completionNote: 'VaR at 1.7% — within acceptable range',
  },
  {
    tacticIndex: 2,
    title: 'Set stop-loss on TSLA',
    description: 'Place 8% trailing stop on TSLA position to protect gains',
    actionType: 'alert',
    targetAsset: 'TSLA',
    category: 'should',
    dailyStatus: 'pending',
  },
  {
    tacticIndex: 2,
    title: 'Sell excess COIN position',
    description: 'COIN is 12% of portfolio — reduce to 5% target weight',
    actionType: 'sell',
    targetAsset: 'COIN',
    targetQuantity: '15 shares',
    category: 'optional',
    dailyStatus: 'pending',
  },
];

async function main() {
  console.log('[task-seed] Starting task seed for demo user...');
  const container = createContainer();
  const { db, dailyTaskRepo } = container;

  // 1. Check for existing tactics — skip if already seeded
  const existingTactics = await db.select().from(tactics).where(eq(tactics.strategyVersionId, STRATEGY_VERSION_ID));
  if (existingTactics.length > 0) {
    console.log(`[task-seed] Found ${existingTactics.length} existing tactics — clearing and re-seeding...`);
    // Delete daily_tasks → tasks → tactics via repo cascade
    const tacticIds = existingTactics.map(t => t.id);
    await dailyTaskRepo.deleteTasksByTacticIds(tacticIds);
    await db.delete(tactics).where(eq(tactics.strategyVersionId, STRATEGY_VERSION_ID));
  }

  // 2. Create tactics
  console.log(`[task-seed] Creating ${TACTICS.length} tactics...`);
  const tacticIds: string[] = [];
  for (const t of TACTICS) {
    const [row] = await db.insert(tactics).values({
      strategyVersionId: STRATEGY_VERSION_ID,
      title: t.title,
      description: t.description,
      actionType: t.actionType,
      targetAsset: t.targetAsset ?? null,
      frequency: t.frequency,
      priority: t.priority,
    }).returning();
    tacticIds.push(row!.id);
    console.log(`  ✓ Tactic: ${t.title} (${row!.id.slice(0, 8)}..)`);
  }

  // 3. Create tasks + daily_tasks
  console.log(`[task-seed] Creating ${TASKS.length} tasks with daily instances...`);
  let created = 0;
  for (const t of TASKS) {
    const tacticId = tacticIds[t.tacticIndex]!;
    const task = await dailyTaskRepo.createTask({
      tacticId,
      title: t.title,
      description: t.description,
      actionType: t.actionType,
      targetAsset: t.targetAsset,
      targetQuantity: t.targetQuantity,
      dueDate: t.dueDate ?? TODAY,
    });

    const dailyTask = await dailyTaskRepo.createDailyTask({
      taskId: task.id,
      scheduledDate: TODAY,
      category: t.category,
    });

    // Apply status if not pending
    if (t.dailyStatus === 'completed') {
      await dailyTaskRepo.complete(dailyTask.id, t.completionNote);
    } else if (t.dailyStatus === 'skipped') {
      await dailyTaskRepo.skip(dailyTask.id, t.completionNote);
    }

    const statusEmoji = t.dailyStatus === 'completed' ? '✅' : t.dailyStatus === 'skipped' ? '⏭️' : '⏳';
    console.log(`  ${statusEmoji} ${t.title} [${t.category}] → ${t.dailyStatus}`);
    created++;
  }

  console.log(`\n[task-seed] Done! Created ${tacticIds.length} tactics + ${created} tasks for demo user.`);
  console.log(`[task-seed] Verify: GET /v3/tasks/daily?date=${TODAY}`);
  process.exit(0);
}

main().catch(err => {
  console.error('[task-seed] Fatal:', err);
  process.exit(1);
});
