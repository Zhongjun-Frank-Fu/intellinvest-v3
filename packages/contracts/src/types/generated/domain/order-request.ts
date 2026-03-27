/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 交易订单请求 — Portfolio Module canonical owner。Policy check 通过后创建
 */
export interface OrderRequest {
  id: string;
  execution_intent_id: string;
  portfolio_id: string;
  order_type: "market" | "limit" | "stop";
  side: "buy" | "sell";
  symbol: string;
  quantity: string;
  limit_price?: string | null;
  time_in_force: "day" | "gtc" | "ioc";
  /**
   * 幂等键（唯一）
   */
  idempotency_key: string;
  /**
   * 审批人 user_id
   */
  approved_by: string;
  approved_at: string;
  status: "pending" | "submitted" | "filled" | "partial_filled" | "cancelled" | "failed";
  created_at: string;
  updated_at: string;
}
