/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 交易订单执行结果 — Portfolio Module canonical owner
 */
export interface OrderResult {
  id: string;
  order_request_id: string;
  /**
   * Broker 端订单 ID
   */
  external_order_id?: string | null;
  filled_quantity: string;
  filled_price: string;
  commission?: string | null;
  status: "filled" | "partial" | "cancelled" | "rejected";
  /**
   * Broker 原始响应
   */
  raw_response?: {
    [k: string]: unknown | undefined;
  } | null;
  completed_at: string;
  created_at: string;
}
