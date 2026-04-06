/**
 * Slot Extractor — Centralized entity/parameter extraction for HSM v2 Layer 3.
 *
 * Principle: "Semantic understanding and flow control are separated."
 * This module handles UNDERSTANDING only — no state transitions.
 *
 * Consolidates extraction logic from:
 *   - chat-intents.ts (client): extractTicker(), extractAmount()
 *   - strategy-generation.flow.ts: extractParamsFromMessage()
 *
 * All extractions are rule-based (zero AI tokens).
 * AI fallback is optional and budget-guarded.
 */

import { slotFilled, type SemanticEvent } from './events.js';
import { COMPANY_NAMES_ZH } from './entity-knowledge.js';

// ─── Slot Definitions ────────────────────────────────────────────────────────

export interface SlotDefinition {
  name: string;
  type: 'ticker' | 'amount' | 'risk_level' | 'time_horizon' | 'date' | 'goal_title' | 'text' | 'boolean';
  /** Regex patterns for rule-based extraction */
  patterns: RegExp[];
  /** Post-processing: normalize the matched value */
  normalize?: (match: string, fullMessage: string) => unknown;
  /** Confidence when matched by rule */
  rule_confidence: number;
}

// ─── Ticker Data ─────────────────────────────────────────────────────────────

const AMBIGUOUS_TICKERS = new Set([
  'META', 'AMD', 'COST', 'V', 'MA', 'DIS', 'PG', 'KO', 'SQ', 'SHOP',
  'COIN', 'NIO', 'SOL', 'SNAP', 'UBER', 'HOOD', 'LI', 'D', 'T', 'C',
  'SO', 'GE', 'HD', 'BA',
]);

const TICKER_LIST = [
  // Mega-cap tech
  'AAPL', 'MSFT', 'GOOGL', 'GOOG', 'AMZN', 'TSLA', 'META', 'NVDA', 'AMD',
  'NFLX', 'INTC', 'CSCO', 'ORCL', 'CRM', 'ADBE', 'QCOM', 'AVGO', 'TSM',
  // Semiconductors (extended)
  'TXN', 'AMAT', 'MU', 'KLAC', 'LRCX', 'MRVL',
  // Fintech & Payments
  'PYPL', 'SQ', 'SHOP', 'COIN', 'PLTR', 'SOFI', 'V', 'MA', 'HOOD',
  // Finance
  'JPM', 'BAC', 'GS', 'BLK', 'C', 'BRK.B',
  // Consumer
  'WMT', 'DIS', 'COST', 'NKE', 'SBUX', 'MCD', 'PG', 'KO', 'PEP', 'HD',
  'TGT', 'LOW',
  // Healthcare & Pharma
  'UNH', 'JNJ', 'PFE', 'MRNA', 'ABBV', 'MRK', 'LLY', 'NVO', 'AMGN', 'GILD', 'BMY', 'AZN',
  // Healthcare Equipment & Life Sciences
  'TMO', 'DHR', 'ISRG',
  // EV & Clean Energy
  'RIVN', 'LCID', 'NIO', 'XPEV', 'LI', 'ENPH', 'FSLR', 'SEDG', 'PLUG', 'BEP',
  // Software & Cybersecurity
  'NOW', 'PANW', 'SNOW',
  // Notable growth
  'MSTR', 'SMCI', 'CRWD', 'SNAP', 'UBER', 'LYFT', 'ABNB', 'RBLX',
  // Industrials
  'BA', 'CAT', 'HON', 'UPS', 'GE', 'MMM',
  // Energy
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
  // ETFs
  'SPY', 'QQQ', 'VOO', 'VTI', 'DIA', 'IWM',
  'XLB', 'XLC', 'XLE', 'XLF', 'XLI', 'XLK', 'XLRE', 'XLU', 'XLV', 'XLY',
  'BND', 'TLT', 'AGG', 'HYG', 'SCHD', 'ARKK', 'ARKG', 'ARKF',
  'CIBR', 'CLOU', 'SKYY',
  'GLD', 'SLV', 'USO', 'DBA', 'UUP', 'KWEB', 'EWH', 'ICLN', 'VEA', 'VWO', 'VXUS', 'VIG',
];

const COMPANY_NAMES: Record<string, string> = {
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
  // Finance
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
  'first solar': 'FSLR', 'solaredge': 'SEDG', 'plug power': 'PLUG', 'byd': 'BYDDY',
  // Software & Cybersecurity
  'servicenow': 'NOW', 'palo alto': 'PANW', 'palo alto networks': 'PANW', 'snowflake': 'SNOW',
  // Notable growth
  'microstrategy': 'MSTR', 'super micro': 'SMCI', 'supermicro': 'SMCI',
  'crowdstrike': 'CRWD', 'snapchat': 'SNAP', 'snap': 'SNAP',
  'uber': 'UBER', 'lyft': 'LYFT', 'airbnb': 'ABNB', 'roblox': 'RBLX',
  // Industrials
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
  'bitcoin': 'BTC', 'ethereum': 'ETH', 'ripple': 'XRP', 'dogecoin': 'DOGE', 'solana': 'SOL',
  // ETFs (common names)
  'ark innovation': 'ARKK', 'ark genomics': 'ARKG', 'ark fintech': 'ARKF',
  'schwab dividend': 'SCHD',
};

// ─── Core Extraction Functions ───────────────────────────────────────────────

/**
 * Extract a stock ticker from a message (returns first match).
 * Checks: Chinese names → English names → known tickers → $TICKER pattern
 */
export function extractTicker(msg: string): { value: string; confidence: number } | null {
  const lower = msg.toLowerCase();

  // 0. Chinese company names (highest confidence)
  for (const [name, ticker] of Object.entries(COMPANY_NAMES_ZH)) {
    if (msg.includes(name)) {
      return { value: ticker, confidence: 0.95 };
    }
  }

  // 1. English company names (highest confidence — unambiguous)
  for (const [name, ticker] of Object.entries(COMPANY_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) {
      return { value: ticker, confidence: 0.95 };
    }
  }

  // 2. Known tickers
  for (const t of TICKER_LIST) {
    const re = new RegExp(`\\b${t}\\b`);
    if (AMBIGUOUS_TICKERS.has(t)) {
      // Must appear uppercase in original text
      if (re.test(msg)) return { value: t, confidence: 0.85 };
    } else {
      if (re.test(msg.toUpperCase())) return { value: t, confidence: 0.9 };
    }
  }

  // 3. $TICKER pattern
  const dollarMatch = msg.match(/\$([A-Z]{1,5})\b/);
  if (dollarMatch) return { value: dollarMatch[1]!, confidence: 0.92 };

  return null;
}

/**
 * Extract ALL stock tickers from a message (not just the first).
 * Returns deduplicated array sorted by confidence.
 */
export function extractAllTickers(msg: string): Array<{ value: string; confidence: number; source: string }> {
  const results: Array<{ value: string; confidence: number; source: string }> = [];
  const seen = new Set<string>();

  const add = (ticker: string, confidence: number, source: string) => {
    if (!seen.has(ticker)) {
      seen.add(ticker);
      results.push({ value: ticker, confidence, source });
    }
  };

  // Chinese company names
  for (const [name, ticker] of Object.entries(COMPANY_NAMES_ZH)) {
    if (msg.includes(name)) add(ticker, 0.95, `zh:${name}`);
  }

  // English company names
  const lower = msg.toLowerCase();
  for (const [name, ticker] of Object.entries(COMPANY_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) add(ticker, 0.95, `en:${name}`);
  }

  // Known tickers
  for (const t of TICKER_LIST) {
    if (seen.has(t)) continue;
    const re = new RegExp(`\\b${t}\\b`);
    if (AMBIGUOUS_TICKERS.has(t)) {
      if (re.test(msg)) add(t, 0.85, 'ticker_exact');
    } else {
      if (re.test(msg.toUpperCase())) add(t, 0.9, 'ticker_ci');
    }
  }

  // $TICKER patterns
  const dollarMatches = msg.matchAll(/\$([A-Z]{1,5})\b/g);
  for (const m of dollarMatches) add(m[1]!, 0.92, 'dollar_sign');

  results.sort((a, b) => b.confidence - a.confidence);
  return results;
}

/**
 * Extract a monetary amount from a message.
 * Supports: $X,XXX / X万 / Xk / X百万 / X million
 */
export function extractAmount(msg: string): { value: number; raw: string; confidence: number } | null {
  // Pattern: $1,234.56 or 1,234 or 50k or 100万 or 5百万
  const patterns: Array<{ re: RegExp; transform: (m: RegExpMatchArray) => number }> = [
    { re: /\$?([\d,]+(?:\.\d+)?)\s*(?:million|百万)/i, transform: m => parseFloat(m[1]!.replace(/,/g, '')) * 1_000_000 },
    { re: /\$?([\d,]+(?:\.\d+)?)\s*(?:k|千)/i, transform: m => parseFloat(m[1]!.replace(/,/g, '')) * 1_000 },
    { re: /\$?([\d,]+(?:\.\d+)?)\s*万/i, transform: m => parseFloat(m[1]!.replace(/,/g, '')) * 10_000 },
    { re: /\$([\d,]+(?:\.\d+)?)/, transform: m => parseFloat(m[1]!.replace(/,/g, '')) },
    { re: /\b(\d{1,3}(?:,\d{3})+(?:\.\d+)?)\b/, transform: m => parseFloat(m[1]!.replace(/,/g, '')) },
  ];

  for (const { re, transform } of patterns) {
    const match = msg.match(re);
    if (match) {
      const value = transform(match);
      if (value >= 1) return { value, raw: match[0], confidence: 0.9 };
    }
  }

  return null;
}

/**
 * Extract risk tolerance level.
 * Returns: 'conservative' | 'moderate' | 'aggressive'
 */
export function extractRiskLevel(msg: string): { value: string; confidence: number } | null {
  const m = msg.toLowerCase();
  if (/(?:\b|^)(conservative|cautious)(?:\b|$)/.test(m) || /(?:保守|低风险|稳健型)/.test(msg)) return { value: 'conservative', confidence: 0.9 };
  if (/(?:\b|^)(moderate|balanced)(?:\b|$)/.test(m) || /(?:稳健|中等|平衡)/.test(msg)) return { value: 'moderate', confidence: 0.9 };
  if (/(?:\b|^)(aggressive|growth)(?:\b|$)/.test(m) || /(?:激进|高风险|进取)/.test(msg)) return { value: 'aggressive', confidence: 0.85 };
  return null;
}

/**
 * Extract investment time horizon.
 * Returns: 'short' | 'medium' | 'long'
 */
export function extractTimeHorizon(msg: string): { value: string; confidence: number } | null {
  const m = msg.toLowerCase();
  if (/(?:\b|^)(short|1-3)(?:\b|$)/.test(m) || /(?:短期|一到三|1.?3年)/.test(msg)) return { value: 'short', confidence: 0.9 };
  if (/(?:\b|^)(medium|3-7)(?:\b|$)/.test(m) || /(?:中期|三到七|中长期|3.?7年)/.test(msg)) return { value: 'medium', confidence: 0.9 };
  if (/(?:\b|^)(long|long.?term|10\+)(?:\b|$)/.test(m) || /(?:长期|七年|十年|退休)/.test(msg)) return { value: 'long', confidence: 0.85 };
  return null;
}

/**
 * Extract a goal title from a message.
 * Looks for patterns like "goal is X", "目标是X", or common goal names.
 *
 * Matching priority:
 *   1. Explicit naming: "goal is Retirement Fund", "目标叫退休基金"
 *   2. Goal-type phrases: "退休基金目标", "a retirement goal"
 *   3. Known keywords: "退休", "retirement", "买房"
 */
export function extractGoalTitle(msg: string): { value: string; confidence: number } | null {
  // 1. Explicit patterns: "goal is X", "目标是X", "目标叫X", "名字是X"
  const explicitPatterns = [
    /(?:目标是|goal\s+is|目标叫|目标名[称字]?(?:是|叫)|goal\s+name\s+is|for)\s*[：:"""]?\s*(.+?)(?:[，。,.""\n]|$)/i,
  ];
  for (const p of explicitPatterns) {
    const match = msg.match(p);
    if (match?.[1]?.trim()) return { value: match[1].trim(), confidence: 0.85 };
  }

  // 2. Goal-type phrases: "退休基金目标", "create a retirement goal"
  const goalPhrasePatterns = [
    /(?:创建|设立|新建|建立|create|set\s+up|make)\s*(?:一个|个)?\s*(.{2,15}?)(?:目标|基金|计划|goal|fund|plan)/i,
    /(.{2,15}?)(?:目标|基金|计划|goal|fund|plan)\s*(?:创建|设立|设置)/i,
  ];
  for (const p of goalPhrasePatterns) {
    const match = msg.match(p);
    if (match?.[1]?.trim()) {
      const raw = match[1].trim();
      // Clean up: remove leading "的", "a", "an", "my"
      const cleaned = raw.replace(/^(?:的|a\s+|an\s+|my\s+)/i, '').trim();
      if (cleaned.length >= 2) return { value: cleaned, confidence: 0.8 };
    }
  }

  // 3. Known goal type keywords → canonical English titles
  const goalKeywords: Record<string, string> = {
    '退休': 'Retirement Fund', 'retirement': 'Retirement Fund',
    '买房': 'House Down Payment', 'house': 'House Down Payment', 'down payment': 'House Down Payment',
    '教育': 'Education Fund', 'education': 'Education Fund', 'college': 'Education Fund',
    '应急': 'Emergency Fund', 'emergency': 'Emergency Fund',
    '储蓄': 'Savings', 'savings': 'Savings',
    '养老': 'Retirement Fund', '创业': 'Business Fund', 'business': 'Business Fund',
    '旅行': 'Travel Fund', 'travel': 'Travel Fund', 'vacation': 'Travel Fund',
    '子女': 'Children Education Fund', '婚礼': 'Wedding Fund', 'wedding': 'Wedding Fund',
    '投资': 'Investment Goal', 'investment': 'Investment Goal',
    '财务自由': 'Financial Freedom', 'financial freedom': 'Financial Freedom',
  };
  const lower = msg.toLowerCase();
  for (const [keyword, title] of Object.entries(goalKeywords)) {
    if (lower.includes(keyword)) return { value: title, confidence: 0.75 };
  }

  return null;
}

/**
 * Extract a date from a message.
 * Supports: YYYY-MM-DD, MM/DD/YYYY, DD/MM/YYYY, Chinese dates, "3 years", "5年后", "2030"
 *
 * Priority order (most specific first):
 *   1. ISO date (YYYY-MM-DD)
 *   2. Chinese full date (2026年5月1日)
 *   3. Chinese year-month (2026年5月)
 *   4. US date format (MM/DD/YYYY or M/D/YYYY)
 *   5. Relative "by May 2026", "before 2026-05"
 *   6. Relative "N years" / "N年后"
 *   7. Year only (2026) — lowest priority to avoid swallowing partial Chinese dates
 */
export function extractDate(msg: string): { value: string; confidence: number } | null {
  // 1. ISO date: 2026-05-01
  const isoMatch = msg.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return { value: isoMatch[1]!, confidence: 0.95 };

  // 2. Chinese full date: 2026年5月1日 / 2026年05月01日
  const zhFullMatch = msg.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (zhFullMatch) {
    const [, y, m, d] = zhFullMatch;
    return { value: `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`, confidence: 0.95 };
  }

  // 3. Chinese year-month: 2026年5月 (without day)
  const zhYmMatch = msg.match(/(\d{4})\s*年\s*(\d{1,2})\s*月(?!\s*\d)/);
  if (zhYmMatch) {
    const [, y, m] = zhYmMatch;
    return { value: `${y}-${m!.padStart(2, '0')}-01`, confidence: 0.9 };
  }

  // 4. US date: 05/01/2026 or 5/1/2026
  const usDateMatch = msg.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (usDateMatch) {
    const [, m, d, y] = usDateMatch;
    const month = parseInt(m!, 10);
    const day = parseInt(d!, 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { value: `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`, confidence: 0.9 };
    }
  }

  // 5. English month patterns: "by May 2026", "before June 1, 2026"
  const MONTHS: Record<string, string> = {
    january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
    july: '07', august: '08', september: '09', october: '10', november: '11', december: '12',
    jan: '01', feb: '02', mar: '03', apr: '04', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const enMonthDayMatch = msg.match(/(?:by|before|until|on)\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/i);
  if (enMonthDayMatch) {
    const monthStr = enMonthDayMatch[1]!.toLowerCase();
    const day = enMonthDayMatch[2]!;
    const year = enMonthDayMatch[3] ?? String(new Date().getFullYear());
    const monthNum = MONTHS[monthStr];
    if (monthNum) {
      return { value: `${year}-${monthNum}-${day.padStart(2, '0')}`, confidence: 0.9 };
    }
  }

  // 6. Relative: "N years" / "N年后"
  const relMatch = msg.match(/(\d+)\s*(?:years?|年)\s*(?:later|from now|后|以后)?/i);
  if (relMatch) {
    const years = parseInt(relMatch[1]!, 10);
    const target = new Date();
    target.setFullYear(target.getFullYear() + years);
    return { value: target.toISOString().split('T')[0]!, confidence: 0.75 };
  }

  // 7. Chinese year only: 2026年 (no month follows)
  const zhYearOnlyMatch = msg.match(/(\d{4})\s*年(?!\s*\d)/);
  if (zhYearOnlyMatch) {
    return { value: `${zhYearOnlyMatch[1]}-12-31`, confidence: 0.8 };
  }

  // 8. Year only (lowest priority): 2026
  const yearMatch = msg.match(/\b(20[2-9]\d)\b/);
  if (yearMatch) {
    // Make sure it's not part of a Chinese date that we might have missed
    const idx = msg.indexOf(yearMatch[1]!);
    const afterYear = msg.slice(idx + yearMatch[1]!.length);
    if (/^\s*年/.test(afterYear)) {
      // "2026年..." — Chinese date, but month parsing above didn't match
      // Return year-end as fallback
      return { value: `${yearMatch[1]}-12-31`, confidence: 0.7 };
    }
    return { value: `${yearMatch[1]}-12-31`, confidence: 0.8 };
  }

  return null;
}

/**
 * Detect confirmation/negation from user input.
 * Returns: { affirmed: boolean, confidence: number } or null
 */
export function extractConfirmation(msg: string): { affirmed: boolean; confidence: number } | null {
  const m = msg.toLowerCase().trim();

  // Affirmative patterns (English with \b, Chinese without \b since \b doesn't support CJK)
  if (/^(yes|yeah|yep|sure|ok|okay|confirm|go ahead|do it|proceed|y)\b/.test(m) ||
      /^(是的?|好的?|可以|没问题|确认|继续|对的?|嗯|行)/.test(m)) {
    return { affirmed: true, confidence: 0.95 };
  }

  // Negative patterns
  if (/^(no|nope|nah|cancel|don'?t|stop|n)\b/.test(m) ||
      /^(不|不要|不是|取消|别|算了)/.test(m)) {
    return { affirmed: false, confidence: 0.9 };
  }

  return null;
}

// ─── Unified Slot Extraction Pipeline ────────────────────────────────────────

export interface SlotExtractionResult {
  /** Extracted slots with confidence */
  slots: Record<string, { value: unknown; confidence: number; source: 'rule' }>;
  /** SemanticEvents produced */
  events: SemanticEvent[];
}

/**
 * Run the full slot extraction pipeline on a user message.
 * Tries all extractors, returns slots that matched.
 * Zero AI tokens consumed.
 *
 * Phase 1 upgrade: Multi-ticker extraction + sector/style enrichment.
 *
 * @param message - Raw user message
 * @param existingParams - Already-filled parameters (to skip redundant extraction)
 * @param targetSlots - If provided, only extract these specific slots
 */
export function extractSlots(
  message: string,
  existingParams: Record<string, unknown> = {},
  targetSlots?: string[],
): SlotExtractionResult {
  const slots: SlotExtractionResult['slots'] = {};
  const events: SemanticEvent[] = [];

  // ── Phase 1: Multi-ticker extraction ──
  // Always extract tickers as an array (tickers[]), and also populate legacy single ticker slot
  if (!targetSlots || targetSlots.includes('ticker') || targetSlots.includes('tickers')) {
    const allTickers = extractAllTickers(message);

    if (allTickers.length > 0) {
      // New: tickers array slot (all matched tickers)
      const tickerValues = allTickers.map((t) => t.value);
      slots['tickers'] = { value: tickerValues, confidence: allTickers[0]!.confidence, source: 'rule' };
      events.push(slotFilled('tickers', tickerValues, allTickers[0]!.confidence, 'rule', true));

      // Legacy: single ticker slot (first/highest confidence)
      if (existingParams['ticker'] === undefined || existingParams['ticker'] === null) {
        slots['ticker'] = { value: allTickers[0]!.value, confidence: allTickers[0]!.confidence, source: 'rule' };
        events.push(slotFilled('ticker', allTickers[0]!.value, allTickers[0]!.confidence, 'rule', true));
      }
    }
  }

  // ── Standard single-value extractors ──
  const extractors: Array<{ name: string; fn: (msg: string) => { value: unknown; confidence: number } | null }> = [
    { name: 'amount', fn: (m) => { const r = extractAmount(m); return r ? { value: r.value, confidence: r.confidence } : null; } },
    { name: 'risk_tolerance', fn: extractRiskLevel },
    { name: 'investment_horizon', fn: extractTimeHorizon },
    { name: 'goal_title', fn: extractGoalTitle },
    { name: 'target_date', fn: extractDate },
  ];

  for (const { name, fn } of extractors) {
    if (targetSlots && !targetSlots.includes(name)) continue;
    if (existingParams[name] !== undefined && existingParams[name] !== null) continue;

    const result = fn(message);
    if (result) {
      slots[name] = { value: result.value, confidence: result.confidence, source: 'rule' };
      events.push(slotFilled(name, result.value, result.confidence, 'rule', true));
    }
  }

  return { slots, events };
}

/**
 * Extract parameters specifically for strategy generation.
 * Backward-compatible with the old extractParamsFromMessage() in strategy-generation.flow.ts.
 */
export function extractStrategyParams(
  message: string,
  existingParams: Record<string, unknown>,
): Record<string, unknown> {
  const { slots } = extractSlots(message, existingParams, [
    'goal_title', 'risk_tolerance', 'investment_horizon', 'target_amount', 'amount',
  ]);

  const updates: Record<string, unknown> = {};
  for (const [name, { value }] of Object.entries(slots)) {
    if (name === 'amount') {
      updates.target_amount = String(value);
    } else {
      updates[name] = value;
    }
  }

  return updates;
}
