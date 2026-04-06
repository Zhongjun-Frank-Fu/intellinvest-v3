/**
 * UserDataResolver (UD) — Resolves user-owned data for card rendering.
 *
 * Maps intents to data domains (strategy, task, goal, portfolio, tactic),
 * queries via existing Repository layer, and dynamically selects list vs detail
 * card_type based on result count (UserDataProbe pattern).
 *
 * FEAT-15 · CP-04
 */

import type { ICardResolver, ResolverContext, ResolverResult, ResolverPartialUpdate } from './base-resolver.js';
import { UD_DEFAULT_PAGE_LIMIT } from '@intellinvest/config';
import type { ResolverType } from '@intellinvest/config';

// ─── UD Card Types ─────────────────────────────────────────────────────────

/** All card_types this resolver can handle */
const UD_CARD_TYPES = new Set([
  // Core data cards
  'strategy_report',
  'task_plan', 'task_today',
  'goal_progress',
  'portfolio_review',
  // Goal lifecycle
  'goal_list', 'goal_created', 'goal_updated', 'goal_advice',
  // Task lifecycle
  'task_generated', 'task_completed', 'task_summary',
  // Tactic
  'tactic_list', 'tactic_detail',
  // Report
  'report_list', 'report_generated', 'report_comparison',
  // Step 2: Split from portfolio_review (allocation-specific view)
  'allocation_review',
]);

// ─── Data Domain Mapping ────────────────────────────────────────────────────

type DataDomain = 'strategy' | 'task' | 'tactic' | 'goal' | 'portfolio' | 'report';

interface DataScope {
  domain: DataDomain;
  mode: 'list' | 'detail';
  id_from?: 'entity' | 'param';
  parent_from?: string;
  filters?: Record<string, unknown>;
  sort?: { field: string; order: 'asc' | 'desc' };
  limit?: number;
}

const INTENT_DATA_SCOPE: Record<string, DataScope> = {
  'list-strategies':    { domain: 'strategy',  mode: 'list' },
  'view-strategy':      { domain: 'strategy',  mode: 'detail', id_from: 'entity' },
  'list-tasks':         { domain: 'task',      mode: 'list', filters: { status: 'active' } },
  'today-tasks':        { domain: 'task',      mode: 'list', filters: { due: 'today' } },
  'generate-tasks':     { domain: 'task',      mode: 'list' },
  'task-summary':       { domain: 'task',      mode: 'list' },
  'show-tactics':       { domain: 'tactic',    mode: 'list', parent_from: 'strategy_id' },
  'tactic-list':        { domain: 'tactic',    mode: 'list', parent_from: 'strategy_id' },
  'tactic-detail':      { domain: 'tactic',    mode: 'detail', id_from: 'entity' },
  'goal-progress':      { domain: 'goal',      mode: 'detail', id_from: 'entity' },
  'goal-list':          { domain: 'goal',      mode: 'list' },
  'goal-advice':        { domain: 'goal',      mode: 'detail', id_from: 'entity' },
  'list-goals':         { domain: 'goal',      mode: 'list' },
  'portfolio-review':   { domain: 'portfolio', mode: 'detail', id_from: 'entity' },
  'portfolio-overview': { domain: 'portfolio', mode: 'list' },
  'allocation-review':  { domain: 'portfolio', mode: 'detail', id_from: 'entity' },
  'report-list':        { domain: 'report',    mode: 'list' },
  'report-comparison':  { domain: 'report',    mode: 'detail', id_from: 'entity' },
  'generate-report':    { domain: 'report',    mode: 'list' },
};

/** Card type mapping: domain + mode → card_type */
const CARD_TYPE_MAP: Record<string, { list: string; detail: string; confirm?: string; summary?: string }> = {
  strategy:  { list: 'strategy_report',   detail: 'strategy_report' },
  task:      { list: 'task_plan',         detail: 'task_today',       confirm: 'task_completed', summary: 'task_summary' },
  tactic:    { list: 'tactic_list',       detail: 'tactic_detail' },
  goal:      { list: 'goal_list',         detail: 'goal_progress',   confirm: 'goal_created' },
  portfolio: { list: 'portfolio_review',  detail: 'allocation_review' },
  report:    { list: 'report_list',       detail: 'report_comparison', confirm: 'report_generated' },
};

// ─── UserDataResolver ───────────────────────────────────────────────────────

export class UserDataResolver implements ICardResolver {
  readonly type: ResolverType = 'UD';

  canResolve(card_type: string): boolean {
    return UD_CARD_TYPES.has(card_type);
  }

  async resolve(ctx: ResolverContext): Promise<ResolverResult> {
    const scope = INTENT_DATA_SCOPE[ctx.intent];
    if (!scope) {
      return { card_type: 'error', data: { message: `No data scope for intent: ${ctx.intent}` } };
    }

    const { container, user_id } = ctx;
    const probe = await this.probe(scope, ctx);

    return {
      card_type: probe.resolved_card_type,
      data: {
        domain: probe.domain,
        count: probe.count,
        items: probe.data,
      },
      metadata: { data_source: 'live' },
    };
  }

  /**
   * Streaming resolution — yields progress → partial → complete.
   * DB queries are fast, but list results benefit from progressive rendering.
   */
  async *resolveStreaming(ctx: ResolverContext): AsyncIterable<ResolverPartialUpdate> {
    yield { phase: 'progress', progress: 0.2, message: 'Querying user data...' };

    const result = await this.resolve(ctx);

    yield { phase: 'progress', progress: 0.8, message: 'Formatting results...' };
    yield { phase: 'complete', result };
  }

  // ─── UserDataProbe — query + determine card_type ─────────────────────

  private async probe(scope: DataScope, ctx: ResolverContext): Promise<ProbeResult> {
    const { container, user_id } = ctx;
    const mapping = CARD_TYPE_MAP[scope.domain] ?? { list: 'error', detail: 'error' };

    // Extract entity ID for detail mode
    let entityId: string | undefined;
    if (scope.mode === 'detail' && scope.id_from === 'entity') {
      entityId = ctx.entities.find(e => e.type === 'id' || e.type === `${scope.domain}_id`)?.value;
    }

    let data: unknown[] = [];

    switch (scope.domain) {
      case 'strategy': {
        if (scope.mode === 'detail' && entityId) {
          const item = await container.strategyRepo.findById(entityId);
          data = item ? [item] : [];
        } else {
          data = await container.strategyRepo.findByUserId(user_id, UD_DEFAULT_PAGE_LIMIT, 0);
        }
        break;
      }
      case 'task': {
        const today = new Date().toISOString().split('T')[0]!;
        if (scope.filters?.due === 'today') {
          data = await container.dailyTaskRepo.findPendingByDateAndUser(user_id, today);
        } else {
          data = await container.dailyTaskRepo.findByDateAndUser(user_id, today, UD_DEFAULT_PAGE_LIMIT, 0);
        }
        break;
      }
      case 'goal': {
        if (scope.mode === 'detail' && entityId) {
          const item = await container.goalRepo.findById(entityId);
          data = item ? [item] : [];
        } else {
          data = await container.goalRepo.findByUserId(user_id, UD_DEFAULT_PAGE_LIMIT, 0);
        }
        break;
      }
      case 'portfolio': {
        if (scope.mode === 'detail' && entityId) {
          const item = await container.portfolioRepo.findById(entityId);
          data = item ? [item] : [];
        } else {
          data = await container.portfolioRepo.findByUserId(user_id, UD_DEFAULT_PAGE_LIMIT, 0);
        }
        break;
      }
      case 'tactic': {
        const strategyId = ctx.entities.find(e => e.type === 'strategy_id')?.value;
        if (strategyId) {
          data = await container.tacticRepo.findByStrategyId(strategyId);
        }
        break;
      }
      case 'report': {
        if (scope.mode === 'detail' && entityId) {
          const item = await container.reportRepo.findById(entityId);
          data = item ? [item] : [];
        } else {
          data = await container.reportRepo.findByUserId(user_id, UD_DEFAULT_PAGE_LIMIT, 0);
        }
        break;
      }
    }

    // Dynamic card_type: if list mode but only 1 result → auto-detail
    const count = data.length;
    let resolvedCardType: string;
    if (scope.mode === 'detail' || (scope.mode === 'list' && count === 1)) {
      resolvedCardType = mapping.detail;
    } else {
      resolvedCardType = mapping.list;
    }

    return { domain: scope.domain, count, resolved_card_type: resolvedCardType, data };
  }
}

interface ProbeResult {
  domain: DataDomain;
  count: number;
  resolved_card_type: string;
  data: unknown[];
}
