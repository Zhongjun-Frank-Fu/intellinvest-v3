/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 外部连接器账户 — Connector Hub Module canonical owner
 */
export interface ConnectorAccount {
  id: string;
  user_id: string;
  connector_type: "broker" | "email" | "messaging";
  /**
   * 供应商名称（alpaca, gmail 等）
   */
  provider_name: string;
  status: "connected" | "disconnected" | "error";
  /**
   * 密钥引用（不存明文）
   */
  credentials_ref: string;
  /**
   * 连接器元数据
   */
  metadata?: {
    [k: string]: unknown | undefined;
  } | null;
  last_synced_at?: string | null;
  created_at: string;
  updated_at: string;
}
