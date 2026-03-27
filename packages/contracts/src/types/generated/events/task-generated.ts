/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * task.batch.generated 事件 payload — Tactic & Task Module 触发
 */
export interface TaskBatchGeneratedEventPayload {
  tactic_id: string;
  user_id: string;
  /**
   * @minItems 1
   */
  task_ids: [string, ...string[]];
  count: number;
  ai_run_id: string;
}
