/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 投资任务模板 — Tactic & Task Module canonical owner
 */
export interface Task {
  id: string;
  tactic_id: string;
  title: string;
  description?: string | null;
  action_type: "buy" | "sell" | "hold" | "rebalance" | "monitor" | "research" | "alert";
  target_asset?: string | null;
  /**
   * 目标数量/金额（decimal as string）
   */
  target_quantity?: string | null;
  due_date?: string | null;
  status: "pending" | "active" | "completed" | "skipped" | "cancelled";
  ai_run_id?: string | null;
  created_at: string;
  updated_at: string;
}
