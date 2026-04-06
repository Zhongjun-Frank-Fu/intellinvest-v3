/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * Chat 响应规划 AI 输出 — use_case: chat.respond。AI 判断意图并路由到业务模块命令
 */
export interface ChatRespondResponse {
  /**
   * 给用户的回复文本
   */
  response_text: string;
  /**
   * 识别的用户意图
   */
  intent: {
    /**
     * 意图分类
     */
    category: "query" | "command" | "conversation" | "unclear";
    /**
     * 目标业务模块
     */
    target_module?: string | null;
    /**
     * 目标命令
     */
    target_command?: string | null;
    /**
     * 意图识别置信度
     */
    confidence: number;
  };
  /**
   * 建议的后续操作
   */
  suggested_actions?: {
    /**
     * 操作类型
     */
    action_type: string;
    /**
     * 操作标签
     */
    label: string;
    parameters?: {
      [k: string]: unknown | undefined;
    } | null;
  }[];
  /**
   * 是否需要用户确认后再执行
   */
  requires_confirmation?: boolean;
  /**
   * 结构化卡片数据（可选）。当 AI 回复涉及持仓/策略/市场/图表等可视化内容时返回
   */
  card_data?: CardData | null;
}
/**
 * Chat AI 响应中的结构化卡片数据。card_type 决定 data 的具体结构，前端 CardRenderer 根据 card_type 分发渲染
 */
export interface CardData {
  /**
   * 卡片类型，决定 data 字段的结构和前端渲染组件
   */
  card_type:
    | "strategy_report"
    | "portfolio_review"
    | "rebalance_analysis"
    | "risk_analysis"
    | "market_analysis"
    | "performance_report"
    | "compliance_check"
    | "task_plan"
    | "strategy_refine"
    | "stock_analysis"
    | "news_impact"
    | "earnings_analysis"
    | "sector_analysis"
    | "momentum_scan"
    | "chart_candlestick"
    | "chart_ohlc"
    | "chart_renko"
    | "chart_heikin_ashi"
    | "chart_footprint"
    | "chart_kagi"
    | "goal_setup_form"
    | "goal_edit_form"
    | "goal_created"
    | "goal_list"
    | "goal_progress"
    | "goal_updated"
    | "goal_advice"
    | "goal_refine_preview"
    | "strategy_setup_form"
    | "strategy_setup_result"
    | "strategy_edit_form"
    | "strategy_fitness"
    | "task_today"
    | "task_generated"
    | "task_completed"
    | "task_summary"
    | "task_create_form"
    | "task_edit_form"
    | "report_list"
    | "report_generated"
    | "report_comparison"
    | "dividend_analysis"
    | "backtest_result"
    | "macro_dashboard"
    | "comparison_table"
    | "market_news"
    | "news_analysis"
    | "prompt_guide"
    | "tactic_list"
    | "tactic_detail"
    | "tactic_generated"
    | "etf_analysis"
    | "watchlist_view"
    | "allocation_review"
    | "portfolio_created"
    | "portfolio_position_added"
    | "portfolio_position_removed"
    | "portfolio_optimize"
    | "portfolio_strategy_linked";
  /**
   * 卡片标题
   */
  title: string;
  /**
   * 卡片副标题（可选）
   */
  subtitle?: string;
  /**
   * 卡片数据，结构由 card_type 决定
   */
  data: {
    [k: string]: unknown | undefined;
  };
}
