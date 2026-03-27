/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 投资战术 — Tactic & Task Module canonical owner
 */
export interface Tactic {
  id: string;
  strategy_version_id: string;
  title: string;
  description: string;
  action_type: "buy" | "sell" | "hold" | "rebalance" | "monitor" | "research";
  /**
   * 目标资产代码
   */
  target_asset?: string | null;
  frequency: "once" | "daily" | "weekly" | "monthly" | "quarterly";
  /**
   * 战术参数（金额、百分比等）
   */
  parameters?: {
    [k: string]: unknown | undefined;
  } | null;
  priority: number;
  status: "active" | "paused" | "completed" | "cancelled";
  ai_run_id?: string | null;
  created_at: string;
  updated_at: string;
}
