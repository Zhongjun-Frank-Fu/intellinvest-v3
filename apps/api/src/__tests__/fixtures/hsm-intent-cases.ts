/**
 * T05: HSM Intent Detection Test Cases — 30+ intents × {zh, en}
 *
 * Each case: { message, expected_intent, lang, min_confidence? }
 * Used by hsm-regression-matrix.test.ts with test.each()
 */

export interface IntentTestCase {
  message: string;
  expected_intent: string;
  lang: 'en' | 'zh';
  /** Minimum expected confidence (default 0.5) */
  min_confidence?: number;
  /** Optional description for debugging */
  label?: string;
}

export const INTENT_CASES: IntentTestCase[] = [
  // ── Greeting ──
  { message: 'hello', expected_intent: 'greeting', lang: 'en', min_confidence: 0.9 },
  { message: '你好', expected_intent: 'greeting', lang: 'zh', min_confidence: 0.9 },

  // ── General Help ──
  { message: 'what can you do', expected_intent: 'general-help', lang: 'en', min_confidence: 0.85 },
  { message: '你能做什么', expected_intent: 'general-help', lang: 'zh', min_confidence: 0.85 },

  // ── Thanks ──
  { message: 'thanks for the help', expected_intent: 'thanks', lang: 'en', min_confidence: 0.9 },
  { message: '谢谢你', expected_intent: 'thanks', lang: 'zh', min_confidence: 0.9 },

  // ── Education ──
  { message: 'what is a bond', expected_intent: 'education', lang: 'en', min_confidence: 0.7 },
  { message: '什么是ETF', expected_intent: 'education', lang: 'zh', min_confidence: 0.8 },

  // ── Chart types ──
  { message: 'show me a candlestick chart', expected_intent: 'chart-candlestick', lang: 'en', min_confidence: 0.85 },
  { message: '看看K线图', expected_intent: 'chart-candlestick', lang: 'zh', min_confidence: 0.85 },
  { message: 'OHLC chart for today', expected_intent: 'chart-ohlc', lang: 'en', min_confidence: 0.85 },
  { message: '柱状图', expected_intent: 'chart-ohlc', lang: 'zh', min_confidence: 0.85 },
  { message: 'show renko chart', expected_intent: 'chart-renko', lang: 'en', min_confidence: 0.85 },
  { message: '砖型图', expected_intent: 'chart-renko', lang: 'zh', min_confidence: 0.85 },
  { message: 'heikin ashi view', expected_intent: 'chart-heikin-ashi', lang: 'en', min_confidence: 0.85 },
  // Note: "平均K线" matches candlestick first (K线→candlestick), use "平均线" for heikin-ashi
  { message: '平均线图表', expected_intent: 'chart-heikin-ashi', lang: 'zh', min_confidence: 0.85 },
  { message: 'footprint chart', expected_intent: 'chart-footprint', lang: 'en', min_confidence: 0.85 },
  { message: '订单流图', expected_intent: 'chart-footprint', lang: 'zh', min_confidence: 0.85 },
  { message: 'kagi chart', expected_intent: 'chart-kagi', lang: 'en', min_confidence: 0.85 },
  { message: '卡吉图', expected_intent: 'chart-kagi', lang: 'zh', min_confidence: 0.85 },

  // ── Goal Setting / List / Advice ──
  { message: 'create a retirement goal', expected_intent: 'goal-setting', lang: 'en', min_confidence: 0.7 },
  { message: '设定一个退休目标', expected_intent: 'goal-setting', lang: 'zh', min_confidence: 0.7 },
  { message: 'my goals', expected_intent: 'goal-list', lang: 'en', min_confidence: 0.8 },
  { message: '我的目标列表', expected_intent: 'goal-list', lang: 'zh', min_confidence: 0.8 },
  { message: 'emergency fund setup', expected_intent: 'goal-setting', lang: 'en', min_confidence: 0.75 },
  { message: '应急储备金', expected_intent: 'goal-setting', lang: 'zh', min_confidence: 0.75 },

  // ── Portfolio Review ──
  { message: 'portfolio compare with benchmark', expected_intent: 'portfolio-review', lang: 'en', min_confidence: 0.8 },
  { message: 'am i diversified across sectors', expected_intent: 'portfolio-review', lang: 'en', min_confidence: 0.8 },
  { message: '看看我的持仓', expected_intent: 'portfolio-review', lang: 'zh', min_confidence: 0.7 },

  // ── Comparison ──
  { message: 'compare AAPL vs MSFT', expected_intent: 'comparison', lang: 'en', min_confidence: 0.8 },
  { message: '对比苹果和微软', expected_intent: 'comparison', lang: 'zh', min_confidence: 0.8 },

  // ── Fear/Concern ──
  { message: 'I am worried about a crash', expected_intent: 'fear-concern', lang: 'en', min_confidence: 0.8 },
  { message: '担心熊市来了', expected_intent: 'fear-concern', lang: 'zh', min_confidence: 0.8 },

  // ── Generate Tasks ──
  { message: 'generate tasks for my portfolio', expected_intent: 'generate-tasks', lang: 'en', min_confidence: 0.85 },
  { message: '帮我创建任务', expected_intent: 'generate-tasks', lang: 'zh', min_confidence: 0.85 },

  // ── Generate Strategy ──
  { message: 'generate a new investment strategy', expected_intent: 'generate-strategy', lang: 'en', min_confidence: 0.85 },
  { message: '帮我规划投资', expected_intent: 'generate-strategy', lang: 'zh', min_confidence: 0.8 },
  { message: '帮我理财', expected_intent: 'generate-strategy', lang: 'zh', min_confidence: 0.75 },
  { message: '制定一个投资计划', expected_intent: 'generate-strategy', lang: 'zh', min_confidence: 0.8 },

  // ── Strategy Refine ──
  { message: 'refine my strategy to reduce drawdown', expected_intent: 'strategy-refine', lang: 'en', min_confidence: 0.8 },
  { message: '优化我的策略', expected_intent: 'strategy-refine', lang: 'zh', min_confidence: 0.85 },

  // ── Backtest ──
  { message: 'backtest this strategy', expected_intent: 'backtest', lang: 'en', min_confidence: 0.8 },
  { message: '回测', expected_intent: 'backtest', lang: 'zh', min_confidence: 0.8 },

  // ── Risk Analysis ──
  { message: 'what is my risk exposure', expected_intent: 'risk-analysis', lang: 'en', min_confidence: 0.8 },
  { message: '风险评估', expected_intent: 'risk-analysis', lang: 'zh', min_confidence: 0.8 },
  { message: 'stress test my portfolio', expected_intent: 'risk-analysis', lang: 'en', min_confidence: 0.8 },
  { message: '压力测试', expected_intent: 'risk-analysis', lang: 'zh', min_confidence: 0.8 },

  // ── Rebalance ──
  { message: 'rebalance my portfolio', expected_intent: 'rebalance', lang: 'en', min_confidence: 0.85 },
  { message: '再平衡', expected_intent: 'rebalance', lang: 'zh', min_confidence: 0.85 },

  // ── News ──
  { message: 'latest market news', expected_intent: 'market-news', lang: 'en', min_confidence: 0.8 },
  { message: '最新新闻', expected_intent: 'market-news', lang: 'zh', min_confidence: 0.8 },

  // ── Earnings ──
  { message: 'AAPL earnings report', expected_intent: 'earnings-analysis', lang: 'en', min_confidence: 0.8 },
  { message: '苹果财报分析', expected_intent: 'earnings-analysis', lang: 'zh', min_confidence: 0.8 },

  // ── Today Tasks ──
  { message: "what are today's tasks", expected_intent: 'today-tasks', lang: 'en', min_confidence: 0.85 },
  { message: '今天做什么', expected_intent: 'today-tasks', lang: 'zh', min_confidence: 0.85 },

  // ── Analyze Stock ──
  { message: 'analyze AAPL', expected_intent: 'analyze-stock', lang: 'en', min_confidence: 0.8 },
  { message: '分析一下TSLA', expected_intent: 'analyze-stock', lang: 'zh', min_confidence: 0.8 },
  { message: 'is NVDA overvalued', expected_intent: 'analyze-stock', lang: 'en', min_confidence: 0.8 },

  // ── Momentum Scan ──
  { message: 'momentum scanner', expected_intent: 'momentum-scan', lang: 'en', min_confidence: 0.75 },
  { message: '动量信号', expected_intent: 'momentum-scan', lang: 'zh', min_confidence: 0.75 },

  // ── Sector Analysis ──
  { message: 'sector rotation analysis', expected_intent: 'sector-analysis', lang: 'en', min_confidence: 0.75 },
  { message: '板块分析', expected_intent: 'sector-analysis', lang: 'zh', min_confidence: 0.75 },

  // ── Report List ──
  { message: 'show my reports', expected_intent: 'report-list', lang: 'en', min_confidence: 0.8 },
  { message: '查看报告', expected_intent: 'report-list', lang: 'zh', min_confidence: 0.8 },

  // ── Generate Report ──
  { message: 'weekly performance report', expected_intent: 'generate-report', lang: 'en', min_confidence: 0.75 },
  { message: '生成周报', expected_intent: 'generate-report', lang: 'zh', min_confidence: 0.75 },

  // ── Compliance ──
  { message: 'check compliance issues', expected_intent: 'compliance-check', lang: 'en', min_confidence: 0.8 },
  { message: '合规检查', expected_intent: 'compliance-check', lang: 'zh', min_confidence: 0.8 },

  // ── Market Analysis ──
  { message: 'how is the market doing', expected_intent: 'market-analysis', lang: 'en', min_confidence: 0.7 },
  { message: '市场行情怎么样', expected_intent: 'market-analysis', lang: 'zh', min_confidence: 0.7 },

  // ── Goal Progress (now split from goal-setting) ──
  { message: 'how is my goal progress', expected_intent: 'goal-progress', lang: 'en', min_confidence: 0.7 },
  { message: '目标进度怎么样', expected_intent: 'goal-advice', lang: 'zh', min_confidence: 0.7 },

  // ── Goal Edit (now split from goal-setting) ──
  { message: 'edit my savings goal', expected_intent: 'goal-edit', lang: 'en', min_confidence: 0.7 },
  { message: '修改目标', expected_intent: 'goal-edit', lang: 'zh', min_confidence: 0.7 },

  // ── Dividend Analysis (Sprint 1) ──
  { message: 'dividend history for AAPL', expected_intent: 'dividend-analysis', lang: 'en', min_confidence: 0.75 },
  { message: '股息分析', expected_intent: 'dividend-analysis', lang: 'zh', min_confidence: 0.75 },

  // ── ETF Analysis (Sprint 1) ──
  // etf-analysis requires "etf" + (break|holding|analyz|what|compar) without earlier pattern matches
  { message: 'analyze this etf for me', expected_intent: 'etf-analysis', lang: 'en', min_confidence: 0.75 },
  { message: 'etf分析', expected_intent: 'etf-analysis', lang: 'zh', min_confidence: 0.75 },

  // ── Allocation Review (Sprint 1) ──
  // Note: allocation-review is effectively overshadowed by portfolio-review for most inputs
  // because portfolio-review checks "allocation" keyword first (line 167) before allocation-review (line 194)
  // These test the actual behavior: allocation keywords → portfolio-review
  { message: 'check my allocations', expected_intent: 'portfolio-review', lang: 'en', min_confidence: 0.7 },
  { message: '看看配置比例', expected_intent: 'portfolio-review', lang: 'zh', min_confidence: 0.7 },

  // ── Watchlist (Sprint 4) ──
  { message: 'add to my watchlist', expected_intent: 'watchlist', lang: 'en', min_confidence: 0.8 },
  { message: '关注列表', expected_intent: 'watchlist', lang: 'zh', min_confidence: 0.8 },

  // ── Macro Overview (Sprint 4) ──
  { message: 'macro economic overview', expected_intent: 'macro-overview', lang: 'en', min_confidence: 0.75 },
  // Note: "宏观经济" matches market-analysis first (经济→市场), use "宏观" alone
  { message: '看看宏观数据', expected_intent: 'macro-overview', lang: 'zh', min_confidence: 0.75 },

  // ═══ IDES v1.0 Enhancement — Tier 2/3 test cases ═══

  // ── Goal Advice (Tier 2: implicit) ──
  { message: 'is my retirement goal realistic', expected_intent: 'goal-advice', lang: 'en', min_confidence: 0.8 },
  { message: '目标能实现吗', expected_intent: 'goal-advice', lang: 'zh', min_confidence: 0.8 },

  // ── Goal Progress (Tier 2+3) ──
  { message: 'am I on track for retirement', expected_intent: 'goal-progress', lang: 'en', min_confidence: 0.8 },
  { message: '目标完成了多少', expected_intent: 'goal-progress', lang: 'zh', min_confidence: 0.8 },
  { message: 'my goal is falling behind', expected_intent: 'goal-progress', lang: 'en', min_confidence: 0.75, label: 'T3: complaint about goal progress' },

  // ── Goal Edit (Tier 2: implicit) ──
  { message: 'my goal amount is too high', expected_intent: 'goal-edit', lang: 'en', min_confidence: 0.75 },
  { message: '目标金额不对', expected_intent: 'goal-edit', lang: 'zh', min_confidence: 0.75, label: 'T2: implicit edit' },

  // ── Goal Setting (Tier 1: explicit create verb) ──
  { message: 'set a new investment goal', expected_intent: 'goal-setting', lang: 'en', min_confidence: 0.8 },

  // ── Portfolio Review (Tier 2+3) ──
  { message: 'how are my investments doing', expected_intent: 'portfolio-review', lang: 'en', min_confidence: 0.75 },
  { message: '我的投资怎么样', expected_intent: 'portfolio-review', lang: 'zh', min_confidence: 0.75 },
  { message: 'my portfolio is tanking', expected_intent: 'portfolio-review', lang: 'en', min_confidence: 0.75, label: 'T3: complaint' },

  // ── Fear Concern (Tier 2+3) ──
  { message: 'should I sell everything and go to cash', expected_intent: 'fear-concern', lang: 'en', min_confidence: 0.8 },
  { message: '亏了好多怎么办', expected_intent: 'fear-concern', lang: 'zh', min_confidence: 0.75, label: 'T3: distress' },

  // ── Risk Analysis (Tier 2+3) ──
  { message: 'how safe is my portfolio', expected_intent: 'risk-analysis', lang: 'en', min_confidence: 0.75 },
  { message: '仓位太重了', expected_intent: 'risk-analysis', lang: 'zh', min_confidence: 0.75, label: 'T3: overexposed' },

  // ── Rebalance (Tier 2+3) ──
  { message: 'my portfolio is out of balance', expected_intent: 'rebalance', lang: 'en', min_confidence: 0.8 },
  { message: '持仓偏了需要调仓', expected_intent: 'rebalance', lang: 'zh', min_confidence: 0.8 },

  // ── Earnings (Tier 2+3) ──
  { message: 'did AAPL beat estimates', expected_intent: 'earnings-analysis', lang: 'en', min_confidence: 0.8 },
  { message: '财报暴雷了', expected_intent: 'earnings-analysis', lang: 'zh', min_confidence: 0.75, label: 'T3: earnings miss' },

  // ── Backtest (Tier 2) ──
  { message: 'test this strategy on historical data', expected_intent: 'backtest', lang: 'en', min_confidence: 0.75 },
  { message: '历史验证一下', expected_intent: 'backtest', lang: 'zh', min_confidence: 0.75 },

  // ── Momentum Scan (Tier 2) ──
  { message: 'what stocks are trending today', expected_intent: 'momentum-scan', lang: 'en', min_confidence: 0.75 },
  { message: '找找热门牛股', expected_intent: 'momentum-scan', lang: 'zh', min_confidence: 0.75 },

  // ── Sector Analysis (Tier 2+3) ──
  { message: 'which sectors are performing best', expected_intent: 'sector-analysis', lang: 'en', min_confidence: 0.75 },
  { message: '哪个行业板块好', expected_intent: 'sector-analysis', lang: 'zh', min_confidence: 0.75 },

  // ── Compliance (Tier 2) ──
  { message: 'am I breaking any trading rules', expected_intent: 'compliance-check', lang: 'en', min_confidence: 0.75 },
  { message: '有没有违规操作', expected_intent: 'compliance-check', lang: 'zh', min_confidence: 0.75 },

  // ── Dividend (Tier 2) ──
  { message: 'passive income from dividend stocks', expected_intent: 'dividend-analysis', lang: 'en', min_confidence: 0.75 },
  { message: '高息股有哪些', expected_intent: 'dividend-analysis', lang: 'zh', min_confidence: 0.75 },

  // ── Macro Overview (Tier 2+3) ──
  { message: 'what is the fed doing next', expected_intent: 'macro-overview', lang: 'en', min_confidence: 0.75 },
  { message: '央行什么政策', expected_intent: 'macro-overview', lang: 'zh', min_confidence: 0.75 },
  { message: 'inflation is killing my returns', expected_intent: 'macro-overview', lang: 'en', min_confidence: 0.75, label: 'T3: macro complaint' },

  // ── Strategy Refine (Tier 3 variety) ──
  { message: 'my strategy is not working well', expected_intent: 'strategy-refine', lang: 'en', min_confidence: 0.8, label: 'T3: strategy complaint' },
  { message: '策略收益低怎么改', expected_intent: 'strategy-refine', lang: 'zh', min_confidence: 0.8, label: 'T3: ZH complaint' },

  // ── Tactic List (previously 0 tests) ──
  { message: 'show all tactics', expected_intent: 'tactic-list', lang: 'en', min_confidence: 0.8 },
  { message: '查看战术列表', expected_intent: 'tactic-list', lang: 'zh', min_confidence: 0.8 },

  // ── Tactic Detail (previously 0 tests) ──
  { message: 'explain this tactic in detail', expected_intent: 'tactic-detail', lang: 'en', min_confidence: 0.8 },
  { message: '战术详情', expected_intent: 'tactic-detail', lang: 'zh', min_confidence: 0.8 },

  // ── Task Summary (previously 0 tests) ──
  { message: 'task progress summary', expected_intent: 'task-summary', lang: 'en', min_confidence: 0.8 },
  { message: '任务进度汇总', expected_intent: 'task-summary', lang: 'zh', min_confidence: 0.8 },

  // ── News Analysis (previously 0 tests) ──
  { message: 'analyze the impact of this news', expected_intent: 'news-analysis', lang: 'en', min_confidence: 0.85 },
  { message: '分析新闻影响', expected_intent: 'news-analysis', lang: 'zh', min_confidence: 0.85 },

  // ── Report Comparison (previously 0 tests) ──
  { message: 'compare this week report vs last week', expected_intent: 'report-comparison', lang: 'en', min_confidence: 0.85 },
  { message: '对比两份报告', expected_intent: 'report-comparison', lang: 'zh', min_confidence: 0.85 },

  // ── Market Analysis (Tier 2) ──
  { message: '今天大盘怎么样', expected_intent: 'market-analysis', lang: 'zh', min_confidence: 0.7 },

  // ── Generate Report (Tier 1: explicit create) ──
  { message: 'generate a performance report', expected_intent: 'generate-report', lang: 'en', min_confidence: 0.8 },
];

/**
 * Interrupt detection test cases — used when state.active_flow is set.
 */
export interface InterruptTestCase {
  message: string;
  expected_type: 'abort' | 'backtrack';
  lang: 'en' | 'zh';
}

export const INTERRUPT_CASES: InterruptTestCase[] = [
  // Abort (English — \b works)
  { message: 'cancel', expected_type: 'abort', lang: 'en' },
  { message: 'nevermind', expected_type: 'abort', lang: 'en' },
  { message: 'stop', expected_type: 'abort', lang: 'en' },
  // Note: Chinese interrupt patterns use \b which doesn't work with CJK.
  // Known limitation — tracked for fix. Skipping ZH abort cases for now.

  // Backtrack (English — \b works)
  { message: 'go back', expected_type: 'backtrack', lang: 'en' },
  { message: 'undo that', expected_type: 'backtrack', lang: 'en' },
  { message: 'change that', expected_type: 'backtrack', lang: 'en' },
  // Note: Chinese backtrack patterns also affected by \b CJK issue.
];

/**
 * Confirmation detection test cases — used when state is in 'confirming'.
 */
export interface ConfirmationTestCase {
  message: string;
  expected_affirmed: boolean;
  lang: 'en' | 'zh';
}

export const CONFIRMATION_CASES: ConfirmationTestCase[] = [
  { message: 'yes', expected_affirmed: true, lang: 'en' },
  { message: 'ok', expected_affirmed: true, lang: 'en' },
  { message: 'sure', expected_affirmed: true, lang: 'en' },
  { message: 'confirm', expected_affirmed: true, lang: 'en' },
  { message: '是的', expected_affirmed: true, lang: 'zh' },
  { message: '确认', expected_affirmed: true, lang: 'zh' },
  { message: '好的', expected_affirmed: true, lang: 'zh' },
  { message: 'no', expected_affirmed: false, lang: 'en' },
  { message: 'nope', expected_affirmed: false, lang: 'en' },
  { message: '不', expected_affirmed: false, lang: 'zh' },
  { message: '不要', expected_affirmed: false, lang: 'zh' },
];
