/**
 * Message Decomposer — Segment-Aware Multi-Signal Extraction.
 *
 * Phase 1: Semantic Precision Upgrade
 * Phase 5: Semantic Extraction Refinement (S1-1, S1-2, S1-3)
 *
 * Algorithm: Sentence Segmentation → Per-Segment Extraction → Signal Fusion
 *
 * 1. Splits user message into semantic segments by punctuation and connectors
 * 2. Runs slot/entity extraction on each segment independently
 * 3. Fuses results: primary intent = max confidence, context = union of all signals
 * 4. S1-1: Detects dialog act sub-types for fine-grained intent understanding
 * 5. S1-2: Annotates entities with roles, relations, and implicit entity resolution
 * 6. S1-3: Computes multi-factor complexity assessment
 *
 * All operations are rule-based (zero AI tokens).
 */

import { extractSectors, extractStyleHints, resolveCompanyName, COMPANY_NAMES_ZH } from './entity-knowledge.js';
import type { SectorMapping, StyleHint } from './entity-knowledge.js';
import { extractRiskLevel, extractTimeHorizon } from './slot-extractor.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface MessageSegment {
  text: string;
  index: number;
  /** Dialog act hint for this segment */
  dialog_hint?: 'command' | 'inquiry' | 'exploration' | 'comparison' | 'statement';
}

// S1-1: Dialog act sub-type classification
export type DialogSubType =
  // command sub-types
  | 'analyze_request'      // "帮我分析X" / "analyze X"
  | 'execute_action'       // "执行/买入/卖出" / "execute/buy/sell"
  | 'generate_request'     // "生成/创建策略" / "generate/create strategy"
  | 'sequential_request'   // "先X再Y" / "first X then Y"
  // inquiry sub-types
  | 'fact_lookup'          // "PE多少" / "what's the price"
  | 'opinion_seeking'      // "你觉得/值不值得" / "do you think/worth it"
  | 'how_to'               // "怎么做" / "how do I"
  // exploration sub-types
  | 'interest_signal'      // "我对X感兴趣" / "I'm interested in"
  | 'what_if'              // "如果/假设" / "what if/suppose"
  // comparison sub-types
  | 'rank_request'         // "哪个最好/排名" / "which is best/rank"
  | 'tradeoff_analysis'    // "优缺点/利弊" / "pros and cons"
  // statement sub-types
  | 'observation'          // "市场涨了" / "market went up"
  | 'sentiment_expression' // "我担心/我看好" / "I'm worried/bullish on"
  | 'context_update'       // "我刚买了X" / "I just bought X"
  | null;

// S1-2: Entity annotation with role and relation
export interface EntityAnnotation {
  entity_type: 'ticker' | 'sector' | 'index' | 'asset_class';
  value: string;
  confidence: number;
  source: string;
  /** Which segment the entity was found in */
  segment_index: number;
  /** Role of this entity in the user's request */
  role: 'subject' | 'reference' | 'benchmark' | 'context';
  /** Relationship to another entity */
  relation?: {
    type: 'compare_with' | 'belongs_to' | 'substitute_for' | 'benchmark_against';
    target: string;
  };
}

// S1-3: Complexity assessment
export interface ComplexityAssessment {
  is_complex: boolean;
  complexity_level: 'simple' | 'moderate' | 'complex' | 'multi_step';
  complexity_score: number;
  factors: string[];
}

export interface EnrichedContext {
  /** All tickers mentioned (deduplicated, ordered by confidence desc) */
  tickers: Array<{ ticker: string; confidence: number; source: string }>;
  /** All sectors mentioned */
  sectors: Array<{ code: string; name_en: string; name_zh: string; confidence: number; etf?: string; top_tickers: string[] }>;
  /** Investment style hints */
  style_hints: Array<{ code: string; name_en: string; name_zh: string; confidence: number; implied_risk?: string }>;
  /** Explicitly stated risk preference (conservative / moderate / aggressive) */
  risk_preference: string | null;
  /** Explicitly stated time horizon (short / medium / long) */
  time_horizon: string | null;
  /** Dialog act of the overall message (primary — backward compatible) */
  dialog_act: 'command' | 'inquiry' | 'exploration' | 'comparison' | 'statement';
  /** S1-1: Fine-grained dialog act sub-type */
  dialog_sub_type: DialogSubType;
  /** S1-1: Confidence of sub-type detection */
  dialog_act_confidence: number;
  /** Message segments (for debugging / logging) */
  segments: MessageSegment[];
  /** Whether this message has multi-entity complexity (backward compatible) */
  is_complex: boolean;
  /** S1-2: Entity annotations with roles, relations, and implicit entities */
  entity_annotations: EntityAnnotation[];
  /** S1-3: Detailed complexity assessment */
  complexity: ComplexityAssessment;
}

// ─── Sentence Segmentation ──────────────────────────────────────────────────

/**
 * Split a message into semantic segments.
 *
 * Uses punctuation, connectors, and clause boundaries as split points.
 * Preserves short fragments (min 2 chars) and removes empty segments.
 */
export function segmentMessage(message: string): MessageSegment[] {
  // Split on: Chinese/English punctuation, connectors, clause boundaries
  const splitPattern = /[。！？；\n]+|[.!?;]+(?:\s)|(?:，|,)\s*(?:然后|而且|并且|同时|另外|还有|还|也|不过|但是|but|and|also|then|plus|besides|meanwhile)\s*/g;

  const parts = message.split(splitPattern).map((s) => s.trim()).filter((s) => s.length >= 2);

  // If no splits found (single clause), return the whole message
  if (parts.length <= 1) {
    return [{ text: message.trim(), index: 0, dialog_hint: detectDialogHint(message) }];
  }

  return parts.map((text, index) => ({
    text,
    index,
    dialog_hint: detectDialogHint(text),
  }));
}

// ─── Dialog Act Detection ───────────────────────────────────────────────────

/**
 * Detect the dialog act of a text segment.
 * Rule-based: checks for question markers, command patterns, etc.
 */
function detectDialogHint(text: string): MessageSegment['dialog_hint'] {
  const t = text.toLowerCase();

  // Inquiry: question words, question marks, "你觉得"
  if (
    /[？?]/.test(text) ||
    /^(what|how|which|should|can|could|would|do you|is it)\b/.test(t) ||
    /你觉得|你认为|你看|怎么样|怎么办|该不该|好不好|应该|是不是|哪个/.test(text)
  ) {
    return 'inquiry';
  }

  // Comparison: vs, compare, "哪个好"
  if (/\bvs\.?\b|\bversus\b|\bcompare\b/.test(t) || /对比|比较|哪个好|和.*比/.test(text)) {
    return 'comparison';
  }

  // Command: imperative mood
  if (
    /^(help|show|create|generate|build|analyze|make|give|tell|find|set|buy|sell)\b/.test(t) ||
    /^(帮我|给我|创建|生成|设定|分析|查看|展示|执行|买入|卖出|下单)/.test(text)
  ) {
    return 'command';
  }

  // Exploration: expressing interest, preferences, observations
  if (
    /\b(interested in|looking at|saw|thinking about|considering|like)\b/.test(t) ||
    /感兴趣|看到了|考虑|关注|看中了|想了解|想看看|偏好/.test(text)
  ) {
    return 'exploration';
  }

  return 'statement';
}

// ─── S1-1: Dialog Sub-Type Detection ────────────────────────────────────────

/**
 * S1-1: Detect fine-grained dialog act sub-type from a message.
 * Called after primary dialog_act detection. O(n) regex scan.
 */
function detectDialogSubType(
  text: string,
  primary: MessageSegment['dialog_hint'],
): { sub_type: DialogSubType; confidence: number } {
  const t = text.toLowerCase();

  switch (primary) {
    case 'command': {
      // sequential_request: "先X再Y", "first X then Y"
      if (/先.*再|先.*然后|first.*then|after.*do/i.test(text)) {
        return { sub_type: 'sequential_request', confidence: 0.9 };
      }
      // generate_request: "生成/创建" + artifact
      if (/(?:生成|创建|制定|做一个|build|create|generate|make)\s*(?:一个|一份|a\s+)?\s*(?:策略|strategy|报告|report|计划|plan|任务|task)/i.test(text)) {
        return { sub_type: 'generate_request', confidence: 0.9 };
      }
      // execute_action: buy/sell/execute
      if (/\b(buy|sell|execute|trade|place order)\b/.test(t) || /(?:买入|卖出|执行|下单|交易)/.test(text)) {
        return { sub_type: 'execute_action', confidence: 0.85 };
      }
      // analyze_request: default for command with analysis verbs
      if (/\b(analyze|review|check|examine|assess|evaluate)\b/.test(t) || /(?:分析|审查|检查|评估|查看|看看)/.test(text)) {
        return { sub_type: 'analyze_request', confidence: 0.85 };
      }
      return { sub_type: 'analyze_request', confidence: 0.6 };
    }

    case 'inquiry': {
      // what_if: hypothetical questions ("如果X怎么办", "what if X happens")
      if (/\b(what if|suppose|imagine|hypothetically|if .* then)\b/.test(t) ||
          /(?:如果|假设|万一|假如|要是)/.test(text)) {
        return { sub_type: 'what_if', confidence: 0.9 };
      }
      // how_to: "怎么做/如何/how do I"
      if (/\b(how do|how can|how to|how should)\b/.test(t) || /(?:怎么做|如何|怎样|怎么操作|教我)/.test(text)) {
        return { sub_type: 'how_to', confidence: 0.9 };
      }
      // opinion_seeking: "你觉得/值不值/should I/do you think"
      if (/\b(should i|do you think|worth|recommend|suggest|opinion|best|better|worse)\b/.test(t) ||
          /(?:你觉得|你认为|值不值|值得|推荐|建议|你看|好不好|该不该)/.test(text)) {
        return { sub_type: 'opinion_seeking', confidence: 0.9 };
      }
      // fact_lookup: data-oriented questions (price, PE, metrics)
      if (/\b(what is|what's|price|pe|pb|eps|roe|dividend|yield|market cap|volume|how much|how many)\b/.test(t) ||
          /(?:多少|几倍|什么价|市值|收益率|股息|涨了|跌了|现价|目前)/.test(text)) {
        return { sub_type: 'fact_lookup', confidence: 0.85 };
      }
      return { sub_type: 'fact_lookup', confidence: 0.5 };
    }

    case 'exploration': {
      // what_if: hypothetical scenarios
      if (/\b(what if|suppose|imagine|hypothetically|if .* then)\b/.test(t) ||
          /(?:如果|假设|万一|假如|要是)/.test(text)) {
        return { sub_type: 'what_if', confidence: 0.9 };
      }
      // interest_signal: default for exploration
      return { sub_type: 'interest_signal', confidence: 0.7 };
    }

    case 'comparison': {
      // rank_request: "哪个最好/best/rank/top"
      if (/\b(best|worst|top|rank|ranking|strongest|weakest|highest|lowest)\b/.test(t) ||
          /(?:最好|最差|排名|排行|最强|最弱|最高|最低|第一)/.test(text)) {
        return { sub_type: 'rank_request', confidence: 0.9 };
      }
      // tradeoff_analysis: "pros and cons / 优缺点"
      if (/\b(pros|cons|advantage|disadvantage|tradeoff|trade-off|strengths|weaknesses)\b/.test(t) ||
          /(?:优缺点|利弊|好处|坏处|优势|劣势|权衡)/.test(text)) {
        return { sub_type: 'tradeoff_analysis', confidence: 0.9 };
      }
      return { sub_type: null, confidence: 0.5 };
    }

    case 'statement': {
      // sentiment_expression: emotional/opinion markers
      if (/\b(worried|concerned|bullish|bearish|scared|excited|nervous|optimistic|pessimistic|afraid)\b/.test(t) ||
          /(?:担心|害怕|看好|看空|看跌|看涨|恐慌|乐观|悲观|焦虑|不安|兴奋)/.test(text)) {
        return { sub_type: 'sentiment_expression', confidence: 0.9 };
      }
      // context_update: user describing their own actions/positions
      if (/\b(i bought|i sold|i have|i own|my position|i just|i recently|i hold)\b/.test(t) ||
          /(?:我买了|我卖了|我持有|我有|我的仓位|我刚|我最近|我持仓)/.test(text)) {
        return { sub_type: 'context_update', confidence: 0.85 };
      }
      // observation: neutral factual statement
      if (/\b(went up|went down|dropped|jumped|surged|fell|declined|rallied|crashed)\b/.test(t) ||
          /(?:涨了|跌了|上涨|下跌|暴涨|暴跌|反弹|崩盘|创新高|新低)/.test(text)) {
        return { sub_type: 'observation', confidence: 0.8 };
      }
      return { sub_type: null, confidence: 0.3 };
    }

    default:
      return { sub_type: null, confidence: 0.3 };
  }
}

// ─── S1-2: Implicit Entity Resolution ───────────────────────────────────────

/** Implicit entity map: colloquial terms → explicit ticker + entity type */
const IMPLICIT_ENTITIES: Record<string, { ticker: string; entity_type: 'index' | 'asset_class' }> = {
  // Chinese
  '大盘': { ticker: 'SPY', entity_type: 'index' },
  '标普': { ticker: 'SPY', entity_type: 'index' },
  '标普500': { ticker: 'SPY', entity_type: 'index' },
  '纳指': { ticker: 'QQQ', entity_type: 'index' },
  '纳斯达克': { ticker: 'QQQ', entity_type: 'index' },
  '道指': { ticker: 'DIA', entity_type: 'index' },
  '道琼斯': { ticker: 'DIA', entity_type: 'index' },
  '中概': { ticker: 'KWEB', entity_type: 'index' },
  '中概股': { ticker: 'KWEB', entity_type: 'index' },
  '港股': { ticker: 'EWH', entity_type: 'index' },
  '恒指': { ticker: 'EWH', entity_type: 'index' },
  '罗素': { ticker: 'IWM', entity_type: 'index' },
  '黄金': { ticker: 'GLD', entity_type: 'asset_class' },
  '白银': { ticker: 'SLV', entity_type: 'asset_class' },
  '原油': { ticker: 'USO', entity_type: 'asset_class' },
  '美债': { ticker: 'TLT', entity_type: 'asset_class' },
  '国债': { ticker: 'TLT', entity_type: 'asset_class' },
  // English
  'market': { ticker: 'SPY', entity_type: 'index' },
  'the market': { ticker: 'SPY', entity_type: 'index' },
  's&p': { ticker: 'SPY', entity_type: 'index' },
  's&p 500': { ticker: 'SPY', entity_type: 'index' },
  'sp500': { ticker: 'SPY', entity_type: 'index' },
  'nasdaq': { ticker: 'QQQ', entity_type: 'index' },
  'dow': { ticker: 'DIA', entity_type: 'index' },
  'dow jones': { ticker: 'DIA', entity_type: 'index' },
  'gold': { ticker: 'GLD', entity_type: 'asset_class' },
  'crude oil': { ticker: 'USO', entity_type: 'asset_class' },
  'oil': { ticker: 'USO', entity_type: 'asset_class' },
  'bonds': { ticker: 'TLT', entity_type: 'asset_class' },
  'treasuries': { ticker: 'TLT', entity_type: 'asset_class' },
  'treasury': { ticker: 'TLT', entity_type: 'asset_class' },
  'silver': { ticker: 'SLV', entity_type: 'asset_class' },
  'russell': { ticker: 'IWM', entity_type: 'index' },
};

/**
 * S1-2: Resolve implicit entities from message text.
 * O(k) hash lookups where k = number of known implicit entities.
 */
function resolveImplicitEntities(msg: string): Array<{ ticker: string; entity_type: 'index' | 'asset_class'; source: string }> {
  const lower = msg.toLowerCase();
  const results: Array<{ ticker: string; entity_type: 'index' | 'asset_class'; source: string }> = [];
  const seen = new Set<string>();

  for (const [term, mapping] of Object.entries(IMPLICIT_ENTITIES)) {
    if (seen.has(mapping.ticker)) continue;
    const isCJK = /[\u3000-\u9fff]/.test(term);
    const matched = isCJK ? msg.includes(term) : new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower);
    if (matched) {
      results.push({ ticker: mapping.ticker, entity_type: mapping.entity_type, source: `implicit:${term}` });
      seen.add(mapping.ticker);
    }
  }

  return results;
}

// ─── S1-2: Entity Role & Relation Inference ─────────────────────────────────

/** Comparison / relation markers — scanned once per message O(n) */
const COMPARE_MARKERS = /(?:和|与|跟|还是|versus|vs\.?|compared?\s*(?:to|with)|对比|比较|or\b)/i;
const BENCHMARK_MARKERS = /(?:跑赢|跑输|超过|落后|beat|outperform|underperform|lag|against|relative to)/i;
const CONTEXT_MARKERS = /(?:我持有|我有|我买了|我卖了|我的|i have|i hold|i own|i bought|i sold|my position)/i;

/**
 * S1-2: Infer entity role based on surrounding text context.
 * First entity defaults to 'subject'; subsequent entities get roles from markers.
 */
function inferEntityRole(
  ticker: string,
  segmentText: string,
  isFirstEntity: boolean,
  allTickers: string[],
): { role: EntityAnnotation['role']; relation?: EntityAnnotation['relation'] } {
  const textBefore = segmentText.slice(0, segmentText.indexOf(ticker));
  const textAfter = segmentText.slice(segmentText.indexOf(ticker) + ticker.length);

  // Benchmark: "跑赢SPY" / "beat the market"
  if (BENCHMARK_MARKERS.test(textBefore)) {
    return {
      role: 'benchmark',
      relation: allTickers.length > 0 && allTickers[0] !== ticker
        ? { type: 'benchmark_against', target: allTickers[0]! }
        : undefined,
    };
  }

  // Context: "我持有AAPL" / "I own AAPL"
  if (CONTEXT_MARKERS.test(textBefore)) {
    return { role: 'context' };
  }

  // Reference: appears after comparison marker
  if (!isFirstEntity && COMPARE_MARKERS.test(textBefore)) {
    return {
      role: 'reference',
      relation: allTickers.length > 0 && allTickers[0] !== ticker
        ? { type: 'compare_with', target: allTickers[0]! }
        : undefined,
    };
  }

  // Default: first entity = subject, others = reference
  return { role: isFirstEntity ? 'subject' : 'reference' };
}

// ─── Multi-Ticker Extraction ────────────────────────────────────────────────

const TICKER_LIST = [
  // Mega-cap tech (Mag7 + semis)
  'AAPL', 'MSFT', 'GOOGL', 'GOOG', 'AMZN', 'TSLA', 'META', 'NVDA', 'AMD',
  'NFLX', 'INTC', 'CSCO', 'ORCL', 'CRM', 'ADBE', 'QCOM', 'AVGO', 'TSM',
  // Semiconductors (extended)
  'TXN', 'AMAT', 'MU', 'KLAC', 'LRCX', 'MRVL',
  // Fintech & Payments
  'PYPL', 'SQ', 'SHOP', 'COIN', 'PLTR', 'SOFI', 'V', 'MA',
  // Finance & Banking
  'JPM', 'BAC', 'GS', 'BLK', 'C', 'BRK.B',
  // Consumer Discretionary
  'WMT', 'DIS', 'COST', 'NKE', 'SBUX', 'MCD', 'PG', 'KO', 'PEP', 'HD',
  'TGT', 'LOW',
  // Healthcare & Insurance
  'UNH', 'JNJ',
  // Pharma & Biotech
  'PFE', 'MRNA', 'ABBV', 'MRK', 'LLY', 'NVO', 'AMGN', 'GILD', 'BMY', 'AZN',
  // Healthcare Equipment & Life Sciences
  'TMO', 'DHR', 'ISRG',
  // EV & Clean Energy
  'RIVN', 'LCID', 'NIO', 'XPEV', 'LI', 'ENPH', 'FSLR', 'SEDG', 'PLUG', 'BEP',
  // Software & Cybersecurity
  'NOW', 'PANW', 'SNOW',
  // Notable growth / momentum
  'MSTR', 'SMCI', 'CRWD', 'SNAP', 'UBER', 'LYFT', 'ABNB', 'RBLX', 'HOOD',
  // Industrials & Defense
  'BA', 'CAT', 'HON', 'UPS', 'GE', 'MMM',
  // Energy & Commodities
  'XOM', 'CVX', 'COP', 'SLB', 'EOG',
  // Utilities & REITs
  'NEE', 'DUK', 'SO', 'D', 'AEP', 'AMT', 'PLD', 'CCI', 'EQIX', 'SPG',
  // Materials & Chemicals
  'LIN', 'APD', 'SHW', 'FCX', 'NEM',
  // Telecom
  'T',
  // China ADRs
  'BABA', 'PDD', 'JD', 'BIDU', 'TCEHY', 'NTES', 'BILI', 'BYDDY',
  'IQ', 'YMM', 'FUTU', 'TIGR', 'TAL', 'EDU', 'TME', 'ZH', 'MNSO',
  // Crypto
  'BTC', 'ETH', 'XRP', 'SOL', 'DOGE',
  // Broad market ETFs
  'SPY', 'QQQ', 'VOO', 'VTI', 'DIA', 'IWM',
  // Sector ETFs (SPDR Select Sector + XLB)
  'XLB', 'XLC', 'XLE', 'XLF', 'XLI', 'XLK', 'XLRE', 'XLU', 'XLV', 'XLY',
  // Bond ETFs
  'BND', 'TLT', 'AGG', 'HYG', 'SCHD',
  // Thematic & International ETFs
  'KWEB', 'EWH', 'CIBR', 'CLOU', 'SKYY', 'ARKK', 'ARKG', 'ARKF',
  'ICLN', 'VEA', 'VWO', 'VXUS', 'VIG',
  // Commodity & Currency ETFs
  'GLD', 'SLV', 'USO', 'DBA', 'UUP',
];

const AMBIGUOUS_TICKERS = new Set([
  'META', 'AMD', 'COST', 'V', 'MA', 'DIS', 'PG', 'KO', 'SQ', 'SHOP',
  'COIN', 'NIO', 'SOL', 'SNAP', 'UBER', 'HOOD', 'LI', 'D', 'T', 'C',
  'SO', 'GE', 'HD', 'BA',
]);

const COMPANY_NAMES_EN: Record<string, string> = {
  // Mega-cap tech
  'google': 'GOOGL', 'alphabet': 'GOOGL', 'amazon': 'AMZN', 'apple': 'AAPL',
  'microsoft': 'MSFT', 'tesla': 'TSLA', 'nvidia': 'NVDA', 'netflix': 'NFLX',
  'facebook': 'META', 'meta': 'META', 'intel': 'INTC', 'cisco': 'CSCO',
  'oracle': 'ORCL', 'salesforce': 'CRM', 'adobe': 'ADBE', 'amd': 'AMD',
  'qualcomm': 'QCOM', 'broadcom': 'AVGO', 'tsmc': 'TSM',
  // Semiconductors (extended)
  'texas instruments': 'TXN', 'applied materials': 'AMAT', 'micron': 'MU',
  'kla': 'KLAC', 'lam research': 'LRCX', 'marvell': 'MRVL',
  // Fintech & Payments
  'paypal': 'PYPL', 'palantir': 'PLTR', 'coinbase': 'COIN', 'shopify': 'SHOP',
  'sofi': 'SOFI', 'robinhood': 'HOOD', 'square': 'SQ', 'block': 'SQ',
  'visa': 'V', 'mastercard': 'MA',
  // Finance & Banking
  'berkshire': 'BRK.B', 'berkshire hathaway': 'BRK.B',
  'jpmorgan': 'JPM', 'jp morgan': 'JPM', 'chase': 'JPM',
  'goldman': 'GS', 'goldman sachs': 'GS', 'blackrock': 'BLK',
  'bank of america': 'BAC', 'citigroup': 'C', 'citi': 'C',
  // Consumer
  'walmart': 'WMT', 'disney': 'DIS', 'costco': 'COST', 'starbucks': 'SBUX',
  'coca-cola': 'KO', 'coca cola': 'KO', 'pepsi': 'PEP', 'pepsico': 'PEP',
  'nike': 'NKE', 'mcdonald': 'MCD', 'mcdonalds': 'MCD',
  'procter': 'PG', 'procter & gamble': 'PG', 'p&g': 'PG',
  'home depot': 'HD', 'target': 'TGT', 'lowes': 'LOW', 'lowe\'s': 'LOW',
  // Pharma & Biotech
  'pfizer': 'PFE', 'moderna': 'MRNA', 'johnson & johnson': 'JNJ', 'j&j': 'JNJ',
  'abbvie': 'ABBV', 'merck': 'MRK', 'eli lilly': 'LLY', 'lilly': 'LLY',
  'novo nordisk': 'NVO', 'amgen': 'AMGN', 'gilead': 'GILD',
  'bristol-myers': 'BMY', 'bristol myers': 'BMY', 'astrazeneca': 'AZN',
  'unitedhealth': 'UNH', 'united health': 'UNH',
  // Healthcare Equipment & Life Sciences
  'thermo fisher': 'TMO', 'danaher': 'DHR', 'intuitive surgical': 'ISRG',
  // EV & Clean Energy
  'rivian': 'RIVN', 'lucid': 'LCID', 'enphase': 'ENPH',
  'first solar': 'FSLR', 'solaredge': 'SEDG', 'plug power': 'PLUG',
  'byd': 'BYDDY',
  // Notable growth / momentum
  'microstrategy': 'MSTR', 'super micro': 'SMCI', 'supermicro': 'SMCI',
  'crowdstrike': 'CRWD', 'snapchat': 'SNAP', 'snap': 'SNAP',
  'uber': 'UBER', 'lyft': 'LYFT', 'airbnb': 'ABNB', 'roblox': 'RBLX',
  // Software & Cybersecurity
  'servicenow': 'NOW', 'palo alto': 'PANW', 'palo alto networks': 'PANW', 'snowflake': 'SNOW',
  // Industrials & Defense
  'boeing': 'BA', 'caterpillar': 'CAT', 'honeywell': 'HON',
  'ups': 'UPS', '3m': 'MMM', 'general electric': 'GE',
  // Energy
  'exxon': 'XOM', 'exxonmobil': 'XOM', 'chevron': 'CVX',
  'conocophillips': 'COP', 'schlumberger': 'SLB',
  // Utilities & REITs
  'nextera': 'NEE', 'nextera energy': 'NEE', 'duke energy': 'DUK',
  'american tower': 'AMT', 'prologis': 'PLD',
  // Materials
  'linde': 'LIN', 'freeport': 'FCX', 'freeport-mcmoran': 'FCX', 'newmont': 'NEM',
  // Telecom
  'at&t': 'T', 'att': 'T',
  // China ADRs
  'alibaba': 'BABA', 'pinduoduo': 'PDD', 'baidu': 'BIDU', 'tencent': 'TCEHY',
  'jd': 'JD', 'jd.com': 'JD', 'netease': 'NTES', 'bilibili': 'BILI',
  'iqiyi': 'IQ', 'full truck alliance': 'YMM', 'futu': 'FUTU', 'tiger brokers': 'TIGR',
  'tal education': 'TAL', 'new oriental': 'EDU', 'tencent music': 'TME',
  'zhihu': 'ZH', 'miniso': 'MNSO',
  // Crypto
  'bitcoin': 'BTC', 'ethereum': 'ETH', 'ripple': 'XRP', 'dogecoin': 'DOGE',
  'solana': 'SOL',
  // ETFs (common names)
  'ark innovation': 'ARKK', 'ark genomics': 'ARKG', 'ark fintech': 'ARKF',
  'schwab dividend': 'SCHD',
};

/**
 * Extract ALL tickers from a message (not just the first one).
 * Combines English company names, Chinese company names, known tickers, and $TICKER patterns.
 */
function extractAllTickers(msg: string): Array<{ ticker: string; confidence: number; source: string }> {
  const results: Array<{ ticker: string; confidence: number; source: string }> = [];
  const seen = new Set<string>();

  const add = (ticker: string, confidence: number, source: string) => {
    if (!seen.has(ticker)) {
      seen.add(ticker);
      results.push({ ticker, confidence, source });
    }
  };

  // 1. Chinese company names (highest confidence)
  for (const [name, ticker] of Object.entries(COMPANY_NAMES_ZH)) {
    if (msg.includes(name)) {
      add(ticker, 0.95, `zh:${name}`);
    }
  }

  // 2. English company names
  const lower = msg.toLowerCase();
  for (const [name, ticker] of Object.entries(COMPANY_NAMES_EN)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) {
      add(ticker, 0.95, `en:${name}`);
    }
  }

  // 3. Known tickers
  for (const t of TICKER_LIST) {
    if (seen.has(t)) continue;
    const re = new RegExp(`\\b${t}\\b`);
    if (AMBIGUOUS_TICKERS.has(t)) {
      if (re.test(msg)) add(t, 0.85, 'ticker_exact');
    } else {
      if (re.test(msg.toUpperCase())) add(t, 0.9, 'ticker_ci');
    }
  }

  // 4. $TICKER patterns
  const dollarMatches = msg.matchAll(/\$([A-Z]{1,5})\b/g);
  for (const m of dollarMatches) {
    add(m[1]!, 0.92, 'dollar_sign');
  }

  // Sort by confidence descending
  results.sort((a, b) => b.confidence - a.confidence);
  return results;
}

// ─── S1-2: Per-Segment Entity Extraction & Annotation ───────────────────────

/**
 * S1-2: Extract entities per segment and annotate with roles/relations.
 * Total scan = Σ|segment| = |message|, so O(n) overall.
 */
function buildEntityAnnotations(
  segments: MessageSegment[],
  fullMessage: string,
  allTickers: Array<{ ticker: string; confidence: number; source: string }>,
): EntityAnnotation[] {
  const annotations: EntityAnnotation[] = [];
  const seenTickers = new Set<string>();
  const allTickerValues = allTickers.map((t) => t.ticker);

  // Pass 1: Annotate explicit tickers per segment
  for (const seg of segments) {
    const segTickers = extractAllTickers(seg.text);
    for (const st of segTickers) {
      if (seenTickers.has(st.ticker)) continue;
      seenTickers.add(st.ticker);

      const isFirst = annotations.filter((a) => a.entity_type === 'ticker').length === 0;
      const { role, relation } = inferEntityRole(st.ticker, seg.text, isFirst, allTickerValues);

      annotations.push({
        entity_type: 'ticker',
        value: st.ticker,
        confidence: st.confidence,
        source: st.source,
        segment_index: seg.index,
        role,
        relation,
      });
    }
  }

  // Pass 2: Resolve implicit entities from full message
  const implicitEntities = resolveImplicitEntities(fullMessage);
  for (const ie of implicitEntities) {
    if (seenTickers.has(ie.ticker)) continue;
    seenTickers.add(ie.ticker);

    // Find which segment contains the implicit term
    let segIdx = 0;
    for (const seg of segments) {
      if (seg.text.toLowerCase().includes(ie.source.replace('implicit:', '').toLowerCase()) || seg.text.includes(ie.source.replace('implicit:', ''))) {
        segIdx = seg.index;
        break;
      }
    }

    const isFirst = annotations.filter((a) => a.entity_type === 'ticker').length === 0;
    annotations.push({
      entity_type: ie.entity_type,
      value: ie.ticker,
      confidence: 0.8,
      source: ie.source,
      segment_index: segIdx,
      role: isFirst ? 'subject' : 'benchmark',
      // Implicit entities used as benchmarks get a relation
      ...(annotations.length > 0 && ie.entity_type === 'index'
        ? { relation: { type: 'benchmark_against' as const, target: annotations[0]!.value } }
        : {}),
    });
  }

  // Pass 3: Annotate sectors with segment index
  const sectorResults = extractSectors(fullMessage);
  for (const sr of sectorResults) {
    let segIdx = 0;
    for (const seg of segments) {
      if (seg.text.toLowerCase().includes(sr.matched_keyword.toLowerCase()) || seg.text.includes(sr.matched_keyword)) {
        segIdx = seg.index;
        break;
      }
    }
    annotations.push({
      entity_type: 'sector',
      value: sr.sector.code,
      confidence: sr.confidence,
      source: `sector:${sr.matched_keyword}`,
      segment_index: segIdx,
      role: 'subject',
    });
  }

  return annotations;
}

// ─── S1-3: Complexity Assessment ────────────────────────────────────────────

/**
 * S1-3: Compute multi-factor complexity assessment. O(1) arithmetic.
 */
function assessComplexity(
  tickers: Array<{ ticker: string }>,
  sectors: Array<{ code: string }>,
  segments: MessageSegment[],
  annotations: EntityAnnotation[],
  dialogSubType: DialogSubType,
): ComplexityAssessment {
  let score = 0;
  const factors: string[] = [];

  // Multi-ticker
  if (tickers.length >= 2) {
    score += 0.3;
    factors.push('multi_ticker');
  }
  if (tickers.length >= 4) {
    score += 0.2;
    factors.push('high_entity_count');
  }

  // Cross-sector
  if (sectors.length >= 2) {
    score += 0.2;
    factors.push('cross_sector');
  }

  // Multi-clause
  if (segments.length >= 3) {
    score += 0.15;
    factors.push('multi_clause');
  }

  // Sequential intent
  if (dialogSubType === 'sequential_request') {
    score += 0.15;
    factors.push('sequential_intent');
  }

  // Has comparison relations
  const hasComparison = annotations.some((a) => a.relation?.type === 'compare_with');
  if (hasComparison) {
    score += 0.1;
    factors.push('comparison');
  }

  // Has benchmark relations
  const hasBenchmark = annotations.some((a) => a.relation?.type === 'benchmark_against');
  if (hasBenchmark) {
    score += 0.05;
    factors.push('benchmark');
  }

  // Implicit entities (adds context breadth)
  const hasImplicit = annotations.some((a) => a.source.startsWith('implicit:'));
  if (hasImplicit) {
    score += 0.05;
    factors.push('implicit_entity');
  }

  const level: ComplexityAssessment['complexity_level'] =
    score < 0.2 ? 'simple' :
    score < 0.4 ? 'moderate' :
    score < 0.6 ? 'complex' :
    'multi_step';

  return {
    is_complex: score >= 0.3,
    complexity_level: level,
    complexity_score: Math.round(score * 100) / 100,
    factors,
  };
}

// ─── Main Decomposition Pipeline ────────────────────────────────────────────

/**
 * Decompose a user message into an EnrichedContext.
 *
 * This is the core Phase 1 + Phase 5 algorithm:
 * 1. Segment the message
 * 2. Extract multi-signal from full message (tickers, sectors, styles)
 * 3. Detect dialog act + sub-type from segments (S1-1)
 * 4. Build entity annotations with roles/relations (S1-2)
 * 5. Assess complexity (S1-3)
 *
 * @param message - Raw user message
 * @returns EnrichedContext with all extracted signals
 */
export function decomposeMessage(message: string): EnrichedContext {
  // Step 1: Segment
  const segments = segmentMessage(message);

  // Step 2: Extract tickers (from full message — tickers can span segments)
  const tickers = extractAllTickers(message);

  // Step 3: Extract sectors
  const sectorResults = extractSectors(message);
  const sectors = sectorResults.map((r) => ({
    code: r.sector.code,
    name_en: r.sector.name_en,
    name_zh: r.sector.name_zh,
    confidence: r.confidence,
    etf: r.sector.etf,
    top_tickers: r.sector.top_tickers,
  }));

  // Step 4: Extract style hints
  const styleResults = extractStyleHints(message);
  const style_hints = styleResults.map((r) => ({
    code: r.style.code,
    name_en: r.style.name_en,
    name_zh: r.style.name_zh,
    confidence: r.confidence,
    implied_risk: r.style.implied_risk,
  }));

  // Step 5: Infer style from sector if no explicit style detected
  if (style_hints.length === 0 && sectors.some((s) => s.code === 'technology' || s.code === 'ev' || s.code === 'crypto')) {
    style_hints.push({
      code: 'growth',
      name_en: 'Growth',
      name_zh: '成长',
      confidence: 0.6,
      implied_risk: 'aggressive',
    });
  }

  // Step 6: Determine overall dialog act (weighted by segment position)
  const dialogActs = segments.map((s) => s.dialog_hint ?? 'statement');
  const dialog_act = fuseDialogActs(dialogActs);

  // S1-1: Detect dialog sub-type from full message
  const { sub_type: dialog_sub_type, confidence: dialog_act_confidence } = detectDialogSubType(message, dialog_act);

  // Step 6b: Extract explicit risk preference and time horizon
  const riskResult = extractRiskLevel(message);
  const risk_preference = riskResult?.value ?? null;
  const horizonResult = extractTimeHorizon(message);
  const time_horizon = horizonResult?.value ?? null;

  // S1-2: Build entity annotations with roles and relations
  const entity_annotations = buildEntityAnnotations(segments, message, tickers);

  // S1-3: Complexity assessment
  const complexity = assessComplexity(tickers, sectors, segments, entity_annotations, dialog_sub_type);

  // Backward-compat is_complex
  const is_complex = complexity.is_complex;

  return {
    tickers,
    sectors,
    style_hints,
    risk_preference,
    time_horizon,
    dialog_act,
    dialog_sub_type,
    dialog_act_confidence,
    segments,
    is_complex,
    entity_annotations,
    complexity,
  };
}

/**
 * Fuse dialog acts from multiple segments into a single act.
 * Priority: inquiry > comparison > command > exploration > statement
 */
function fuseDialogActs(acts: Array<MessageSegment['dialog_hint']>): EnrichedContext['dialog_act'] {
  if (acts.includes('inquiry')) return 'inquiry';
  if (acts.includes('comparison')) return 'comparison';
  if (acts.includes('command')) return 'command';
  if (acts.includes('exploration')) return 'exploration';
  return 'statement';
}
