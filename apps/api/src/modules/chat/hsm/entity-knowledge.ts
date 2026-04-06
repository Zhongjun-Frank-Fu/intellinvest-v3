/**
 * Entity Knowledge — Lightweight investment domain knowledge graph.
 *
 * Phase 1: Semantic Precision Upgrade
 *
 * Maps Chinese/English entity names to structured investment concepts:
 *   - Company names → tickers (extends slot-extractor's COMPANY_NAMES)
 *   - Sector vocabulary → standardized sector codes
 *   - Investment style vocabulary → style tags
 *   - Sector → representative tickers (for context enrichment)
 *
 * All lookups are O(1) hash maps. Zero AI tokens.
 */

// ─── Chinese Company Names → Ticker ─────────────────────────────────────────
// Supplements slot-extractor's English-only COMPANY_NAMES

export const COMPANY_NAMES_ZH: Record<string, string> = {
  // ── Mega-cap tech ──
  '苹果': 'AAPL', '微软': 'MSFT', '谷歌': 'GOOGL', '亚马逊': 'AMZN',
  '特斯拉': 'TSLA', '英伟达': 'NVDA', '脸书': 'META', '奈飞': 'NFLX',
  '英特尔': 'INTC', '甲骨文': 'ORCL', '高通': 'QCOM', '博通': 'AVGO',
  '超威': 'AMD', '台积电': 'TSM', '三星': 'SSNLF',
  '思科': 'CSCO', '赛富时': 'CRM', 'Adobe': 'ADBE',
  // ── Semiconductors (extended) ──
  '德州仪器': 'TXN', '应用材料': 'AMAT', '美光': 'MU',
  'KLA': 'KLAC', '拉姆研究': 'LRCX', '迈威尔': 'MRVL',
  // ── Finance & Banking ──
  '摩根': 'JPM', '摩根大通': 'JPM', '高盛': 'GS', '贝莱德': 'BLK',
  '伯克希尔': 'BRK.B', '美国银行': 'BAC', '花旗': 'C', '花旗银行': 'C',
  // ── Consumer ──
  '沃尔玛': 'WMT', '可口可乐': 'KO', '百事': 'PEP', '迪士尼': 'DIS',
  '耐克': 'NKE', '星巴克': 'SBUX', '麦当劳': 'MCD', '宝洁': 'PG',
  '好市多': 'COST', 'Costco': 'COST', '家得宝': 'HD',
  '塔吉特': 'TGT', '劳氏': 'LOW',
  // ── EV & Clean Energy ──
  '蔚来': 'NIO', '小鹏': 'XPEV', '理想': 'LI', '比亚迪': 'BYDDY',
  '瑞维安': 'RIVN', '路西德': 'LCID', 'Enphase': 'ENPH',
  '第一太阳能': 'FSLR', 'SolarEdge': 'SEDG',
  // ── Pharma & Biotech ──
  '辉瑞': 'PFE', '辉瑞制药': 'PFE', '莫德纳': 'MRNA', '莫德纳公司': 'MRNA',
  '强生': 'JNJ', '艾伯维': 'ABBV', '默沙东': 'MRK', '默克': 'MRK',
  '礼来': 'LLY', '诺和诺德': 'NVO', '安进': 'AMGN', '吉利德': 'GILD',
  '联合健康': 'UNH', '百时美施贵宝': 'BMY', '阿斯利康': 'AZN',
  // ── Healthcare Equipment & Life Sciences ──
  '赛默飞': 'TMO', '丹纳赫': 'DHR', '直觉外科': 'ISRG',
  // ── Fintech & Payments ──
  '贝宝': 'PYPL', 'Square': 'SQ', 'Visa': 'V', '万事达': 'MA',
  '帕兰提尔': 'PLTR', 'Coinbase': 'COIN', 'Robinhood': 'HOOD',
  // ── Notable growth / momentum ──
  '微策略': 'MSTR', '超微电脑': 'SMCI', 'CrowdStrike': 'CRWD',
  '优步': 'UBER', '爱彼迎': 'ABNB', 'Snapchat': 'SNAP',
  // ── Software & Cybersecurity ──
  'ServiceNow': 'NOW', '派拓网络': 'PANW', '雪花': 'SNOW',
  // ── Industrials & Defense ──
  '波音': 'BA', '卡特彼勒': 'CAT', '霍尼韦尔': 'HON',
  '联合包裹': 'UPS', '通用电气': 'GE', '3M': 'MMM',
  // ── Energy ──
  '埃克森美孚': 'XOM', '雪佛龙': 'CVX', '康菲石油': 'COP',
  '斯伦贝谢': 'SLB',
  // ── Utilities & REITs ──
  'NextEra': 'NEE', '杜克能源': 'DUK', '美国电塔': 'AMT',
  '安博': 'PLD', 'Prologis': 'PLD',
  // ── Materials ──
  '林德': 'LIN', '自由港': 'FCX', '纽蒙特': 'NEM',
  // ── Telecom ──
  'AT&T': 'T',
  // ── Crypto ──
  '比特币': 'BTC', '以太坊': 'ETH', '瑞波': 'XRP', '狗狗币': 'DOGE',
  '索拉纳': 'SOL',
  // ── China ADRs ──
  '阿里': 'BABA', '阿里巴巴': 'BABA', '拼多多': 'PDD', '京东': 'JD',
  '百度': 'BIDU', '腾讯': 'TCEHY', '网易': 'NTES', '哔哩哔哩': 'BILI',
  '爱奇艺': 'IQ', '满帮': 'YMM', '富途': 'FUTU', '老虎证券': 'TIGR',
  '好未来': 'TAL', '新东方': 'EDU', '腾讯音乐': 'TME', '知乎': 'ZH',
  '名创优品': 'MNSO',
  // ── Sector ETFs ──
  // NOTE: Sector terms like 科技板块 are handled by extractSectors() → SECTOR_VOCAB.
  // Index terms (纳指, 标普, 道指) and asset-class terms (黄金, 白银, 原油, 国债) are
  // handled by IMPLICIT_ENTITIES in message-decomposer.ts with correct entity_type
  // ('index' / 'asset_class'). Do NOT duplicate them here — COMPANY_NAMES_ZH maps
  // everything as entity_type 'ticker', which overrides the correct classification.
  // ── Bond & Thematic (non-implicit only) ──
  '债券基金': 'BND', '清洁能源': 'ICLN',
};

// ─── Sector Vocabulary → Standardized Sector Code ───────────────────────────

export interface SectorMapping {
  code: string;
  name_en: string;
  name_zh: string;
  /** Representative ETF for this sector */
  etf?: string;
  /** Top 5 tickers in this sector */
  top_tickers: string[];
}

export const SECTOR_VOCAB: Record<string, SectorMapping> = {};

// Build reverse-lookup from multiple keywords
const SECTOR_DEFS: Array<{
  keywords: string[];
  mapping: SectorMapping;
}> = [
  {
    keywords: ['科技', 'technology', 'tech', '技术', '芯片', 'chip', 'semiconductor', '半导体', 'ai', '人工智能', 'software', '软件', 'cloud', '云'],
    mapping: { code: 'technology', name_en: 'Technology', name_zh: '科技', etf: 'QQQ', top_tickers: ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'META'] },
  },
  {
    keywords: ['金融', 'finance', 'financial', 'bank', '银行', 'insurance', '保险', 'fintech', '金融科技'],
    mapping: { code: 'financials', name_en: 'Financials', name_zh: '金融', etf: 'XLF', top_tickers: ['JPM', 'BAC', 'GS', 'BLK', 'V'] },
  },
  {
    keywords: ['医疗', 'healthcare', 'health', 'pharma', '制药', 'biotech', '生物', '医药', '医'],
    mapping: { code: 'healthcare', name_en: 'Healthcare', name_zh: '医疗', etf: 'XLV', top_tickers: ['UNH', 'JNJ', 'PFE', 'ABBV', 'LLY'] },
  },
  {
    keywords: ['能源', 'energy', 'oil', '石油', 'gas', '天然气', '新能源', 'clean energy', 'solar', '太阳能', 'renewable'],
    mapping: { code: 'energy', name_en: 'Energy', name_zh: '能源', etf: 'XLE', top_tickers: ['XOM', 'CVX', 'COP', 'SLB', 'EOG'] },
  },
  {
    keywords: ['消费', 'consumer', 'retail', '零售', '电商', 'ecommerce', '奢侈品', 'luxury'],
    mapping: { code: 'consumer', name_en: 'Consumer', name_zh: '消费', etf: 'XLY', top_tickers: ['AMZN', 'TSLA', 'HD', 'MCD', 'NKE'] },
  },
  {
    keywords: ['工业', 'industrial', 'manufacturing', '制造', '航空', 'aerospace', 'defense', '国防'],
    mapping: { code: 'industrials', name_en: 'Industrials', name_zh: '工业', etf: 'XLI', top_tickers: ['CAT', 'BA', 'HON', 'UPS', 'GE'] },
  },
  {
    keywords: ['房地产', 'real estate', 'reit', '地产', 'property'],
    mapping: { code: 'real_estate', name_en: 'Real Estate', name_zh: '房地产', etf: 'XLRE', top_tickers: ['AMT', 'PLD', 'CCI', 'EQIX', 'SPG'] },
  },
  {
    keywords: ['通信', 'communication', 'telecom', '电信', 'media', '媒体', '社交'],
    mapping: { code: 'communication', name_en: 'Communication', name_zh: '通信', etf: 'XLC', top_tickers: ['META', 'GOOGL', 'NFLX', 'DIS', 'T'] },
  },
  {
    keywords: ['材料', 'materials', 'mining', '矿业', '化工', 'chemical'],
    mapping: { code: 'materials', name_en: 'Materials', name_zh: '材料', etf: 'XLB', top_tickers: ['LIN', 'APD', 'SHW', 'FCX', 'NEM'] },
  },
  {
    keywords: ['公用事业', 'utilities', '水电', 'power', '电力'],
    mapping: { code: 'utilities', name_en: 'Utilities', name_zh: '公用事业', etf: 'XLU', top_tickers: ['NEE', 'DUK', 'SO', 'D', 'AEP'] },
  },
  {
    keywords: ['加密', 'crypto', '数字货币', 'blockchain', '区块链', 'defi', 'web3'],
    mapping: { code: 'crypto', name_en: 'Crypto', name_zh: '加密货币', top_tickers: ['BTC', 'ETH', 'XRP', 'SOL', 'DOGE'] },
  },
  {
    keywords: ['电动车', 'ev', '新能源车', 'electric vehicle', '电车'],
    mapping: { code: 'ev', name_en: 'Electric Vehicles', name_zh: '电动车', etf: 'IDRV', top_tickers: ['TSLA', 'NIO', 'RIVN', 'LCID', 'LI'] },
  },
];

// Populate SECTOR_VOCAB from definitions
for (const { keywords, mapping } of SECTOR_DEFS) {
  for (const kw of keywords) {
    SECTOR_VOCAB[kw.toLowerCase()] = mapping;
  }
}

// ─── Investment Style Vocabulary ────────────────────────────────────────────

export interface StyleHint {
  code: string;
  name_en: string;
  name_zh: string;
  /** Implied risk level (for context enrichment) */
  implied_risk?: 'conservative' | 'moderate' | 'aggressive';
}

const STYLE_DEFS: Array<{ keywords: string[]; hint: StyleHint }> = [
  {
    keywords: ['成长', 'growth', '高增长', 'high growth', '增长型'],
    hint: { code: 'growth', name_en: 'Growth', name_zh: '成长', implied_risk: 'aggressive' },
  },
  {
    keywords: ['价值', 'value', '低估', 'undervalued', '价值投资', 'value investing'],
    hint: { code: 'value', name_en: 'Value', name_zh: '价值', implied_risk: 'moderate' },
  },
  {
    keywords: ['红利', 'dividend', '分红', '高股息', 'income', '收益型'],
    hint: { code: 'dividend', name_en: 'Dividend/Income', name_zh: '红利', implied_risk: 'conservative' },
  },
  {
    keywords: ['指数', 'index', '被动', 'passive', 'etf', '定投', 'dca', 'dollar cost'],
    hint: { code: 'index_passive', name_en: 'Index/Passive', name_zh: '指数被动', implied_risk: 'moderate' },
  },
  {
    keywords: ['短线', 'swing', 'day trade', '日内', '波段', 'scalp', '短期交易'],
    hint: { code: 'trading', name_en: 'Active Trading', name_zh: '短线交易', implied_risk: 'aggressive' },
  },
  {
    keywords: ['量化', 'quant', 'algo', '算法', '程序化'],
    hint: { code: 'quant', name_en: 'Quantitative', name_zh: '量化', implied_risk: 'moderate' },
  },
  {
    keywords: ['保守', 'conservative', '稳健', '低风险', '保本', '安全'],
    hint: { code: 'conservative', name_en: 'Conservative', name_zh: '保守', implied_risk: 'conservative' },
  },
  {
    keywords: ['激进', 'aggressive', '高风险', '进取', '冒险'],
    hint: { code: 'aggressive', name_en: 'Aggressive', name_zh: '激进', implied_risk: 'aggressive' },
  },
  {
    keywords: ['平衡', 'balanced', '均衡', '中等风险'],
    hint: { code: 'balanced', name_en: 'Balanced', name_zh: '平衡', implied_risk: 'moderate' },
  },
  {
    keywords: ['esg', '可持续', 'sustainable', 'green', '绿色投资', '社会责任'],
    hint: { code: 'esg', name_en: 'ESG/Sustainable', name_zh: 'ESG可持续', implied_risk: 'moderate' },
  },
];

export const STYLE_VOCAB: Record<string, StyleHint> = {};
for (const { keywords, hint } of STYLE_DEFS) {
  for (const kw of keywords) {
    STYLE_VOCAB[kw.toLowerCase()] = hint;
  }
}

// ─── Extraction Functions ───────────────────────────────────────────────────

/**
 * Extract sectors mentioned in a message.
 * Returns all matched sectors with confidence.
 */
export function extractSectors(msg: string): Array<{ sector: SectorMapping; confidence: number; matched_keyword: string }> {
  const lower = msg.toLowerCase();
  const results: Array<{ sector: SectorMapping; confidence: number; matched_keyword: string }> = [];
  const seen = new Set<string>();

  for (const [keyword, mapping] of Object.entries(SECTOR_VOCAB)) {
    if (seen.has(mapping.code)) continue; // dedupe by sector code
    // Use word boundary for English, direct inclusion for CJK
    const isCJK = /[\u3000-\u9fff]/.test(keyword);
    const matched = isCJK ? lower.includes(keyword) : new RegExp(`\\b${keyword}\\b`).test(lower);
    if (matched) {
      results.push({ sector: mapping, confidence: 0.85, matched_keyword: keyword });
      seen.add(mapping.code);
    }
  }

  return results;
}

/**
 * Extract investment style hints from a message.
 * Returns all matched styles with confidence.
 */
export function extractStyleHints(msg: string): Array<{ style: StyleHint; confidence: number; matched_keyword: string }> {
  const lower = msg.toLowerCase();
  const results: Array<{ style: StyleHint; confidence: number; matched_keyword: string }> = [];
  const seen = new Set<string>();

  for (const [keyword, hint] of Object.entries(STYLE_VOCAB)) {
    if (seen.has(hint.code)) continue;
    const isCJK = /[\u3000-\u9fff]/.test(keyword);
    const matched = isCJK ? lower.includes(keyword) : new RegExp(`\\b${keyword}\\b`).test(lower);
    if (matched) {
      results.push({ style: hint, confidence: 0.75, matched_keyword: keyword });
      seen.add(hint.code);
    }
  }

  return results;
}

/**
 * Resolve a company name (Chinese or English) to a ticker.
 * Extends slot-extractor's COMPANY_NAMES with Chinese coverage.
 */
export function resolveCompanyName(msg: string): Array<{ ticker: string; name: string; confidence: number }> {
  const results: Array<{ ticker: string; name: string; confidence: number }> = [];
  const seen = new Set<string>();

  for (const [name, ticker] of Object.entries(COMPANY_NAMES_ZH)) {
    if (seen.has(ticker)) continue;
    if (msg.includes(name)) {
      results.push({ ticker, name, confidence: 0.95 });
      seen.add(ticker);
    }
  }

  return results;
}
