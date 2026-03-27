/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 任务生成 AI 输出 — use_case: task.generate
 */
export interface TaskGenerateResponse {
  /**
   * 生成的任务列表
   *
   * @minItems 1
   */
  tasks: [
    {
      title: string;
      description?: string | null;
      action_type: "buy" | "sell" | "hold" | "rebalance" | "monitor" | "research" | "alert";
      target_asset?: string | null;
      target_quantity?: string | null;
      due_date?: string | null;
      /**
       * 优先分类
       */
      category: "must" | "should" | "optional";
      rationale?: string;
    },
    ...{
      title: string;
      description?: string | null;
      action_type: "buy" | "sell" | "hold" | "rebalance" | "monitor" | "research" | "alert";
      target_asset?: string | null;
      target_quantity?: string | null;
      due_date?: string | null;
      /**
       * 优先分类
       */
      category: "must" | "should" | "optional";
      rationale?: string;
    }[]
  ];
}
