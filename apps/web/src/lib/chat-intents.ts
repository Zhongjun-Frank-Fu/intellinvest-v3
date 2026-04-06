// ─── Ticker list ───
const AMBIGUOUS_TICKERS = new Set(['META','AMD','COST','V','MA','DIS','PG','KO','SQ','SHOP','COIN','NIO','SOL']);
const TICKER_LIST = ['AAPL','MSFT','GOOGL','GOOG','AMZN','TSLA','META','NVDA','AMD','NFLX','SPY','QQQ','VOO','VTI','JPM','BAC','WMT','DIS','COST','V','MA','UNH','JNJ','PG','KO','PEP','INTC','CSCO','ORCL','CRM','ADBE','PYPL','SQ','SHOP','COIN','PLTR','SOFI','RIVN','LCID','NIO','BTC','ETH','XRP','SOL','DOGE'];

// Common company name → ticker mappings
const COMPANY_NAMES: Record<string, string> = {
  'google': 'GOOGL', 'alphabet': 'GOOGL', 'amazon': 'AMZN', 'apple': 'AAPL',
  'microsoft': 'MSFT', 'tesla': 'TSLA', 'nvidia': 'NVDA', 'netflix': 'NFLX',
  'facebook': 'META', 'paypal': 'PYPL', 'palantir': 'PLTR', 'coinbase': 'COIN',
  'shopify': 'SHOP', 'walmart': 'WMT', 'disney': 'DIS', 'intel': 'INTC',
  'oracle': 'ORCL', 'salesforce': 'CRM', 'adobe': 'ADBE', 'rivian': 'RIVN',
  'bitcoin': 'BTC', 'ethereum': 'ETH', 'ripple': 'XRP', 'dogecoin': 'DOGE',
};

export function extractTicker(msg: string): string | null {
  // Check company names first (case-insensitive)
  const lower = msg.toLowerCase();
  for (const [name, ticker] of Object.entries(COMPANY_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) return ticker;
  }
  for (const t of TICKER_LIST) {
    const re = new RegExp(`\\b${t}\\b`);
    if (AMBIGUOUS_TICKERS.has(t)) {
      // Must appear uppercase in original text
      if (re.test(msg)) return t;
    } else {
      // Case-insensitive OK for unambiguous tickers
      if (re.test(msg.toUpperCase())) return t;
    }
  }
  // Fallback: match $TICKER pattern
  const dollarMatch = msg.match(/\$([A-Z]{1,5})\b/);
  if (dollarMatch) return dollarMatch[1]!;
  return null;
}

export function extractAmount(msg: string): string | null {
  const match = msg.match(/\$[\d,]+(?:\.\d+)?|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?|\b\d+k\b/i);
  return match ? match[0] : null;
}

/** Detect user intent from message keywords. Returns a template key or null. */
export function detectIntent(msg: string): string | null {
  const m = msg.toLowerCase();

  // ── Greetings & meta (highest priority — short-circuit) ──
  // Note: \b doesn't work after CJK chars, so split EN (\b) and CJK ($ or lookahead)
  if (/^(hi|hello|hey|yo|sup)\b/.test(m.trim()) || /^(你好|嗨|哈喽|早上好|晚上好)/.test(m.trim())) return 'greeting';
  if (m.includes('what can you do') || m.includes('how to start') || m.includes('你能做什么') || m.includes('怎么开始')) return 'general-help';
  if (m.includes('thank') || m.includes('谢谢') || m.includes('thanks')) return 'thanks';

  // ── Education / explainer ──
  // Skip education if the message contains domain-specific keywords that should route elsewhere
  const _isEduPattern = /\b(what is|what are|explain|teach me|how does|how do|tell me about|define)\b/.test(m) || m.includes('什么是') || m.includes('解释') || m.includes('教我') || m.includes('是什么意思');
  const _hasTicker = extractTicker(msg);
  const _hasDomainKeyword = /\b(risk|market|news|headline|task|action items?|sentiment|portfolio|holding|sector|earning|revenue|compliance|rebalance|drawdown|stress test|momentum|stock|economic|economy|cycle|inflation|debt|outlook)\b/.test(m) || /新闻|头条|风险|市场|任务|待办|情绪|板块|财报|合规|动量|股票|经济/.test(m);
  const _hasPossessive = /\b(my|our|the|current|today|this)\b/.test(m) || m.includes('right now');
  if (_isEduPattern && !m.includes('vix') && !_hasTicker && !_hasDomainKeyword) return 'education';
  // "what is market sentiment?" (definitional, no possessive) → still education
  if (_isEduPattern && !_hasTicker && _hasDomainKeyword && !_hasPossessive && /^(what is |what are |explain |define |teach me about )/.test(m.trim())) return 'education';
  // "what is AAPL" / "explain TSLA" → analyze-stock (ticker present + education phrasing)
  if (_isEduPattern && _hasTicker) return 'analyze-stock';

  // ── Specific chart types (before generic "chart") ──
  if (m.includes('candlestick') || m.includes('k线') || m.includes('蜡烛')) return 'chart-candlestick';
  if (m.includes('ohlc') || m.includes('柱状图') || m.includes('open high low')) return 'chart-ohlc';
  if (m.includes('renko') || m.includes('砖型') || m.includes('brick')) return 'chart-renko';
  if (m.includes('heikin') || m.includes('平均k') || m.includes('平均线')) return 'chart-heikin-ashi';
  if (m.includes('footprint') || m.includes('足迹') || m.includes('order flow') || m.includes('订单流')) return 'chart-footprint';
  if (m.includes('kagi') || m.includes('卡吉') || m.includes('阴阳线')) return 'chart-kagi';
  // Generic chart keywords → default to candlestick
  if (m.includes('走势图') || m.includes('价格图') || m.includes('行情图') || m.includes('股价图') || m.includes('蜡烛图')) return 'chart-candlestick';
  if (/\b(chart|图表)\b/.test(m) && _hasTicker) return 'chart-candlestick';
  if (/走势|怎么走|最近走势|画个图|看.*图/.test(m) && _hasTicker) return 'chart-candlestick';

  // ── Goal setting / list / advice (FEAT-8: now routed to goal handler for create/list/progress/update) ──
  // "create/build strategy for retirement" → strategy wins over goal
  if ((m.includes('strategy') || m.includes('策略')) && (m.includes('retire') || m.includes('退休'))) return 'generate-strategy';
  // Goal advice: "analyze my goal", "is my goal feasible", "suggest adjustments for my goal"
  if ((m.includes('goal') || m.includes('目标')) && (/\b(advice|advise|suggest|feasible|assess|analyze|帮我看看)\b/.test(m) || /分析|建议|可行|评估|怎么样/.test(m))) return 'goal-advice';
  // Goal progress check: now handled by goal handler (not portfolio-review)
  if (/\b(on track|progress|how am i doing)\b/.test(m) && (m.includes('goal') || m.includes('retire') || m.includes('目标') || m.includes('退休'))) return 'goal-progress';
  // Goal list / show goals
  if (/\b(my goals?|list goals?|show goals?)\b/.test(m) || m.includes('我的目标') || m.includes('目标列表') || m.includes('有哪些目标') || m.includes('看看目标')) return 'goal-list';
  // Goal update / modify
  if ((m.includes('goal') || m.includes('目标')) && (/\b(update|change|modify|mark|abandon|cancel)\b/.test(m) || /完成|放弃|修改|更新|改/.test(m) || m.includes('标记完成') || m.includes('取消目标'))) return 'goal-edit';
  // Emergency fund
  if (m.includes('emergency fund') || m.includes('应急') || m.includes('紧急储备')) return 'goal-setting';
  // Goal creation (default goal keywords)
  if (m.includes('goal') || m.includes('retire') || m.includes('save for') || m.includes('saving for') || m.includes('目标') || m.includes('退休') || m.includes('存钱') || m.includes('education fund') || m.includes('house') || m.includes('买房')) return 'goal-setting';

  // ── Portfolio + compare → portfolio-review (benchmark comparison, not stock-vs-stock) ──
  if (/\bportfolio\b/.test(m) && /\bcompare\b/.test(m)) return 'portfolio-review';
  // ── Personal sector diversification → portfolio-review (not sector heatmap) ──
  if (/\b(my|our|am i|i am)\b/.test(m) && m.includes('sector') && /\b(diversif|allocat|spread|balance)/.test(m)) return 'portfolio-review';

  // ── Comparison (requires evidence of 2+ items: "vs", "versus", "which is better", or "compare...with/to/and") ──
  if (/\bvs\.?\b|\bversus\b|\bwhich is better\b/.test(m) || m.includes('对比') || m.includes('哪个好') || (/\bcompare\b/.test(m) && /\b(with|to|and|against|or)\b/.test(m)) || (m.includes('比较') && /[和与跟]/.test(m))) return 'comparison';
  // "compare AAPL" (single ticker + compare but no preposition) → stock analysis
  if (/\bcompare\b/.test(m) && extractTicker(msg)) return 'analyze-stock';

  // ── Fear / concern ──
  if (m.includes('worried') || m.includes('crash') || m.includes('recession') || m.includes('bear market') || m.includes('losing money') || m.includes('担心') || m.includes('崩盘') || m.includes('熊市') || m.includes('亏钱') || m.includes('scared') || m.includes('afraid')) return 'fear-concern';

  // ── Strategy: generate vs refine (BEFORE risk — "adjust strategy for risk" should be refine, not risk) ──
  if (m.includes('strategy') && (m.includes('generate') || m.includes('create') || m.includes('new') || m.includes('build'))) return 'generate-strategy';
  if (m.includes('策略') && (m.includes('生成') || m.includes('创建') || m.includes('新') || m.includes('构建') || m.includes('制定') || m.includes('做'))) return 'generate-strategy';
  // Standalone strategy creation phrases (no "策略" keyword needed)
  if (m.includes('帮我规划投资') || m.includes('投资计划') || m.includes('资产配置方案') || m.includes('投资方案') || m.includes('帮我做一个投资')) return 'generate-strategy';
  if (m.includes('investment plan') || m.includes('build a portfolio') || m.includes('make me a plan')) return 'generate-strategy';
  if (m.includes('strategy') && (m.includes('refine') || m.includes('improve') || m.includes('optimize') || m.includes('adjust') || m.includes('reduce') || m.includes('drawdown'))) return 'strategy-refine';
  if (m.includes('策略') && (m.includes('优化') || m.includes('改进') || m.includes('调整'))) return 'strategy-refine';
  // Tactic list: "show tactics", "策略战术", "show steps for strategy"
  if ((m.includes('tactic') || m.includes('战术') || m.includes('执行步骤')) && (m.includes('list') || m.includes('show') || m.includes('all') || m.includes('查看') || m.includes('列出'))) return 'tactic-list';
  // Tactic detail: "tactic detail", "战术详情"
  if ((m.includes('tactic') || m.includes('战术')) && (m.includes('detail') || m.includes('explain') || m.includes('详情') || m.includes('解释'))) return 'tactic-detail';
  // Generic tactic keyword → list
  if (m.includes('tactic') || m.includes('战术') || m.includes('执行步骤')) return 'tactic-list';
  // "reduce drawdown/risk/exposure" without "strategy" → still action-oriented refinement
  if (/\breduce\b/.test(m) && /\b(drawdown|risk|exposure|volatility)\b/.test(m)) return 'strategy-refine';
  // Backtest → dedicated backtest intent
  if (m.includes('backtest') || m.includes('back test') || m.includes('回测')) return 'backtest';

  // ── Risk analysis ──
  // Rate sensitivity questions → risk-analysis (before portfolio catches "portfolio" keyword)
  if (/\brate hikes?\b|\binterest rates?\b|\brate.?sensiti|\brate.?exposure/.test(m)) return 'risk-analysis';
  if (m.includes('risk') || m.includes('value at risk') || m.includes('stress test') || m.includes('drawdown') || m.includes('风险') || m.includes('压力测试') || m.includes('回撤')) return 'risk-analysis';

  // ── Rebalance ──
  if (m.includes('rebalance') || m.includes('drift') || m.includes('再平衡') || m.includes('偏离')) return 'rebalance';

  // ── News (before earnings — "news about earnings" should route to news) ──
  // "analyze news" / "news analysis" / "分析新闻" → LLM deep analysis
  if ((m.includes('news') || m.includes('新闻')) && (m.includes('analy') || m.includes('impact') || m.includes('分析') || m.includes('影响'))) return 'news-analysis';
  // "latest news" / "market news" / "最新新闻" / "市场新闻" → raw API news feed
  if ((m.includes('news') || m.includes('新闻') || m.includes('头条')) && (m.includes('latest') || m.includes('recent') || m.includes('market') || m.includes('最新') || m.includes('���场') || m.includes('show'))) return 'market-news';
  // General "news" / "headlines" fallback → AI synthesized impact
  if ((m.includes('news') || m.includes('headline') || m.includes('新闻') || m.includes('头条')) && !m.includes('heatmap')) return 'analyze-news';

  // ── Earnings ──
  if (m.includes('earnings') || m.includes('eps') || m.includes('revenue') || m.includes('quarterly') || m.includes('财报') || m.includes('收入') || m.includes('季度')) return 'earnings-analysis';

  // ── Tasks (FEAT-9: expanded for complete/skip/summary sub-intents) ──
  if (/what (should|do) i do|what to do (today|next|now)/i.test(m) || m.includes('今天做什么') || m.includes('该做什么') || m.includes('今天有什么')) return 'today-tasks';
  if (/\b(complete|done|finish|skip)\b/.test(m) && (m.includes('task') || m.includes('任务'))) return 'generate-tasks';
  if (/跳过|完成了|做完了|标记完成/.test(m) && (m.includes('任务') || m.includes('task'))) return 'generate-tasks';
  // Task summary / progress: "task summary", "任务进度", "这周完成率"
  if (/\b(summary|progress)\b/.test(m) && (m.includes('task') || m.includes('任务'))) return 'task-summary';
  if (/进度|进展|完成率|汇总/.test(m) && (m.includes('任务') || m.includes('这周') || m.includes('本周') || m.includes('今天') || m.includes('本月'))) return 'task-summary';
  if (m.includes('task') || m.includes('todo') || m.includes('action item') || m.includes('待办') || m.includes('任务')) return 'generate-tasks';

  // ── Stock analysis ──
  // "Is NVDA overvalued?" — ticker + valuation → stock analysis (not market-analysis)
  if (/\b(overvalued|undervalued|valuation|fair value)\b/.test(m) && extractTicker(msg)) return 'analyze-stock';
  if ((m.includes('stock') || m.includes('technical') || /\b(support|resistance)\s+(level|line|zone)/i.test(m) || m.includes('analyze') || m.includes('analysis') || m.includes('分析') || /\b(buy|sell)\b/.test(m) || /\$[A-Z]{1,5}\b/.test(msg)) && !m.includes('news') && !m.includes('sector') && extractTicker(msg)) return 'analyze-stock';

  // ── Momentum (rsi/macd need word-boundary to avoid false-positives like "diversification") ──
  // RSI/MACD + specific ticker → stock analysis (not broad market scan)
  if ((/\brsi\b/.test(m) || /\bmacd\b/.test(m)) && extractTicker(msg)) return 'analyze-stock';
  if (m.includes('momentum') || m.includes('scanner') || /\brsi\b/.test(m) || /\bmacd\b/.test(m) || m.includes('signal') || m.includes('动量') || m.includes('信号')) return 'momentum-scan';

  // ── P-04: Dividend analysis (before sector — "dividend yield" is not sector) ──
  if (m.includes('dividend') || m.includes('yield') || m.includes('payout') || m.includes('股息') || m.includes('分红')) return 'dividend-analysis';

  // ── P-04: ETF analysis (before sector — "ETF holdings" is not sector heatmap) ──
  if ((m.includes('etf') && (m.includes('break') || m.includes('holding') || m.includes('analyz') || m.includes('what') || m.includes('compar'))) || m.includes('etf分析') || m.includes('etf持仓')) return 'etf-analysis';

  // ── Sector analysis (fixed: removed "flow" alone) ──
  if (m.includes('sector') || m.includes('heatmap') || m.includes('rotation') || m.includes('板块') || m.includes('行业') || m.includes('热力图') || (m.includes('fund') && m.includes('flow'))) return 'sector-analysis';

  // ── Reports ──
  // Report comparison: "compare reports", "对比上周报告" (must be before generic report)
  if ((m.includes('report') || m.includes('报告')) && (m.includes('compare') || m.includes('vs') || m.includes('对比') || m.includes('比较'))) return 'report-comparison';
  // Report list: "show reports", "查看报告", "报告列表"
  if ((m.includes('report') || m.includes('报告')) && (m.includes('list') || m.includes('show') || m.includes('view') || m.includes('my') || m.includes('all') || m.includes('查看') || m.includes('看看') || m.includes('列表'))) return 'report-list';
  // Generate report: "generate report", "生成周报"
  if (m.includes('report') || m.includes('performance') || m.includes('attribution') || m.includes('报告') || m.includes('业绩') || m.includes('周报') || m.includes('月报') || m.includes('日报')) return 'generate-report';

  // ── Compliance ──
  if (m.includes('compliance') || m.includes('audit') || m.includes('regulation') || /wash.?sale/.test(m) || m.includes('合规') || m.includes('审计') || m.includes('监管')) return 'compliance-check';

  // ── Market analysis ──
  if (m.includes('market') || m.includes('sentiment') || m.includes('vix') || m.includes('overvalued') || m.includes('undervalued') || /good time to (invest|buy)/.test(m) || m.includes('市场') || m.includes('情绪')) return 'market-analysis';

  // ── Portfolio review ──
  if (/\bbeta\b/.test(m) && !m.includes('strategy')) return 'risk-analysis';

  // ── P-04: Allocation review (before portfolio-review — "asset allocation" is specific) ──
  if ((m.includes('allocat') && !m.includes('strategy')) || m.includes('资产配置') || m.includes('配置比例')) return 'allocation-review';

  if (m.includes('portfolio') || m.includes('holding') || m.includes('diversif') || m.includes('concentrated') || m.includes('concentration') || m.includes('allocation') || m.includes('组合') || m.includes('持仓') || m.includes('分散') || m.includes('集中') || m.includes('配置')) return 'portfolio-review';

  // ── Broad stock analysis (chart keywords handled above in chart section) ──
  if (m.includes('stock') || m.includes('technical') || m.includes('股票')) return 'analyze-stock';
  if ((m.includes('chart') || m.includes('图表')) && !_hasTicker) return 'analyze-stock';

  // ── Fallback: "plan" → tasks, actionable invest → market, generic invest → help ──
  if (m.includes('action plan') || m.includes('task plan') || m.includes('计划')) return 'generate-tasks';
  if (/what (should|do) i (invest|buy)|where (should|do) i invest/.test(m)) return 'market-analysis';
  // "strategy" alone (no generate/refine verb) → still strategy-related
  if (m.includes('strategy') || m.includes('策略')) return 'generate-strategy';

  // ── P-04: Watchlist (before macro — "add to watch" is specific) ──
  if (m.includes('watchlist') || m.includes('watch list') || m.includes('关注列表') || m.includes('自选股') || (m.includes('add') && m.includes('watch'))) return 'watchlist';

  // ── P-04: Macro overview (specific macro queries before broad market-analysis) ──
  if (/\b(macro|gdp|cpi|ppi|fed funds|federal reserve|unemployment rate)\b/.test(m) || m.includes('宏观') || m.includes('经济展望') || m.includes('经济周期')) return 'macro-overview';

  // Economic/macro concepts → market-analysis or education
  if (/\b(economic|economy|cycle|inflation|interest rate|fed|federal reserve)\b/.test(m) || /经济|通胀|周期/.test(m)) return 'market-analysis';
  // "invest or pay off debt", "should I invest" → education (financial planning question)
  if (/\b(should i|or)\b/.test(m) && (m.includes('invest') || m.includes('debt') || m.includes('投资') || m.includes('债务'))) return 'education';
  if (m.includes('invest') || m.includes('投资') || m.includes('理财')) return 'general-help';

  // ── Final fallback: ticker detected but no intent matched → analyze that stock ──
  if (extractTicker(msg)) return 'analyze-stock';

  return null;
}

/** Generate contextual intro text based on intent + user message. */
export function getIntro(intent: string | null, msg: string): string {
  const ticker = extractTicker(msg) || 'AAPL';
  const amount = extractAmount(msg);
  const m = msg.toLowerCase();
  const key = intent ?? 'default';

  // ── Context-sensitive overrides (before generic intros) ──
  if (key === 'analyze-stock') {
    if (/\bp.?e\b|price.?to.?earnings|valuation|overvalued|undervalued|fair value/i.test(m))
      return `Here's ${ticker}'s valuation breakdown with P/E, forward estimates, and peer comparison:`;
    if (/\b(buy|sell)\b/i.test(m))
      return `I've analyzed ${ticker} to help inform your decision — here's the full picture:`;
    if (/\b(support|resistance)\b/i.test(m))
      return `Here are ${ticker}'s key technical levels with support, resistance, and current price action:`;
    if (/\b(rsi|macd)\b/i.test(m))
      return `Here's ${ticker}'s technical indicator analysis with momentum signals:`;
    if (/\b(outlook|performing|how is)\b/i.test(m))
      return `Here's a comprehensive look at ${ticker}'s current performance and outlook:`;
  }
  if (key === 'market-analysis') {
    if (/overvalued|undervalued|valuation/i.test(m))
      return `Here's the current market valuation picture with key metrics and historical context:`;
    if (/outlook|forecast|next (quarter|month|year)/i.test(m))
      return `Here's the forward market outlook based on current data, earnings expectations, and macro trends:`;
    if (/good time to (invest|buy)/i.test(m))
      return `Let me assess current market conditions to help with your timing decision:`;
    if (/economic|economy|cycle|inflation|macro/i.test(m))
      return `Here's an analysis of the current economic environment and its implications for your investments:`;
  }
  if (key === 'earnings-analysis' && !extractTicker(msg))
    return `Here's a summary of this earnings season's key results and surprises:`;
  if (key === 'backtest')
    return `Here are the backtested results for your strategy with full performance metrics:`;
  if (key === 'generate-strategy' && amount)
    return `I've designed a strategy for your ${amount} investment, optimized for risk-adjusted returns:`;
  if (key === 'portfolio-review') {
    if (/concentrated|concentration|集中/i.test(m))
      return `I've analyzed your portfolio concentration. Here's the diversification assessment:`;
    if (/allocation|配置/i.test(m))
      return `Here's your current portfolio allocation breakdown with optimization suggestions:`;
    if (/\bcompare\b/i.test(m))
      return `Here's how your portfolio stacks up against the benchmark:`;
  }
  if (key === 'education') {
    if (/\b(invest|debt)\b/i.test(m) && /\b(or|versus|vs)\b/i.test(m))
      return `That's an important financial decision. Here's how to think through it:`;
  }

  const intros: Record<string, string> = {
    'greeting': "Hello! I'm your AI investment advisor. I can help you set goals, analyze stocks, build strategies, review your portfolio, and more. What would you like to explore?",
    'general-help': "I can help with a wide range of investment tasks:\n\n\u2022 Set investment goals and timelines\n\u2022 Analyze individual stocks with technical indicators\n\u2022 Generate personalized strategies\n\u2022 Review portfolio health and rebalancing\n\u2022 Scan for market momentum signals\n\u2022 Research earnings and sector data\n\nWhat interests you most?",
    'thanks': "You're welcome! Let me know if there's anything else I can help with \u2014 whether it's analyzing a stock, adjusting your strategy, or exploring market opportunities.",
    'education': `Great question! Let me break that down in simple terms so it's easy to understand:`,
    'goal-setting': amount
      ? `Let's set up an investment goal${amount ? ` with your ${amount} target` : ''}. I'll help you define the timeline, risk tolerance, and strategy to get there:`
      : "Let's define your investment goal. I'll help you set a target amount, timeline, and the right strategy to achieve it:",
    'fear-concern': "I understand your concern. Let me provide some perspective based on historical data and your current portfolio positioning. Markets go through cycles, and preparation is key:",
    'generate-strategy': "I've analyzed your risk profile and current market conditions. Here's a personalized strategy optimized for risk-adjusted returns:",
    'portfolio-review': "I've completed a comprehensive health check of your portfolio. Here are the key findings:",
    'rebalance': "I've detected portfolio drift from your target allocation. Here's an optimal rebalancing plan with minimized tax impact:",
    'risk-analysis': "I've run a full risk evaluation across multiple dimensions. Here are the findings:",
    'market-analysis': "Here's your real-time market intelligence briefing with key indices and sentiment:",
    'generate-report': "I've compiled your performance report with attribution analysis:",
    'compliance-check': "I've completed a regulatory and policy compliance scan:",
    'generate-tasks': "Based on your active strategies, here are your actionable tasks:",
    'strategy-refine': "I've analyzed your current strategy against the latest market conditions. Here are optimization opportunities:",
    'chart-candlestick': `Here's the candlestick chart analysis for ${ticker} with key patterns and volume:`,
    'chart-ohlc': `Here's the OHLC bar chart for ${ticker} with price action patterns:`,
    'chart-renko': `I've generated a Renko chart for ${ticker} to highlight the true trend structure:`,
    'chart-heikin-ashi': `Here's the Heikin-Ashi analysis for ${ticker} with smoothed candles for clearer trends:`,
    'chart-footprint': `Here's the footprint chart showing order flow and volume delta at each price level:`,
    'chart-kagi': `Here's the Kagi chart for ${ticker} focusing on price reversals:`,
    'analyze-stock': `I've completed a deep analysis of ${ticker} including technical indicators, key levels, and momentum:`,
    'momentum-scan': "I've scanned the market for the strongest momentum setups right now:",
    'sector-analysis': "Here's the sector performance heatmap with institutional flow data:",
    'analyze-news': "I've analyzed the latest headlines and their potential impact on your holdings:",
    'market-news': "Here are the latest market news articles:",
    'news-analysis': "I've performed a deep analysis of the current news landscape. Here are the key insights:",
    'comparison': "Here's a side-by-side comparison of the stocks you asked about:",
    'earnings-analysis': `Here's the earnings analysis for ${ticker} with revenue trends and EPS data:`,
    'dividend-analysis': `Here's the dividend analysis for ${ticker} with yield, payout ratio, and growth history:`,
    'etf-analysis': `Here's a breakdown of the ETF — top holdings, expense ratio, and sector allocation:`,
    'allocation-review': "Here's your current asset allocation breakdown with drift analysis and optimization suggestions:",
    'macro-overview': "Here's the macroeconomic overview with GDP, inflation, employment, and central bank policy trends:",
    'watchlist': "Here's your watchlist update with latest prices, changes, and key alerts:",
    'goal-list': "Here are all your investment goals with current progress and status:",
    'goal-advice': "I've analyzed your goal feasibility. Here's my assessment and suggestions:",
    'tactic-list': "Here are the execution tactics for your strategy:",
    'tactic-detail': "Here's the detailed breakdown of this tactic with action steps:",
    'task-summary': "Here's your task completion summary with progress metrics:",
    'report-comparison': "Here's a side-by-side comparison of your reports across periods:",
    'default': "Let me look into that for you. Based on current market conditions and your profile, here's what I found:",
  };

  return intros[key] ?? intros['default']!;
}

// ─── Action Buttons ───

export interface ActionButton {
  icon: string;
  label: string;
  href: string;
  primary?: boolean;
}

export const ACTION_MAP: Record<string, ActionButton[]> = {
  'greeting': [
    { icon: 'flag', label: 'Set a Goal', href: '/goals', primary: true },
    { icon: 'candlestick_chart', label: 'Explore Market', href: '/market' },
    { icon: 'cases', label: 'View Portfolio', href: '/portfolio' },
  ],
  'general-help': [
    { icon: 'flag', label: 'Set a Goal', href: '/goals', primary: true },
    { icon: 'candlestick_chart', label: 'Explore Market', href: '/market' },
  ],
  'thanks': [],
  'education': [
    { icon: 'candlestick_chart', label: 'Explore Market', href: '/market' },
    { icon: 'trending_up', label: 'Try a Strategy', href: '/chat?intent=generate-strategy&from=chat' },
  ],
  'goal-setting': [
    { icon: 'flag', label: 'View Goals', href: '/goals', primary: true },
    { icon: 'chat_bubble', label: 'Create Goal in Chat', href: '/chat?intent=set-goal&from=goals' },
  ],
  'comparison': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'trending_up', label: 'Build Strategy', href: '/chat?intent=generate-strategy&from=chat' },
  ],
  'fear-concern': [
    { icon: 'shield', label: 'Run Risk Analysis', href: '/chat?intent=risk-analysis&from=chat', primary: true },
    { icon: 'cases', label: 'Review Portfolio', href: '/portfolio' },
  ],
  'generate-strategy': [
    { icon: 'bookmark_add', label: 'Save to Strategies', href: '/strategies', primary: true },
    { icon: 'checklist', label: 'Generate Tasks', href: '/chat?intent=generate-tasks&from=chat' },
    { icon: 'share', label: 'Share to Community', href: '/community' },
  ],
  'portfolio-review': [
    { icon: 'tune', label: 'Rebalance Portfolio', href: '/chat?intent=rebalance&from=chat', primary: true },
    { icon: 'bar_chart', label: 'View Reports', href: '/reports' },
    { icon: 'warning', label: 'Run Risk Analysis', href: '/chat?intent=risk-analysis&from=chat' },
  ],
  'rebalance': [
    { icon: 'gavel', label: 'Send to Execution', href: '/execution', primary: true },
    { icon: 'cases', label: 'View Portfolio', href: '/portfolio' },
  ],
  'risk-analysis': [
    { icon: 'tune', label: 'Adjust Strategy', href: '/chat?intent=strategy-refine&from=chat', primary: true },
    { icon: 'cases', label: 'View Portfolio', href: '/portfolio' },
  ],
  'market-analysis': [
    { icon: 'trending_up', label: 'Create Strategy', href: '/chat?intent=generate-strategy&from=chat', primary: true },
    { icon: 'candlestick_chart', label: 'View Market', href: '/market' },
  ],
  'generate-report': [
    { icon: 'bar_chart', label: 'View Reports', href: '/reports', primary: true },
    { icon: 'compare_arrows', label: 'Compare Reports', href: '/chat?intent=generate-report&from=chat' },
  ],
  'generate-tasks': [
    { icon: 'checklist', label: 'View All Tasks', href: '/tasks', primary: true },
    { icon: 'trending_up', label: 'View Strategies', href: '/strategies' },
  ],
  'analyze-stock': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'trending_up', label: 'Create Strategy', href: '/chat?intent=generate-strategy&from=chat' },
  ],
  'compliance-check': [
    { icon: 'history', label: 'View Activity Log', href: '/activity', primary: true },
    { icon: 'cases', label: 'Review Portfolio', href: '/portfolio' },
  ],
  'momentum-scan': [
    { icon: 'trending_up', label: 'Build Strategy', href: '/chat?intent=generate-strategy&from=chat', primary: true },
    { icon: 'candlestick_chart', label: 'View Market', href: '/market' },
  ],
  'sector-analysis': [
    { icon: 'trending_up', label: 'Create Strategy', href: '/chat?intent=generate-strategy&from=chat', primary: true },
    { icon: 'candlestick_chart', label: 'View Market', href: '/market' },
  ],
  'earnings-analysis': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'bar_chart', label: 'View Reports', href: '/reports' },
  ],
  'strategy-refine': [
    { icon: 'bookmark_add', label: 'Save Updated Strategy', href: '/strategies', primary: true },
    { icon: 'checklist', label: 'Generate Tasks', href: '/chat?intent=generate-tasks&from=chat' },
  ],
  'chart-candlestick': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'show_chart', label: 'Switch to Heikin-Ashi', href: '/chat?intent=chart-heikin-ashi&from=chat' },
  ],
  'chart-ohlc': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'candlestick_chart', label: 'Switch to Candlestick', href: '/chat?intent=chart-candlestick&from=chat' },
  ],
  'chart-renko': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'candlestick_chart', label: 'Compare with Candlestick', href: '/chat?intent=chart-candlestick&from=chat' },
  ],
  'chart-heikin-ashi': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'speed', label: 'Show Momentum', href: '/chat?intent=momentum-scan&from=chat' },
  ],
  'chart-footprint': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'bar_chart', label: 'Volume Profile', href: '/chat?intent=momentum-scan&from=chat' },
  ],
  'chart-kagi': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'trending_up', label: 'Build Strategy', href: '/chat?intent=generate-strategy&from=chat' },
  ],
  'analyze-news': [
    { icon: 'cases', label: 'Check Portfolio Impact', href: '/portfolio', primary: true },
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market' },
  ],
  'market-news': [
    { icon: 'psychology', label: 'Analyze this News', href: '/chat?intent=news-analysis&from=chat', primary: true },
    { icon: 'cases', label: 'Portfolio Impact', href: '/portfolio' },
  ],
  'news-analysis': [
    { icon: 'cases', label: 'Check Portfolio Impact', href: '/portfolio', primary: true },
    { icon: 'lightbulb', label: 'Strategy Ideas', href: '/chat?intent=generate-strategy&from=chat' },
  ],
  'dividend-analysis': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'trending_up', label: 'Build Income Strategy', href: '/chat?intent=generate-strategy&from=chat' },
  ],
  'etf-analysis': [
    { icon: 'add_circle', label: 'Add to Watchlist', href: '/market', primary: true },
    { icon: 'compare_arrows', label: 'Compare ETFs', href: '/chat?intent=comparison&from=chat' },
  ],
  'allocation-review': [
    { icon: 'tune', label: 'Rebalance Portfolio', href: '/chat?intent=rebalance&from=chat', primary: true },
    { icon: 'cases', label: 'View Portfolio', href: '/portfolio' },
  ],
  'macro-overview': [
    { icon: 'trending_up', label: 'Adjust Strategy', href: '/chat?intent=strategy-refine&from=chat', primary: true },
    { icon: 'candlestick_chart', label: 'View Market', href: '/market' },
  ],
  'backtest': [
    { icon: 'tune', label: 'Adjust Parameters', href: '/chat?intent=backtest&from=chat', primary: true },
    { icon: 'rocket_launch', label: 'Deploy Strategy', href: '/chat?intent=generate-strategy&from=chat' },
  ],
  'watchlist': [
    { icon: 'candlestick_chart', label: 'View Market', href: '/market', primary: true },
    { icon: 'trending_up', label: 'Analyze Top Pick', href: '/chat?intent=analyze-stock&from=chat' },
  ],
  'goal-list': [
    { icon: 'flag', label: 'View Goals', href: '/goals', primary: true },
    { icon: 'add_circle', label: 'Create New Goal', href: '/chat?intent=goal-setting&from=chat' },
  ],
  'goal-advice': [
    { icon: 'tune', label: 'Adjust Goal', href: '/chat?intent=goal-edit&from=chat', primary: true },
    { icon: 'flag', label: 'View Goals', href: '/goals' },
  ],
  'tactic-list': [
    { icon: 'checklist', label: 'Generate Tasks', href: '/chat?intent=generate-tasks&from=chat', primary: true },
    { icon: 'trending_up', label: 'View Strategies', href: '/strategies' },
  ],
  'tactic-detail': [
    { icon: 'checklist', label: 'Execute This Tactic', href: '/chat?intent=generate-tasks&from=chat', primary: true },
    { icon: 'trending_up', label: 'View Strategy', href: '/strategies' },
  ],
  'task-summary': [
    { icon: 'checklist', label: 'View All Tasks', href: '/tasks', primary: true },
    { icon: 'bar_chart', label: 'Generate Report', href: '/chat?intent=generate-report&from=chat' },
  ],
  'report-comparison': [
    { icon: 'bar_chart', label: 'View Reports', href: '/reports', primary: true },
    { icon: 'trending_up', label: 'Adjust Strategy', href: '/chat?intent=strategy-refine&from=chat' },
  ],
};

export const DEFAULT_ACTIONS: ActionButton[] = [
  { icon: 'flag', label: 'Set a Goal', href: '/goals', primary: true },
  { icon: 'trending_up', label: 'Create Strategy', href: '/chat?intent=generate-strategy&from=chat' },
  { icon: 'cases', label: 'View Portfolio', href: '/portfolio' },
];

// ─── Follow-up Suggestions ───

export const FOLLOW_UP_MAP: Record<string, string[]> = {
  'greeting': ['Set my first investment goal', 'Analyze a stock for me', 'Review my portfolio', 'Show market overview'],
  'general-help': ['Set a goal', 'Analyze AAPL', 'Show market overview', 'Review my portfolio'],
  'thanks': ['Analyze another stock', 'Check my portfolio', 'Show market news', 'Set a new goal'],
  'education': ['Give me an example', 'How does this apply to my portfolio?', 'What else should I know?', 'Show a real case study'],
  'goal-setting': ['查看我的目标', '目标进展怎么样', '为此目标生成策略', '调整目标参数'],
  'comparison': ['Show me the charts', 'Which one fits my portfolio better?', 'Analyze the winner in depth', 'Add winner to strategy'],
  'fear-concern': ['Show my portfolio risk level', 'How should I hedge?', 'Show historical recovery data', 'Create a defensive strategy'],
  'generate-strategy': ['帮我激活这个策略', '生成每日执行任务', '调整风险参数', '对比其他策略方案'],
  'portfolio-review': ['Rebalance my portfolio', 'Show risk analysis', 'Compare with S&P 500', 'Generate improvement plan'],
  'rebalance': ['Execute these trades', 'What are the tax implications?', 'Show alternatives', 'Simulate the impact'],
  'risk-analysis': ['How can I reduce risk?', 'Show stress test scenarios', 'Suggest hedging options', 'Compare with benchmark'],
  'market-analysis': ['Which sectors should I focus on?', 'Show momentum signals', 'Create a strategy', 'Analyze top movers'],
  'analyze-stock': ['Compare with competitors', 'Show earnings history', 'Add to my strategy', 'Show technical chart'],
  'sector-analysis': ['Best stocks in this sector?', 'Show rotation signals', 'Build a sector strategy', 'Compare sector ETFs'],
  'momentum-scan': ['Analyze the top pick', 'Create a momentum strategy', 'Show entry points', 'Filter by market cap'],
  'earnings-analysis': ['How does this affect my portfolio?', 'Show price targets', 'Compare with peers', 'Show historical beats'],
  'chart-candlestick': ['Switch to Heikin-Ashi', 'Show support/resistance', 'What pattern do you see?', 'Add volume overlay'],
  'chart-ohlc': ['Show volume analysis', 'Switch to candlestick', 'Identify key levels', 'Add moving averages'],
  'chart-renko': ['What is the current trend?', 'Show key reversal points', 'Compare with candlestick', 'Adjust brick size'],
  'chart-heikin-ashi': ['Show momentum indicators', 'When should I enter?', 'Compare with traditional candles', 'Show trend duration'],
  'chart-footprint': ['Show volume profile', 'Where are the big buyers?', 'Identify supply/demand zones', 'Show delta divergence'],
  'chart-kagi': ['Show trend strength', 'Key reversal levels?', 'Compare with Renko', 'Show historical patterns'],
  'strategy-refine': ['Show the before/after comparison', 'What changed?', 'Generate tasks for new strategy', 'Run backtest'],
  'compliance-check': ['Show details on flagged items', 'How do I fix these issues?', 'Run a full audit', 'Generate compliance report'],
  'generate-report': ['查看最近的报告', '对比上期报告', '生成本月报告', '导出完整分析'],
  'generate-tasks': ['完成最高优先级的任务', '帮我生成新的任务', '这周任务进展怎么样', '查看已完成的任务'],
  'analyze-news': ['How does this affect my holdings?', 'Show related stocks', 'Create a strategy around this', 'Show sentiment trend'],
  'market-news': ['Analyze the impact of this news', 'How does this affect my portfolio?', 'Show sector performance', 'Filter news by my holdings'],
  'news-analysis': ['How does this affect my portfolio?', 'Create a strategy based on this', 'Show related stocks', 'What are the key risks?'],
  'backtest': ['Adjust the backtest period', 'Try different parameters', 'Compare with S&P 500 benchmark', 'Deploy this strategy'],
  'dividend-analysis': ['Compare dividend yield with peers', 'Show payout history', 'Build an income portfolio', 'Is this dividend sustainable?'],
  'etf-analysis': ['Compare with similar ETFs', 'Show sector breakdown', 'What are the top holdings?', 'Show expense ratio comparison'],
  'allocation-review': ['Rebalance my portfolio', 'Show drift analysis', 'Optimize for lower risk', 'Compare with target allocation'],
  'macro-overview': ['How does this affect my portfolio?', 'Show historical trends', 'Adjust my strategy accordingly', 'Show Fed rate outlook'],
  'watchlist': ['Analyze the top mover', 'Remove underperformers', 'Add a new stock', 'Show alerts for my watchlist'],
  'goal-list': ['查看目标进度', '创建新目标', '哪个目标快到期了', '为目标生成策略'],
  'goal-advice': ['调整目标参数', '目标是否可行', '帮我优化目标', '查看目标进度'],
  'tactic-list': ['执行第一个战术', '生成今日任务', '战术详情', '调整策略'],
  'tactic-detail': ['开始执行这个战术', '需要准备什么', '有替代方案吗', '跳过这个战术'],
  'task-summary': ['查看未完成的任务', '本周完成率多少', '生成下周任务', '导出任务报告'],
  'report-comparison': ['哪个时期表现更好', '分析差异原因', '生成最新报告', '调整策略'],
};

export const DEFAULT_FOLLOW_UPS = ['Tell me more', 'What should I do next?', 'Analyze my portfolio', 'Show market overview'];
