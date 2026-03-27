/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 持仓记录 — Portfolio Module canonical owner
 */
export interface Position {
  id: string;
  portfolio_id: string;
  /**
   * 资产代码
   */
  symbol: string;
  asset_type: "stock" | "etf" | "bond" | "crypto" | "cash";
  /**
   * 持有数量（decimal as string）
   */
  quantity: string;
  /**
   * 成本基准（decimal as string）
   */
  cost_basis: string;
  /**
   * 最新价格快照
   */
  current_price?: string | null;
  /**
   * 当前市值（计算值）
   */
  market_value?: string | null;
  /**
   * 未实现盈亏（计算值）
   */
  unrealized_pnl?: string | null;
  last_synced_at?: string | null;
  updated_at: string;
}
