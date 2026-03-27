/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 战术生成 AI 输出 — use_case: tactic.generate
 */
export interface TacticGenerateResponse {
  /**
   * 生成的战术列表
   *
   * @minItems 1
   */
  tactics: [
    {
      title: string;
      description: string;
      action_type: "buy" | "sell" | "hold" | "rebalance" | "monitor" | "research";
      target_asset?: string | null;
      frequency: "once" | "daily" | "weekly" | "monthly" | "quarterly";
      parameters?: {
        [k: string]: unknown | undefined;
      } | null;
      priority: number;
      rationale?: string;
    },
    ...{
      title: string;
      description: string;
      action_type: "buy" | "sell" | "hold" | "rebalance" | "monitor" | "research";
      target_asset?: string | null;
      frequency: "once" | "daily" | "weekly" | "monthly" | "quarterly";
      parameters?: {
        [k: string]: unknown | undefined;
      } | null;
      priority: number;
      rationale?: string;
    }[]
  ];
}
