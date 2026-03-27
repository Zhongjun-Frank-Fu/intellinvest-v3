/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * execution.order.submitted 事件 payload — Connector Hub 触发
 */
export interface ExecutionOrderSubmittedEventPayload {
  order_request_id: string;
  /**
   * Broker 端订单 ID
   */
  external_order_id: string;
  connector_account_id: string;
  symbol: string;
  quantity: string;
  side: "buy" | "sell";
  submitted_at: string;
}
