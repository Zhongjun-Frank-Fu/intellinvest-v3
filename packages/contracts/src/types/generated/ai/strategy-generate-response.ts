/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 策略生成 AI 输出 — use_case: strategy.generate
 */
export interface StrategyGenerateResponse {
  /**
   * 投资方法论描述
   */
  methodology: string;
  /**
   * 资产配置方案
   */
  asset_allocation: {
    /**
     * @minItems 1
     */
    allocations: [
      {
        asset_class: string;
        target_pct: number;
        symbols: string[];
        rationale?: string;
      },
      ...{
        asset_class: string;
        target_pct: number;
        symbols: string[];
        rationale?: string;
      }[]
    ];
  };
  /**
   * 风险参数
   */
  risk_parameters: {
    max_position_pct: number;
    stop_loss_pct?: number | null;
    max_drawdown_pct?: number | null;
    rebalance_threshold_pct?: number | null;
  };
  /**
   * 约束条件
   */
  constraints?: {
    excluded_sectors?: string[];
    excluded_symbols?: string[];
    min_holding_period_days?: number | null;
    max_trades_per_week?: number | null;
  } | null;
  /**
   * 回测策略配置 — 选用的量化回测策略类型、主标的和专用参数
   */
  backtest_config: {
    /**
     * 回测策略类型（8 种之一）
     */
    strategy_type:
      | "sma_crossover"
      | "macd"
      | "rsi"
      | "bollinger"
      | "momentum"
      | "mean_reversion"
      | "dual_thrust"
      | "turtle";
    /**
     * 回测主标的 ETF/股票代码（如 SPY, QQQ, VTI）
     */
    primary_ticker: string;
    /**
     * 策略专用参数（各策略不同）
     */
    params: {
      [k: string]: unknown | undefined;
    };
  } | null;
  /**
   * AI 生成的推理说明
   */
  rationale: string;
  /**
   * 用户投资画像类型（如 Balanced Grower, Steady Compounder）
   */
  user_archetype?: string;
  /**
   * AI 建议的策略名称
   */
  name?: string;
}
