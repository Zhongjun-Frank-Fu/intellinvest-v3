/**
 * Task AI Fallback — generates tasks via AI when the rule engine yields nothing.
 *
 * Current phase: stub implementation (returns []).
 * Future phase: calls orchestrator.execute('task.generate.fallback') with rich context
 *   including recent reports, portfolio holdings, market data, and tactic descriptions.
 *
 * Architecture note:
 *   The rule engine (task-generator.ts) is the primary path — deterministic, fast, testable.
 *   This AI fallback only fires when the rule engine produces 0 tasks for a strategy,
 *   typically because all frequency windows are already covered or tactics lack enough
 *   specificity for template generation.
 */

import type { Container } from '../container.js';
import type { TacticInput, NewTaskSpec } from './task-generator.js';

// ─── Types ──────────────────────────────────────────

export interface AIFallbackContext {
  userId: string;
  strategyName: string;
  tactics: TacticInput[];
  existingTaskCount: number;
  today: string; // YYYY-MM-DD

  // Future: rich context for long-context AI generation
  recentReports?: Array<{ id: string; title: string; summary: string }>;
  holdings?: Array<{ asset: string; quantity: number; value: number }>;
  marketSnapshot?: Array<{ symbol: string; price: number; change_pct: number }>;
}

// ─── Implementation ─────────────────────────────────

/**
 * Generate tasks via AI when the rule engine yields nothing.
 *
 * Current: stub — returns empty array.
 * Future: will call AI orchestrator with enriched context.
 */
export async function generateTasksWithAI(
  context: AIFallbackContext,
  _container: Container,
): Promise<NewTaskSpec[]> {
  // ── Phase 1: Stub ──────────────────────────────────
  // Return empty — the orchestrator will simply skip AI-generated tasks.
  // This keeps the pipeline wired end-to-end so the AI path can be
  // activated by replacing this function body without changing callers.

  console.log(
    `[task-ai-fallback] Stub called for strategy "${context.strategyName}"` +
    ` (${context.tactics.length} tactics, ${context.existingTaskCount} existing tasks).` +
    ` AI generation not yet implemented — returning [].`,
  );

  return [];

  // ── Phase 2 (future): AI generation ────────────────
  // const { orchestrator } = _container;
  // if (!orchestrator) return [];
  //
  // const result = await orchestrator.execute({
  //   use_case: 'task.generate.fallback',
  //   input: {
  //     strategy_name: context.strategyName,
  //     tactics: context.tactics.map(t => ({
  //       title: t.title,
  //       description: t.description,
  //       action_type: t.actionType,
  //       target_asset: t.targetAsset,
  //       frequency: t.frequency,
  //     })),
  //     existing_task_count: context.existingTaskCount,
  //     recent_reports: context.recentReports ?? [],
  //     holdings: context.holdings ?? [],
  //     market_snapshot: context.marketSnapshot ?? [],
  //     date: context.today,
  //   },
  //   user_id: context.userId,
  //   trace_id: `ai-fallback-${Date.now()}`,
  // });
  //
  // // Parse AI output into NewTaskSpec[]
  // const output = result.output as { tasks?: Array<Record<string, unknown>> };
  // return (output.tasks ?? []).map(t => ({
  //   tacticId: String(t.tactic_id ?? context.tactics[0]?.id ?? 'ai-generated'),
  //   title: String(t.title ?? 'AI-generated task'),
  //   description: String(t.description ?? ''),
  //   actionType: (t.action_type ?? 'monitor') as NewTaskSpec['actionType'],
  //   targetAsset: t.target_asset ? String(t.target_asset) : undefined,
  //   targetQuantity: t.target_quantity ? String(t.target_quantity) : undefined,
  //   scheduledDate: context.today,
  //   category: (t.category ?? 'should') as NewTaskSpec['category'],
  // }));
}
