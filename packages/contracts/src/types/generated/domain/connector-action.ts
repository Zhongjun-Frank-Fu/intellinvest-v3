/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 连接器动作记录 — Connector Hub Module canonical owner
 */
export interface ConnectorAction {
  id: string;
  connector_account_id: string;
  action_type: "send_order" | "send_email" | "send_message" | "sync_data";
  /**
   * 动作参数
   */
  payload: {
    [k: string]: unknown | undefined;
  };
  status: "pending" | "submitted" | "success" | "failed";
  /**
   * 执行结果
   */
  result?: {
    [k: string]: unknown | undefined;
  } | null;
  error_message?: string | null;
  /**
   * 幂等键（唯一）
   */
  idempotency_key: string;
  trace_id: string;
  created_at: string;
  updated_at: string;
}
