/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 任务管理 sub-intent 分类 + 参数提取 — use_case: task.setup
 */
export interface TaskSetupResponse {
  /**
   * 任务操作子意图
   */
  intent_subtype: "today" | "generate" | "complete" | "summary";
  /**
   * 策略名称（用于 generate sub-intent）
   */
  strategy_name?: string | null;
  /**
   * 任务标识片段（用于 complete sub-intent）
   */
  task_identifier?: string | null;
  /**
   * 完成操作类型
   */
  action?: "complete" | "skip" | null;
  /**
   * 完成/跳过备注
   */
  note?: string | null;
  /**
   * 时间范围
   */
  time_range?: "today" | "this_week" | "this_month" | null;
  /**
   * 指定日期 (YYYY-MM-DD)
   */
  date?: string | null;
  /**
   * 分类置信度
   */
  confidence: number;
}
