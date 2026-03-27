/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * AI output for goal-specific investment advice. Used by goal.advise PromptSpec (FEAT-12).
 */
export interface GoalAdviseResponse {
  /**
   * 1-2 sentence overall assessment of the goal's current state
   */
  assessment: string;
  /**
   * @minItems 1
   * @maxItems 4
   */
  recommendations:
    | [
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        }
      ]
    | [
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        },
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        }
      ]
    | [
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        },
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        },
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        }
      ]
    | [
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        },
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        },
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        },
        {
          /**
           * Short action title
           */
          title: string;
          /**
           * Specific, actionable recommendation with numbers
           */
          description: string;
          priority: "high" | "medium" | "low";
          action_type:
            | "adjust_allocation"
            | "change_timeline"
            | "add_strategy"
            | "rebalance"
            | "increase_contribution"
            | "review";
        }
      ];
  /**
   * 1-3 specific risk factors for this goal
   */
  risk_factors: string[];
  /**
   * Confidence level of the advice
   */
  confidence: number;
}
