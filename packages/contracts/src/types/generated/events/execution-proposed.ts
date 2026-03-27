/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * execution.intent.proposed 事件 payload — Portfolio Module 触发
 */
export interface ExecutionIntentProposedEventPayload {
  intent_id: string;
  user_id: string;
  portfolio_id: string;
  symbol: string;
  quantity: string;
  intent_type: "buy" | "sell" | "rebalance";
  proposed_by: "ai" | "user" | "system";
  risk_level: "low" | "medium" | "high";
  expires_at: string;
}
