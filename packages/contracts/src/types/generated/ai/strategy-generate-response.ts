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
   * AI 生成的推理说明
   */
  rationale: string;
}
