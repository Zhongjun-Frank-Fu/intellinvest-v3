/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * daily-task.status.changed 事件 payload — Tactic & Task Module 触发
 */
export interface DailyTaskStatusChangedEventPayload {
  daily_task_id: string;
  task_id: string;
  user_id: string;
  scheduled_date: string;
  previous_status: "pending" | "in_progress" | "completed" | "skipped" | "deferred";
  new_status: "pending" | "in_progress" | "completed" | "skipped" | "deferred";
  completion_note?: string | null;
}
