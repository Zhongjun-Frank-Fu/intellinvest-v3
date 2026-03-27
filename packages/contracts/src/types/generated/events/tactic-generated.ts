/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * tactic.batch.generated 事件 payload — Tactic & Task Module 触发
 */
export interface TacticBatchGeneratedEventPayload {
  strategy_version_id: string;
  user_id: string;
  /**
   * @minItems 1
   */
  tactic_ids: [string, ...string[]];
  count: number;
  ai_run_id: string;
}
