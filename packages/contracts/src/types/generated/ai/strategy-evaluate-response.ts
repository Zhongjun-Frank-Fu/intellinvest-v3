/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 策略契合度评估 AI 输出 — use_case: strategy.evaluate
 */
export interface StrategyEvaluateResponse {
  /**
   * Overall fitness score (0-100)
   */
  fitness_score: number;
  /**
   * Letter grade
   */
  grade: "A" | "B" | "C" | "D" | "F";
  /**
   * 1-2 sentence fitness assessment
   */
  summary: string;
  /**
   * @minItems 5
   * @maxItems 5
   */
  criteria: [
    {
      name:
        | "timeline_alignment"
        | "risk_appropriateness"
        | "asset_allocation_fit"
        | "amount_feasibility"
        | "constraint_compatibility";
      score: number;
      weight: number;
      detail: string;
    },
    {
      name:
        | "timeline_alignment"
        | "risk_appropriateness"
        | "asset_allocation_fit"
        | "amount_feasibility"
        | "constraint_compatibility";
      score: number;
      weight: number;
      detail: string;
    },
    {
      name:
        | "timeline_alignment"
        | "risk_appropriateness"
        | "asset_allocation_fit"
        | "amount_feasibility"
        | "constraint_compatibility";
      score: number;
      weight: number;
      detail: string;
    },
    {
      name:
        | "timeline_alignment"
        | "risk_appropriateness"
        | "asset_allocation_fit"
        | "amount_feasibility"
        | "constraint_compatibility";
      score: number;
      weight: number;
      detail: string;
    },
    {
      name:
        | "timeline_alignment"
        | "risk_appropriateness"
        | "asset_allocation_fit"
        | "amount_feasibility"
        | "constraint_compatibility";
      score: number;
      weight: number;
      detail: string;
    }
  ];
  /**
   * @minItems 1
   */
  strengths: [string, ...string[]];
  gaps: {
    issue: string;
    severity: "high" | "medium" | "low";
    fix: string;
  }[];
  /**
   * keep=good fit, refine=needs adjustments, replace=fundamentally misaligned
   */
  recommendation: "keep" | "refine" | "replace";
}
