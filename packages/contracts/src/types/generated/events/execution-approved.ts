/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * execution.order.approved 事件 payload — Portfolio Module 触发
 */
export interface ExecutionOrderApprovedEventPayload {
  order_request_id: string;
  intent_id: string;
  user_id: string;
  /**
   * 审批人 user_id
   */
  approved_by: string;
  symbol: string;
  quantity: string;
  side: "buy" | "sell";
  order_type: "market" | "limit" | "stop";
}
