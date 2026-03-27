/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * connector.action.completed 事件 payload — Connector Hub 触发
 */
export interface ConnectorActionSentEventPayload {
  connector_action_id: string;
  connector_account_id: string;
  user_id: string;
  action_type: "send_order" | "send_email" | "send_message" | "sync_data";
  status: "success" | "failed";
  idempotency_key: string;
  error_message?: string | null;
}
