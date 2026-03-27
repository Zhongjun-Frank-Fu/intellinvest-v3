/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 用户投资目标 — Strategy Module canonical owner
 */
export interface UserGoal {
  id: string;
  user_id: string;
  title: string;
  description?: string | null;
  /**
   * 目标金额（decimal as string）
   */
  target_amount?: string | null;
  /**
   * 目标日期
   */
  target_date?: string | null;
  priority: number;
  status: "active" | "achieved" | "abandoned";
  created_at: string;
  updated_at: string;
}
