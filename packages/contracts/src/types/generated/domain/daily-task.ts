/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 每日任务实例 — Tactic & Task Module canonical owner
 */
export interface DailyTask {
  id: string;
  task_id: string;
  /**
   * 计划执行日期
   */
  scheduled_date: string;
  /**
   * 优先分类
   */
  category: "must" | "should" | "optional";
  status: "pending" | "in_progress" | "completed" | "skipped" | "deferred";
  completion_note?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}
