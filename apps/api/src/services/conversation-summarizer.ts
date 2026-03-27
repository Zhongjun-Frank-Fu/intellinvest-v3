/**
 * Conversation Summarizer — Structured Conversation Summary (Proposal D).
 *
 * Maintains a rolling structured summary instead of passing raw message history.
 * The summary is incrementally updated after each turn, providing a token-efficient
 * way to give AI context about the conversation so far.
 *
 * Strategy:
 *   - Keep last 3 raw messages (short-term precise context)
 *   - Replace older messages with structured summary (long-term structured context)
 *   - Summary is updated rule-based (zero AI tokens) from enriched context + state
 *   - Summary stored in SessionState (persisted with session)
 */

import type { SessionState, FocusEntry } from '../modules/chat/hsm/types.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface DiscussedEntity {
  /** Entity identifier (ticker symbol or sector code) */
  entity: string;
  /** Entity type */
  entity_type: 'ticker' | 'sector';
  /** Key conclusions or observations about this entity */
  conclusions: string[];
  /** Last turn when this entity was mentioned */
  last_mentioned_turn: number;
}

export interface SessionPreferences {
  risk_attitude?: string;
  time_horizon?: string;
  focus_areas?: string[];
}

export interface ConversationSummary {
  /** Main thread topic of the current conversation */
  main_topic: string;
  /** Discussed entities and conclusions */
  discussed_entities: DiscussedEntity[];
  /** Preferences expressed by user during this session */
  session_preferences: SessionPreferences;
  /** Completed actions (strategy generated, report created, etc.) */
  completed_actions: string[];
  /** Pending follow-up items */
  pending_follow_ups: string[];
  /** Turn count when last updated */
  last_updated_turn: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────

/** Max discussed entities to keep in summary */
const MAX_ENTITIES = 10;
/** Max completed actions to track */
const MAX_COMPLETED_ACTIONS = 8;
/** Max pending follow-ups */
const MAX_PENDING_FOLLOW_UPS = 5;
/** Number of recent raw messages to keep alongside summary */
export const RECENT_RAW_MESSAGE_COUNT = 3;

// ─── Summary Creation ───────────────────────────────────────────────────────

export function createEmptySummary(): ConversationSummary {
  return {
    main_topic: '',
    discussed_entities: [],
    session_preferences: {},
    completed_actions: [],
    pending_follow_ups: [],
    last_updated_turn: 0,
  };
}

// ─── Incremental Update (rule-based, zero AI tokens) ─────────────────────────

/**
 * Update the conversation summary after a turn completes.
 *
 * This is a rule-based incremental update that extracts structured info
 * from the enriched context, state, and detected intent. Zero AI tokens.
 *
 * @param summary - Existing summary (or null to create new)
 * @param turnContext - Context from the current turn
 * @returns Updated summary
 */
export function updateSummary(
  summary: ConversationSummary | null,
  turnContext: {
    turn_id: number;
    tickers: string[];
    sectors: string[];
    intent: string | null;
    risk_preference: string | null;
    time_horizon: string | null;
    user_message: string;
    state: SessionState;
  },
): ConversationSummary {
  const s = summary ? { ...summary } : createEmptySummary();

  const { turn_id, tickers, sectors, intent, risk_preference, time_horizon, state } = turnContext;
  s.last_updated_turn = turn_id;

  // ── Update main topic based on active flow or intent ──
  if (state.active_flow) {
    const topicMap: Record<string, string> = {
      'strategy-generation': 'Investment strategy planning',
      'goal-management': 'Investment goal management',
      'task-management': 'Task and action item management',
      'report-generation': 'Performance report generation',
      'portfolio-operation': 'Portfolio management',
    };
    s.main_topic = topicMap[state.active_flow] || s.main_topic;
  } else if (intent && !s.main_topic) {
    s.main_topic = inferTopicFromIntent(intent, tickers);
  }

  // ── Update discussed entities ──
  s.discussed_entities = [...s.discussed_entities];

  for (const ticker of tickers) {
    const existing = s.discussed_entities.find(
      e => e.entity === ticker && e.entity_type === 'ticker',
    );
    if (existing) {
      existing.last_mentioned_turn = turn_id;
      // Add intent-based conclusion if new
      const conclusion = intentToConclusion(intent, ticker);
      if (conclusion && !existing.conclusions.includes(conclusion)) {
        existing.conclusions.push(conclusion);
        if (existing.conclusions.length > 3) existing.conclusions.shift();
      }
    } else {
      s.discussed_entities.push({
        entity: ticker,
        entity_type: 'ticker',
        conclusions: intentToConclusion(intent, ticker) ? [intentToConclusion(intent, ticker)!] : [],
        last_mentioned_turn: turn_id,
      });
    }
  }

  for (const sector of sectors) {
    const existing = s.discussed_entities.find(
      e => e.entity === sector && e.entity_type === 'sector',
    );
    if (existing) {
      existing.last_mentioned_turn = turn_id;
    } else {
      s.discussed_entities.push({
        entity: sector,
        entity_type: 'sector',
        conclusions: [],
        last_mentioned_turn: turn_id,
      });
    }
  }

  // Cap entities (keep most recently mentioned)
  s.discussed_entities.sort((a, b) => b.last_mentioned_turn - a.last_mentioned_turn);
  if (s.discussed_entities.length > MAX_ENTITIES) {
    s.discussed_entities.length = MAX_ENTITIES;
  }

  // ── Update session preferences ──
  s.session_preferences = { ...s.session_preferences };
  if (risk_preference) {
    s.session_preferences.risk_attitude = risk_preference;
  }
  if (time_horizon) {
    s.session_preferences.time_horizon = time_horizon;
  }

  // Update focus areas from sectors
  if (sectors.length > 0) {
    const current = new Set(s.session_preferences.focus_areas ?? []);
    for (const sec of sectors) current.add(sec);
    s.session_preferences.focus_areas = [...current].slice(0, 5);
  }

  // ── Track completed actions from state trails ──
  s.completed_actions = [...s.completed_actions];
  if (state.completed_trails && state.completed_trails.length > 0) {
    const latestTrail = state.completed_trails[0];
    if (latestTrail && latestTrail.completed) {
      const action = describeCompletedTrail(latestTrail.intent, latestTrail.intent_category);
      if (action && !s.completed_actions.includes(action)) {
        s.completed_actions.push(action);
        if (s.completed_actions.length > MAX_COMPLETED_ACTIONS) {
          s.completed_actions.shift();
        }
      }
    }
  }

  // ── Pending follow-ups from interrupt stack ──
  s.pending_follow_ups = [...s.pending_follow_ups];
  if (state.interrupt_stack && state.interrupt_stack.length > 0) {
    for (const entry of state.interrupt_stack) {
      const desc = `Suspended: ${entry.saved_flow ?? 'unknown flow'}`;
      if (!s.pending_follow_ups.includes(desc)) {
        s.pending_follow_ups.push(desc);
      }
    }
    if (s.pending_follow_ups.length > MAX_PENDING_FOLLOW_UPS) {
      s.pending_follow_ups.length = MAX_PENDING_FOLLOW_UPS;
    }
  }

  return s;
}

// ─── Summary → AI Context String ─────────────────────────────────────────────

/**
 * Render the conversation summary as a compact context string for AI injection.
 * Replaces passing raw history — much more token-efficient.
 *
 * Returns empty string if summary has no useful data.
 */
export function renderSummaryForAI(summary: ConversationSummary | null): string {
  if (!summary || summary.last_updated_turn === 0) return '';

  const parts: string[] = [];

  if (summary.main_topic) {
    parts.push(`[CONVERSATION TOPIC] ${summary.main_topic}`);
  }

  if (summary.discussed_entities.length > 0) {
    const entityLines = summary.discussed_entities.slice(0, 6).map(e => {
      const conclusions = e.conclusions.length > 0 ? ` (${e.conclusions.join('; ')})` : '';
      return `  - ${e.entity} [${e.entity_type}]${conclusions}`;
    });
    parts.push(`[DISCUSSED ENTITIES]\n${entityLines.join('\n')}`);
  }

  const prefs = summary.session_preferences;
  if (prefs.risk_attitude || prefs.time_horizon || (prefs.focus_areas && prefs.focus_areas.length > 0)) {
    const prefParts: string[] = [];
    if (prefs.risk_attitude) prefParts.push(`Risk: ${prefs.risk_attitude}`);
    if (prefs.time_horizon) prefParts.push(`Horizon: ${prefs.time_horizon}`);
    if (prefs.focus_areas && prefs.focus_areas.length > 0) prefParts.push(`Focus: ${prefs.focus_areas.join(', ')}`);
    parts.push(`[SESSION PREFERENCES] ${prefParts.join(' | ')}`);
  }

  if (summary.completed_actions.length > 0) {
    parts.push(`[COMPLETED ACTIONS] ${summary.completed_actions.join('; ')}`);
  }

  if (summary.pending_follow_ups.length > 0) {
    parts.push(`[PENDING FOLLOW-UPS] ${summary.pending_follow_ups.join('; ')}`);
  }

  if (parts.length === 0) return '';

  return '\n\n=== CONVERSATION SUMMARY (structured context from earlier turns) ===\n' + parts.join('\n');
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function inferTopicFromIntent(intent: string, tickers: string[]): string {
  const topicMap: Record<string, string> = {
    'analyze-stock': tickers.length > 0 ? `Stock analysis: ${tickers.join(', ')}` : 'Stock analysis',
    'market-analysis': 'Market overview and analysis',
    'analyze-news': 'News analysis',
    'earnings-analysis': 'Earnings analysis',
    'portfolio-review': 'Portfolio review',
    'risk-analysis': 'Risk assessment',
    'momentum-scan': 'Momentum scanning',
    'sector-analysis': 'Sector analysis',
    'comparison': tickers.length >= 2 ? `Comparing ${tickers.join(' vs ')}` : 'Stock comparison',
    'generate-strategy': 'Investment strategy planning',
    'goal-setting': 'Goal management',
    'generate-tasks': 'Task generation',
    'generate-report': 'Report generation',
    'education': 'Investment education',
    'fear-concern': 'Market concerns and risk discussion',
    'macro-overview': 'Macroeconomic overview',
  };
  return topicMap[intent] ?? '';
}

function intentToConclusion(intent: string | null, _ticker: string): string | null {
  if (!intent) return null;
  const map: Record<string, string> = {
    'analyze-stock': 'User requested analysis',
    'comparison': 'Part of comparison',
    'risk-analysis': 'Risk assessment requested',
    'earnings-analysis': 'Earnings review',
    'momentum-scan': 'Momentum check',
    'generate-strategy': 'Included in strategy',
    'portfolio-review': 'Portfolio review context',
  };
  return map[intent] ?? null;
}

function describeCompletedTrail(intent: string, category: string): string | null {
  const map: Record<string, string> = {
    'generate-strategy': 'Generated investment strategy',
    'goal-setting': 'Set investment goal',
    'generate-tasks': 'Generated daily tasks',
    'generate-report': 'Generated performance report',
    'analyze-stock': 'Completed stock analysis',
    'portfolio-review': 'Reviewed portfolio',
    'risk-analysis': 'Completed risk analysis',
    'comparison': 'Completed stock comparison',
    'sector-analysis': 'Analyzed sectors',
    'rebalance': 'Discussed rebalancing',
  };
  return map[intent] ?? null;
}
