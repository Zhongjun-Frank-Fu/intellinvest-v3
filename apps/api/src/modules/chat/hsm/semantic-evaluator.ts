/**
 * Semantic Evaluator — Layer 3 (Incremental Understanding).
 *
 * Produces SemanticEvents from raw user input by running a pipeline:
 *   1. Interrupt detection (abort/backtrack — regex, zero token)
 *   2. Confirmation detection (yes/no — regex, zero token)
 *   3. Slot extraction (entities — regex, zero token)
 *   4. Intent detection (rule-based, zero token)
 *   5. Sort by confidence + priority
 *
 * Principle: "Semantic understanding and flow control are separated."
 * This module produces events; the TransitionEngine consumes them.
 *
 * AI fallback: only invoked when rule-based confidence < threshold (0.6)
 * on critical decisions. Not implemented in Phase 2 (pure rule-based).
 */

import type { SemanticEvent } from './events.js';
import {
  intentDetected,
  slotFilled,
  userConfirmed,
  userInterrupted,
} from './events.js';
import type { SessionState } from './types.js';
import { extractSlots, extractConfirmation } from './slot-extractor.js';
import { getFlowByIntent } from './flow-registry.js';
import { decomposeMessage } from './message-decomposer.js';
import type { EnrichedContext } from './message-decomposer.js';
import { resolveAnaphora, type AnaphoraResult } from './anaphora-resolver.js';
import { rerankIntents, type IntentCandidate, type RerankContext } from './intent-reranker.js';

// ─── Interrupt Patterns (migrated from interrupt-handler.ts) ─────────────────

/** @i18n Subject to Translation Dictionary */
const ABORT_PATTERNS = [
  /\b(cancel|abort|stop|nevermind|forget it|quit)\b/i,
  /\b(取消|算了|不要了|退出|不做了|停止)\b/,
];

/** @i18n Subject to Translation Dictionary */
const BACKTRACK_PATTERNS = [
  /\b(go back|previous|undo|change that|wait|修改|上一步|返回|重新|改一下|等等)\b/i,
];

// ─── Intent Detection (server-side, mirrors chat-intents.ts logic) ───────────

/**
 * Server-side intent detection.
 * Mirrors the client-side detectIntent() but runs on the API server.
 * Zero AI tokens — pure regex/keyword matching.
 */
/**
 * Server-side intent detection — Full parity with client-side detectIntent().
 *
 * Synced from apps/web/src/lib/chat-intents.ts.
 * If you update patterns here, also update the client-side version.
 */
function detectIntentServer(msg: string): { intent: string; confidence: number } | null {
  const m = msg.toLowerCase();

  // ── Greetings & meta (highest priority — short-circuit) ──
  if (/^(hi|hello|hey|yo|sup|good morning|good evening|good afternoon)\b/.test(m.trim()) || /^(你好|嗨|哈喽|早上好|晚上好|下午好)/.test(m.trim())) return { intent: 'greeting', confidence: 0.95 };
  if (m.includes('what can you do') || m.includes('how to start') || m.includes('help me') || m.includes('你能做什么') || m.includes('怎么开始') || m.includes('帮帮我')) return { intent: 'general-help', confidence: 0.9 };
  if (m.includes('thank') || m.includes('thanks') || m.includes('谢谢') || m.includes('感谢')) return { intent: 'thanks', confidence: 0.95 };

  // ── Education / explainer ──
  const isEdu = /\b(what is|what are|explain|teach me|how does|how do|tell me about|define|meaning of|difference between)\b/.test(m) || m.includes('什么是') || m.includes('解释') || m.includes('教我') || m.includes('是什么意思');
  const hasTicker = /\b(AAPL|MSFT|GOOGL|AMZN|TSLA|META|NVDA|AMD|NFLX|SPY|QQQ|VOO|VTI|JPM|BAC|WMT|DIS|COST|INTC|ORCL|CRM|ADBE|PYPL|PLTR|SOFI|RIVN|NIO|BTC|ETH)\b/i.test(msg) || /\$[A-Z]{1,5}\b/.test(msg);
  const hasDomain = /\b(risk|market|news|headline|task|action items?|sentiment|portfolio|holding|sector|earnings?|revenue|compliance|rebalance|drawdown|stress test|momentum|stock|economic|economy|cycle|inflation|debt|outlook)\b/.test(m) || /新闻|头条|风险|市场|任务|待办|情绪|板块|财报|合规|动量|股票|经济/.test(m);
  const hasPossessive = /\b(my|our|the|current|today|this)\b/.test(m) || m.includes('right now');
  // Skip education if it's clearly a task/report/goal query
  const isTaskQuery = m.includes('today') && (m.includes('task') || m.includes('do'));
  const isReportQuery = m.includes('report') && (m.includes('show') || m.includes('my') || m.includes('list'));
  const isGoalQuery = m.includes('goal') && (m.includes('progress') || m.includes('how'));
  if (isEdu && !m.includes('vix') && !hasTicker && !hasDomain && !isTaskQuery && !isReportQuery && !isGoalQuery) return { intent: 'education', confidence: 0.85 };
  if (isEdu && !hasTicker && hasDomain && !hasPossessive && /^(what is |what are |explain |define |teach me about )/.test(m.trim())) return { intent: 'education', confidence: 0.7 };
  if (isEdu && hasTicker) return { intent: 'analyze-stock', confidence: 0.85 };

  // ── Chart types (before generic keywords) ──
  if (m.includes('candlestick') || m.includes('k线') || m.includes('蜡烛')) return { intent: 'chart-candlestick', confidence: 0.9 };
  if (m.includes('ohlc') || m.includes('柱状图') || m.includes('open high low')) return { intent: 'chart-ohlc', confidence: 0.9 };
  if (m.includes('renko') || m.includes('砖型') || m.includes('brick')) return { intent: 'chart-renko', confidence: 0.9 };
  if (m.includes('heikin') || m.includes('平均k') || m.includes('平均线')) return { intent: 'chart-heikin-ashi', confidence: 0.9 };
  if (m.includes('footprint') || m.includes('足迹') || m.includes('order flow') || m.includes('订单流')) return { intent: 'chart-footprint', confidence: 0.9 };
  if (m.includes('kagi') || m.includes('卡吉') || m.includes('阴阳线')) return { intent: 'chart-kagi', confidence: 0.9 };

  // ── Goals (broad — retirement, house, emergency, etc.) ──
  if ((m.includes('goal') || m.includes('目标')) && (/\b(advice|advise|suggest|feasible|on track|adjust|optimize|assess|analyze|create|set|establish|update|change|modify)\b/.test(m) || /分析|建议|可行|优化|评估|设定|创建|修改/.test(m))) return { intent: 'goal-setting', confidence: 0.9 };
  if (/\b(on track|progress|how am i doing)\b/.test(m) && (m.includes('goal') || m.includes('retire') || m.includes('目标') || m.includes('退休'))) return { intent: 'goal-setting', confidence: 0.85 };
  if (/\b(my goals?|list goals?|show goals?)\b/.test(m) || m.includes('我的目标') || m.includes('目标列表') || m.includes('有哪些目标')) return { intent: 'goal-setting', confidence: 0.85 };
  if (m.includes('emergency fund') || m.includes('应急') || m.includes('紧急储备')) return { intent: 'goal-setting', confidence: 0.8 };
  if (m.includes('goal') || m.includes('retire') || m.includes('save for') || m.includes('saving for') || m.includes('目标') || m.includes('退休') || m.includes('存钱') || m.includes('education fund') || m.includes('买房')) return { intent: 'goal-setting', confidence: 0.75 };

  // ── Portfolio + compare → portfolio-review ──
  if (/\bportfolio\b/.test(m) && /\bcompare\b/.test(m)) return { intent: 'portfolio-review', confidence: 0.85 };
  if (/\b(my|our|am i|i am)\b/.test(m) && m.includes('sector') && /\b(diversif|allocat|spread|balance)/.test(m)) return { intent: 'portfolio-review', confidence: 0.85 };

  // ── Comparison (2+ items) ──
  if (/\bvs\.?\b|\bversus\b|\bwhich is better\b/.test(m) || m.includes('对比') || m.includes('哪个好') || (/\bcompare\b/.test(m) && /\b(with|to|and|against|or)\b/.test(m)) || (m.includes('比较') && /[和与跟]/.test(m))) return { intent: 'comparison', confidence: 0.85 };
  if (/\bcompare\b/.test(m) && hasTicker) return { intent: 'analyze-stock', confidence: 0.8 };

  // ── Fear / concern ──
  if (m.includes('worried') || m.includes('crash') || m.includes('recession') || m.includes('bear market') || m.includes('losing money') || m.includes('担心') || m.includes('崩盘') || m.includes('熊市') || m.includes('亏钱') || m.includes('scared') || m.includes('afraid') || m.includes('lost money') || m.includes('lost 20') || m.includes('lost 30') || m.includes('down 20') || m.includes('down 30')) return { intent: 'fear-concern', confidence: 0.85 };

  // ── Task generation (must be before strategy to prevent "generate tasks for strategy" from matching strategy) ──
  const hasTaskKeyword = m.includes('task') || m.includes('todo') || m.includes('action item') || m.includes('待办') || m.includes('任务') || m.includes('action plan');
  if (hasTaskKeyword && (m.includes('generate') || m.includes('create') || m.includes('生成') || m.includes('创建') || m.includes('帮我'))) return { intent: 'generate-tasks', confidence: 0.92 };

  // ── Strategy: generate vs refine ──
  if ((m.includes('strategy') || m.includes('策略')) && !hasTaskKeyword && (m.includes('generate') || m.includes('create') || m.includes('new') || m.includes('build') || m.includes('生成') || m.includes('创建') || m.includes('新') || m.includes('构建') || m.includes('制定'))) return { intent: 'generate-strategy', confidence: 0.9 };
  if (m.includes('帮我规划投资') || m.includes('投资计划') || m.includes('资产配置方案') || m.includes('投资方案') || m.includes('investment plan') || m.includes('make me a plan')) return { intent: 'generate-strategy', confidence: 0.85 };
  // Extended Chinese strategy-generation patterns (no "策略" keyword needed)
  if (m.includes('帮我理财') || m.includes('帮我投资') || m.includes('如何投资') || m.includes('怎么投资')) return { intent: 'generate-strategy', confidence: 0.8 };
  if (m.includes('制定一个') && (m.includes('投资') || m.includes('理财'))) return { intent: 'generate-strategy', confidence: 0.85 };
  if ((m.includes('想') || m.includes('要') || m.includes('帮')) && m.includes('投资') && (m.includes('计划') || m.includes('方案') || m.includes('规划') || m.includes('配置'))) return { intent: 'generate-strategy', confidence: 0.85 };
  if (m.includes('generate') && m.includes('strategy')) return { intent: 'generate-strategy', confidence: 0.9 };
  if (m.includes('build a portfolio') || m.includes('构建组合') || m.includes('建立投资组合')) return { intent: 'portfolio-review', confidence: 0.8 };
  if ((m.includes('strategy') || m.includes('策略')) && (m.includes('refine') || m.includes('improve') || m.includes('optimize') || m.includes('adjust') || m.includes('reduce') || m.includes('drawdown') || m.includes('优化') || m.includes('改进') || m.includes('调整'))) return { intent: 'strategy-refine', confidence: 0.9 };
  if (/\breduce\b/.test(m) && /\b(drawdown|risk|exposure|volatility)\b/.test(m)) return { intent: 'strategy-refine', confidence: 0.8 };
  if (m.includes('backtest') || m.includes('back test') || m.includes('回测')) return { intent: 'backtest', confidence: 0.85 };

  // ── Risk analysis ──
  if (/\brate hikes?\b|\binterest rates?\b|\brate.?sensiti|\brate.?exposure/.test(m)) return { intent: 'risk-analysis', confidence: 0.85 };
  if (m.includes('risk') || m.includes('value at risk') || m.includes('stress test') || m.includes('drawdown') || m.includes('volatility') || m.includes('风险') || m.includes('压力测试') || m.includes('回撤') || m.includes('波动')) return { intent: 'risk-analysis', confidence: 0.85 };

  // ── Rebalance ──
  if (m.includes('rebalance') || m.includes('drift') || m.includes('reallocate') || m.includes('redistribute') || m.includes('再平衡') || m.includes('偏离') || m.includes('重新配置')) return { intent: 'rebalance', confidence: 0.9 };

  // ── News ──
  if ((m.includes('news') || m.includes('headline') || m.includes('新闻') || m.includes('头条')) && !m.includes('heatmap')) return { intent: 'analyze-news', confidence: 0.85 };

  // ── Earnings ──
  if (m.includes('earnings') || m.includes('eps') || m.includes('revenue') || m.includes('quarterly') || m.includes('财报') || m.includes('收入') || m.includes('季度')) return { intent: 'earnings-analysis', confidence: 0.85 };

  // ── Tasks ──
  // Today's tasks (must be before generate-tasks to take priority)
  // Today's tasks — exclude when ticker is present (e.g., "How is $MSFT doing today?" is analyze-stock)
  if (!hasTicker && ((m.includes('today') && (m.includes('task') || m.includes(' do ') || m.includes('action'))) || m.includes('今天做什么') || m.includes('今天的任务') || /today'?s tasks/.test(m) || m.includes('今天有什么'))) return { intent: 'today-tasks', confidence: 0.9 };
  if (/what (should|do) i do|what to do (next|now)/i.test(m) || m.includes('该做什么')) return { intent: 'generate-tasks', confidence: 0.85 };
  if (m.includes('task') || m.includes('todo') || m.includes('action item') || m.includes('待办') || m.includes('任务') || m.includes('action plan') || m.includes('计划')) return { intent: 'generate-tasks', confidence: 0.85 };

  // ── Stock analysis (ticker-based) ──
  if (/\b(overvalued|undervalued|valuation|fair value)\b/.test(m) && hasTicker) return { intent: 'analyze-stock', confidence: 0.85 };
  if ((m.includes('stock') || m.includes('technical') || /\b(support|resistance)\s+(level|line|zone)/i.test(m) || m.includes('analyze') || m.includes('analysis') || m.includes('分析') || /\b(buy|sell)\b/.test(m)) && hasTicker) return { intent: 'analyze-stock', confidence: 0.85 };

  // ── Momentum ──
  if ((/\brsi\b/.test(m) || /\bmacd\b/.test(m)) && hasTicker) return { intent: 'analyze-stock', confidence: 0.85 };
  if (m.includes('momentum') || m.includes('scanner') || /\brsi\b/.test(m) || /\bmacd\b/.test(m) || m.includes('signal') || m.includes('动量') || m.includes('信号')) return { intent: 'momentum-scan', confidence: 0.8 };

  // ── Sector analysis ──
  if (m.includes('sector') || m.includes('heatmap') || m.includes('rotation') || m.includes('板块') || m.includes('行业') || m.includes('热力图') || (m.includes('fund') && m.includes('flow'))) return { intent: 'sector-analysis', confidence: 0.8 };

  // ── Reports ──
  // Report list (must be before generate-report — "show/view/my reports" is a query, not command)
  if ((m.includes('report') && (m.includes('list') || m.includes('show') || m.includes('my') || m.includes('all') || m.includes('view'))) || m.includes('查看报告') || m.includes('报告列表')) return { intent: 'report-list', confidence: 0.85 };
  if (m.includes('report') || m.includes('performance') || m.includes('attribution') || m.includes('报告') || m.includes('业绩') || m.includes('周报') || m.includes('月报') || m.includes('日报') || m.includes('summary')) return { intent: 'generate-report', confidence: 0.8 };

  // ── Compliance ──
  if (m.includes('compliance') || m.includes('audit') || m.includes('regulation') || /wash.?sale/.test(m) || m.includes('合规') || m.includes('审计') || m.includes('监管')) return { intent: 'compliance-check', confidence: 0.85 };

  // ── Market analysis (broad) ──
  if (m.includes('market') || m.includes('sentiment') || m.includes('vix') || /good time to (invest|buy)/.test(m) || m.includes('市场') || m.includes('情绪') || m.includes('指数') || m.includes('经济')) return { intent: 'market-analysis', confidence: 0.75 };

  // ── Portfolio review (broad) ──
  if (/\bbeta\b/.test(m) && !m.includes('strategy')) return { intent: 'risk-analysis', confidence: 0.7 };
  if (m.includes('portfolio') || m.includes('holding') || m.includes('diversif') || m.includes('concentrated') || m.includes('concentration') || m.includes('allocation') || m.includes('组合') || m.includes('持仓') || m.includes('分散') || m.includes('集中') || m.includes('配置')) return { intent: 'portfolio-review', confidence: 0.75 };

  // ── Broad stock / chart ──
  if (m.includes('stock') || m.includes('chart') || m.includes('technical') || m.includes('股票') || m.includes('图表')) return { intent: 'analyze-stock', confidence: 0.6 };

  // ── Sprint 1: New intents ──

  // Comparison: "compare AAPL vs MSFT", "which is better"
  if ((m.includes('compare') || m.includes('vs') || m.includes('versus') || m.includes('对比') || m.includes('比较') || m.includes('哪个更好')) && !m.includes('strategy')) return { intent: 'comparison', confidence: 0.85 };

  // (today-tasks pattern moved earlier — before generate-tasks)

  // Goal progress: "how is my goal", "goal progress", "目标进度"
  if ((m.includes('goal') && (m.includes('progress') || m.includes('status') || m.includes('how') || m.includes('track'))) || m.includes('目标进度') || m.includes('目标怎么样')) return { intent: 'goal-progress', confidence: 0.8 };

  // Goal edit: "edit my goal", "change goal", "修改目标"
  if ((m.includes('goal') && (m.includes('edit') || m.includes('change') || m.includes('modify') || m.includes('update'))) || m.includes('修改目标') || m.includes('编辑目标')) return { intent: 'goal-edit', confidence: 0.85 };

  // (report-list pattern moved earlier — before generate-report)

  // Dividend analysis: "dividend history", "yield", "股息"
  if (m.includes('dividend') || m.includes('yield') || m.includes('payout') || m.includes('股息') || m.includes('分红')) return { intent: 'dividend-analysis', confidence: 0.8 };

  // ETF analysis: "break down QQQ", "ETF holdings", "ETF分析"
  if ((m.includes('etf') && (m.includes('break') || m.includes('holding') || m.includes('analyz') || m.includes('what') || m.includes('compar'))) || m.includes('etf分析') || m.includes('etf持仓')) return { intent: 'etf-analysis', confidence: 0.8 };

  // Asset allocation: "show allocation", "资产配置"
  if ((m.includes('allocat') && !m.includes('strategy')) || m.includes('资产配置') || m.includes('配置比例')) return { intent: 'allocation-review', confidence: 0.75 };

  // Sprint 4: watchlist
  if (m.includes('watchlist') || m.includes('watch list') || m.includes('关注列表') || m.includes('自选股') || (m.includes('add') && m.includes('watch'))) return { intent: 'watchlist', confidence: 0.85 };

  // Sprint 4: macro overview
  if (m.includes('macro') || m.includes('gdp') || m.includes('cpi') || m.includes('inflation') || m.includes('interest rate') || m.includes('unemployment') || m.includes('fed') || m.includes('宏观') || m.includes('通胀') || m.includes('利率') || m.includes('就业')) return { intent: 'macro-overview', confidence: 0.8 };

  // Broad fallback patterns (low confidence) ──
  if (/what (should|do) i (invest|buy)|where (should|do) i invest/.test(m) || m.includes('该投什么') || m.includes('买什么')) return { intent: 'market-analysis', confidence: 0.6 };
  if (m.includes('strategy') || m.includes('策略')) return { intent: 'generate-strategy', confidence: 0.6 };
  if (/\b(invest|should i|recommend|best|suggest|advice|opinion)\b/.test(m) || m.includes('投资') || m.includes('建议') || m.includes('推荐')) return { intent: 'education', confidence: 0.5 };

  // ── Ticker catch-all ──
  if (hasTicker) return { intent: 'analyze-stock', confidence: 0.5 };

  // ── Financial concept catch-all ──
  if (/\b(stock|bond|fund|etf|dividend|interest|inflation|recession|bull|bear|growth|income|capital|asset|return|yield|index|s&p|nasdaq|dow|profit|loss|gain|trade|invest|money|wealth|savings?|retire|pension)\b/i.test(m)) {
    return { intent: 'market-analysis', confidence: 0.4 };
  }

  // Fallback: null — transition engine will route to AI as freeform chat
  return null;
}

// ─── Multi-Candidate Intent Detection (Proposal B) ─────────────────────────

/**
 * Generate multiple intent candidates from rule-based detection + enriched context.
 *
 * The primary candidate comes from detectIntentServer(). Additional candidates
 * are derived from enriched context signals (e.g., tickers → analyze-stock,
 * sectors → sector-analysis) to give the re-ranker more options.
 */
function detectIntentCandidates(
  message: string,
  ec: EnrichedContext,
): IntentCandidate[] {
  const candidates: IntentCandidate[] = [];
  const seen = new Set<string>();

  // Primary: rule-based detection
  const primary = detectIntentServer(message);
  if (primary) {
    candidates.push({ intent: primary.intent, confidence: primary.confidence });
    seen.add(primary.intent);
  }

  // Secondary: enriched context-derived candidates (lower confidence)
  // Tickers present → analyze-stock is a viable candidate
  if (ec.tickers.length > 0 && !seen.has('analyze-stock')) {
    candidates.push({ intent: 'analyze-stock', confidence: 0.45 });
    seen.add('analyze-stock');
  }

  // Multiple tickers → comparison is viable
  if (ec.tickers.length >= 2 && !seen.has('comparison')) {
    candidates.push({ intent: 'comparison', confidence: 0.4 });
    seen.add('comparison');
  }

  // Sectors present → sector-analysis is viable
  if (ec.sectors.length > 0 && !seen.has('sector-analysis')) {
    candidates.push({ intent: 'sector-analysis', confidence: 0.35 });
    seen.add('sector-analysis');
  }

  // Risk-related vocabulary in EC → risk-analysis is viable
  if (ec.risk_preference && !seen.has('risk-analysis')) {
    candidates.push({ intent: 'risk-analysis', confidence: 0.3 });
    seen.add('risk-analysis');
  }

  // Command dialog act → strategy generation is viable if no command intent yet
  if (ec.dialog_act === 'command' && !candidates.some(c => c.intent.startsWith('generate-') || c.intent.includes('strategy'))) {
    candidates.push({ intent: 'generate-strategy', confidence: 0.3 });
  }

  return candidates;
}

// ─── Semantic Evaluator Pipeline ─────────────────────────────────────────────

export interface EvaluationResult {
  /** Produced events, sorted by priority + confidence */
  events: SemanticEvent[];
  /** Raw detected intent (for logging) */
  detected_intent: string | null;
  /** Whether any interrupt was detected */
  has_interrupt: boolean;
  /** Whether a confirmation was detected */
  has_confirmation: boolean;
  /** Number of slots filled */
  slots_filled: number;
  /** Phase 1: Enriched context from message decomposition */
  enriched_context?: EnrichedContext;
  /** A+C: Anaphora resolution result */
  anaphora?: AnaphoraResult;
}

/**
 * Run the full semantic evaluation pipeline on a user message.
 * Produces SemanticEvents for the TransitionEngine to consume.
 *
 * All steps are rule-based (zero AI tokens).
 *
 * @param message - Raw user message
 * @param state - Current session state (for context-aware detection)
 * @param existingParams - Already-filled parameters
 */
export function evaluate(
  message: string,
  state: SessionState,
  existingParams: Record<string, unknown> = {},
): EvaluationResult {
  const events: SemanticEvent[] = [];
  let detectedIntent: string | null = null;
  let hasInterrupt = false;
  let hasConfirmation = false;

  // ── Step 1: Interrupt detection (highest priority) ──
  if (state.active_flow) {
    // Abort
    for (const pattern of ABORT_PATTERNS) {
      if (pattern.test(message)) {
        events.push(userInterrupted('abort', 0.95));
        hasInterrupt = true;
        break;
      }
    }

    // Backtrack (only if no abort detected)
    if (!hasInterrupt) {
      for (const pattern of BACKTRACK_PATTERNS) {
        if (pattern.test(message)) {
          events.push(userInterrupted('backtrack', 0.9));
          hasInterrupt = true;
          break;
        }
      }
    }
  }

  // ── Step 2: Confirmation detection ──
  if (state.core_state === 'confirming' || state.active_page === 'confirming') {
    const confirm = extractConfirmation(message);
    if (confirm) {
      events.push(userConfirmed(confirm.affirmed, 'params', confirm.confidence));
      hasConfirmation = true;
    }
  }

  // ── Step 2.5: Anaphora resolution (A+C: resolve pronouns from focus stack) ──
  const anaphoraResult = resolveAnaphora(message, state);
  let resolvedMessage = message;
  if (anaphoraResult.detected) {
    // Augment the message with resolved entities for downstream decomposition
    // We append resolved tickers/sectors so decomposeMessage() and detectIntentServer() can see them
    const augments: string[] = [];
    if (anaphoraResult.resolved_tickers.length > 0) {
      augments.push(anaphoraResult.resolved_tickers.join(' '));
    }
    if (anaphoraResult.resolved_sectors.length > 0) {
      augments.push(anaphoraResult.resolved_sectors.join(' '));
    }
    if (augments.length > 0) {
      resolvedMessage = `${message} [context: ${augments.join(', ')}]`;
    }
  }

  // ── Step 3: Message decomposition (Phase 1: multi-signal extraction) ──
  const enrichedContext = decomposeMessage(resolvedMessage);

  // ── Step 4: Slot extraction (zero token) ──
  const { events: slotEvents } = extractSlots(message, existingParams);
  events.push(...slotEvents);

  // ── Step 4b: Inject enriched context as additional SlotFilled events ──
  // Sectors → slot event (only if not already in params)
  if (enrichedContext.sectors.length > 0 && !existingParams['sectors']) {
    const sectorCodes = enrichedContext.sectors.map((s) => s.code);
    events.push(slotFilled('sectors', sectorCodes, enrichedContext.sectors[0]!.confidence, 'rule', false));
  }
  // Style hints → slot event
  if (enrichedContext.style_hints.length > 0 && !existingParams['style_hints']) {
    const styleCodes = enrichedContext.style_hints.map((s) => s.code);
    events.push(slotFilled('style_hints', styleCodes, enrichedContext.style_hints[0]!.confidence, 'rule', false));

    // If style implies a risk level and risk_tolerance is not yet filled, inject it
    const impliedRisk = enrichedContext.style_hints.find((s) => s.implied_risk);
    if (impliedRisk?.implied_risk && !existingParams['risk_tolerance']) {
      events.push(slotFilled('risk_tolerance', impliedRisk.implied_risk, 0.6, 'rule', false));
    }
  }

  // ── Step 5: Intent detection + re-ranking (Proposal B) ──
  if (!hasInterrupt && !hasConfirmation) {
    // Step 5a: Generate candidates (primary + secondary from enriched context)
    const candidates = detectIntentCandidates(message, enrichedContext);

    if (candidates.length > 0) {
      // Step 5b: Re-rank candidates using dialog context signals
      const hasTickers = enrichedContext.tickers.length > 0 || anaphoraResult.resolved_tickers.length > 0;
      const tickerCount = enrichedContext.tickers.length + anaphoraResult.resolved_tickers.length;
      const rerankCtx: RerankContext = {
        state,
        has_tickers: hasTickers,
        ticker_count: tickerCount,
      };
      const reranked = rerankIntents(candidates, rerankCtx);
      const topIntent = reranked[0]!;
      detectedIntent = topIntent.intent;

      // Check if this intent belongs to a different flow (= intent_change interrupt)
      if (state.active_flow) {
        const targetFlow = getFlowByIntent(topIntent.intent);
        if (targetFlow && targetFlow.id !== state.active_flow) {
          events.push(userInterrupted('intent_change', topIntent.confidence * 0.9, topIntent.intent));
          hasInterrupt = true;
        }
      }

      // Always emit IntentDetected (transition engine decides what to do)
      events.push(intentDetected(topIntent.intent, topIntent.confidence, 'rule'));
    }
  }

  // ── Step 6: Sort by priority + confidence ──
  // (sortEvents is called by TransitionEngine.evaluate, but we pre-sort for logging)

  return {
    events,
    detected_intent: detectedIntent,
    has_interrupt: hasInterrupt,
    has_confirmation: hasConfirmation,
    slots_filled: slotEvents.length,
    enriched_context: enrichedContext,
    anaphora: anaphoraResult.detected ? anaphoraResult : undefined,
  };
}
