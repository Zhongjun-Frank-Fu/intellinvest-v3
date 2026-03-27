/**
 * Tactic Generation Service — reusable tactic creation for strategy versions.
 *
 * Extracted from the inline logic in POST /strategies/:id/generate-tasks.
 * Used by both manual generate-tasks and auto-generation after refinement.
 */
import type { Container } from '../container.js';

export interface TacticGenerationResult {
  tactics: Array<Record<string, unknown>>;
  ai_run_id?: string;
}

/** Optional semantic signals to enrich tactic generation (Phase 2). */
export interface TacticSemanticHints {
  style_preference?: string;
  sector_focus?: string;
  time_horizon?: string;
}

/**
 * Generate tactics for a specific strategy version using AI.
 *
 * Calls the `tactic.generate` use case, parses output, and persists to DB.
 * Returns the saved tactics. Throws on failure (caller decides how to handle).
 */
export async function generateTacticsForVersion(
  strategyName: string,
  versionId: string,
  allocation: Record<string, unknown>,
  riskParameters: Record<string, unknown>,
  constraints: Record<string, unknown> | null,
  userId: string,
  traceId: string,
  container: Container,
  semanticHints?: TacticSemanticHints,
): Promise<TacticGenerationResult> {
  const { orchestrator, tacticRepo } = container;

  if (!orchestrator) {
    throw new Error('AI provider not configured');
  }

  // Build enriched strategy description with semantic hints
  let strategyDesc = strategyName;
  if (semanticHints) {
    const parts: string[] = [];
    if (semanticHints.style_preference) parts.push(`style: ${semanticHints.style_preference}`);
    if (semanticHints.sector_focus) parts.push(`sector focus: ${semanticHints.sector_focus}`);
    if (semanticHints.time_horizon) parts.push(`horizon: ${semanticHints.time_horizon}`);
    if (parts.length > 0) strategyDesc += ` [${parts.join(', ')}]`;
  }

  const tacticResult = await orchestrator.execute({
    use_case: 'tactic.generate',
    input: {
      strategy: strategyDesc,
      asset_allocation: JSON.stringify(allocation),
      risk_parameters: JSON.stringify(riskParameters),
      constraints: JSON.stringify(constraints ?? {}),
    },
    user_id: userId,
    trace_id: traceId,
  });

  // Parse AI output — expect array of tactic objects
  const tacticItems = Array.isArray(tacticResult.output)
    ? (tacticResult.output as Array<Record<string, unknown>>)
    : ((tacticResult.output as Record<string, unknown>)?.tactics as Array<Record<string, unknown>> ?? []);

  // Save tactics to DB
  const savedTactics = await tacticRepo.createMany(
    tacticItems.map((t) => ({
      strategyVersionId: versionId,
      title: String(t.title ?? 'Untitled'),
      description: String(t.description ?? ''),
      actionType: (t.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research') ?? 'monitor',
      targetAsset: t.target_asset ? String(t.target_asset) : undefined,
      frequency: (t.frequency as 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly') ?? 'weekly',
      priority: typeof t.priority === 'number' ? t.priority : 3,
      aiRunId: tacticResult.ai_run_id,
    })),
  );

  return {
    tactics: savedTactics as unknown as Array<Record<string, unknown>>,
    ai_run_id: tacticResult.ai_run_id,
  };
}
