/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 交易执行意图 — Portfolio Module canonical owner。Human-in-the-Loop 审批的起点
 */
export interface ExecutionIntent {
  id: string;
  user_id: string;
  portfolio_id: string;
  /**
   * 关联的每日任务
   */
  daily_task_id?: string | null;
  intent_type: "buy" | "sell" | "rebalance";
  symbol: string;
  /**
   * 建议数量（decimal as string）
   */
  quantity: string;
  /**
   * 建议理由
   */
  rationale?: string | null;
  risk_level: "low" | "medium" | "high";
  risk_warnings?: string[];
  status: "proposed" | "approved" | "rejected" | "expired";
  proposed_by: "ai" | "user" | "system";
  ai_run_id?: string | null;
  expires_at?: string | null;
  created_at: string;
  updated_at: string;
}
