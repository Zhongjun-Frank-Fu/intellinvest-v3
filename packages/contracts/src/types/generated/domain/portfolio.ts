/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 投资组合容器 — Portfolio Module canonical owner
 */
export interface Portfolio {
  id: string;
  user_id: string;
  /**
   * 关联 Broker 账户
   */
  connector_account_id?: string | null;
  name: string;
  portfolio_type: "live" | "paper" | "mock";
  base_currency: string;
  status: "active" | "archived";
  created_at: string;
  updated_at: string;
}
