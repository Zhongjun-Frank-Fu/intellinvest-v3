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

/** Optional semantic signals to enrich tactic generation. */
export interface TacticSemanticHints {
  style_preference?: string;
  sector_focus?: string;
  time_horizon?: string;
}

/**
 * Infer semantic hints from strategy version data.
 * Used when explicit hints are not available (e.g., API-based refinement).
 */
export function inferSemanticHints(
  methodology: string,
  riskParameters: Record<string, unknown>,
  backtestConfig: Record<string, unknown> | null,
): TacticSemanticHints {
  const hints: TacticSemanticHints = {};

  // Infer style from backtest strategy type
  const strategyType = backtestConfig?.strategy_type as string | undefined;
  if (strategyType) {
    const styleMap: Record<string, string> = {
      sma_crossover: 'trend-following',
      macd: 'momentum',
      rsi: 'value/contrarian',
      bollinger: 'volatility',
      momentum: 'growth/momentum',
      mean_reversion: 'statistical/value',
      dual_thrust: 'breakout/short-term',
      turtle: 'systematic trend',
    };
    hints.style_preference = styleMap[strategyType] ?? strategyType;
  }

  // Infer time horizon from risk parameters
  const riskLevel = riskParameters.risk_level as string | undefined;
  const rebalanceFreq = riskParameters.rebalance_frequency as string | undefined;
  if (rebalanceFreq === 'daily' || rebalanceFreq === 'weekly') {
    hints.time_horizon = 'short';
  } else if (rebalanceFreq === 'quarterly') {
    hints.time_horizon = 'long';
  } else {
    hints.time_horizon = 'medium';
  }

  // Infer sector focus from methodology keywords
  const methLower = methodology.toLowerCase();
  const sectorKeywords: Record<string, string> = {
    tech: 'technology', healthcare: 'healthcare', energy: 'energy',
    financ: 'financials', consumer: 'consumer', industrial: 'industrials',
    'real estate': 'real estate', crypto: 'crypto/digital assets',
  };
  for (const [keyword, sector] of Object.entries(sectorKeywords)) {
    if (methLower.includes(keyword)) {
      hints.sector_focus = sector;
      break;
    }
  }

  return hints;
}

/**
 * Extract all ticker symbols from an asset allocation object.
 * Handles both { allocations: [{ symbols: [...] }] } and flat formats.
 */
export function extractSymbolUniverse(allocation: Record<string, unknown>): string[] {
  const symbols = new Set<string>();

  // Format: { allocations: [{ symbols: ["VTI", "SPY"], ... }] }
  const allocations = allocation.allocations as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(allocations)) {
    for (const a of allocations) {
      if (Array.isArray(a.symbols)) {
        for (const s of a.symbols) {
          if (typeof s === 'string' && s.length > 0) symbols.add(s.toUpperCase());
        }
      }
      // Also check tickers field (legacy)
      if (Array.isArray(a.tickers)) {
        for (const s of a.tickers) {
          if (typeof s === 'string' && s.length > 0) symbols.add(s.toUpperCase());
        }
      }
    }
  }

  // Also check backtest primary_ticker if present
  // (handled by caller — not duplicated here)

  return [...symbols];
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
  backtestConfig?: Record<string, unknown> | null,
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

  // Extract symbol universe from allocation + backtest config
  const symbolUniverse = extractSymbolUniverse(allocation);
  if (backtestConfig?.primary_ticker) {
    const pt = String(backtestConfig.primary_ticker).toUpperCase();
    if (!symbolUniverse.includes(pt)) symbolUniverse.unshift(pt);
  }

  const tacticResult = await orchestrator.execute({
    use_case: 'tactic.generate',
    input: {
      strategy: strategyDesc,
      asset_allocation: JSON.stringify(allocation),
      risk_parameters: JSON.stringify(riskParameters),
      constraints: JSON.stringify(constraints ?? {}),
      backtest_config: JSON.stringify(backtestConfig ?? {}),
      symbol_universe: symbolUniverse.length > 0
        ? symbolUniverse.join(', ')
        : 'No specific symbols — use major ETFs (VTI, BND, VXUS)',
    },
    user_id: userId,
    trace_id: traceId,
  });

  // Parse AI output — expect array of tactic objects
  const tacticItems = Array.isArray(tacticResult.output)
    ? (tacticResult.output as Array<Record<string, unknown>>)
    : ((tacticResult.output as Record<string, unknown>)?.tactics as Array<Record<string, unknown>> ?? []);

  // Save tactics to DB (now includes parameters field)
  const savedTactics = await tacticRepo.createMany(
    tacticItems.map((t) => ({
      strategyVersionId: versionId,
      title: String(t.title ?? 'Untitled'),
      description: String(t.description ?? ''),
      actionType: (t.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research') ?? 'monitor',
      targetAsset: t.target_asset ? String(t.target_asset) : undefined,
      frequency: (t.frequency as 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly') ?? 'weekly',
      priority: typeof t.priority === 'number' ? t.priority : 3,
      parameters: t.parameters != null && typeof t.parameters === 'object' ? t.parameters as Record<string, unknown> : undefined,
      aiRunId: tacticResult.ai_run_id,
    })),
  );

  return {
    tactics: savedTactics as unknown as Array<Record<string, unknown>>,
    ai_run_id: tacticResult.ai_run_id,
  };
}
