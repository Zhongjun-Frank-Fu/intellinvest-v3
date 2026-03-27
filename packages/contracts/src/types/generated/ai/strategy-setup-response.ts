/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * AI output for strategy parameter extraction from natural language. Used by strategy.setup PromptSpec.
 */
export interface StrategySetupResponse {
  /**
   * True when minimum required parameters (goal_title + risk_tolerance) are both present and non-null
   */
  ready: boolean;
  parameters: {
    /**
     * Investment goal name, e.g., 'Retirement Fund', '退休基金'
     */
    goal_title?: string | null;
    /**
     * Raw numeric string after unit conversion, e.g., '500000'
     */
    target_amount?: string | null;
    /**
     * Target date in YYYY-MM-DD format
     */
    target_date?: string | null;
    /**
     * Investment risk tolerance level
     */
    risk_tolerance?: "conservative" | "moderate" | "aggressive" | null;
    /**
     * Investment time horizon: short (<2y), medium (2-7y), long (>7y)
     */
    investment_horizon?: "short" | "medium" | "long" | null;
    /**
     * Monthly investment budget as raw numeric string
     */
    monthly_budget?: string | null;
    /**
     * Investor experience level
     */
    experience_level?: "beginner" | "intermediate" | "advanced" | null;
    /**
     * Preferred asset classes or specific tickers, e.g., ['ETF', 'AAPL', 'Tech stocks']
     */
    preferred_assets?: string[] | null;
    /**
     * Name of an existing user goal to attach strategy to
     */
    existing_goal_name?: string | null;
  };
  /**
   * List of parameter key names that are still null or missing
   */
  missing: string[];
  /**
   * Follow-up question for missing required parameters, in the user's language. Null when ready=true.
   */
  clarification_question?: string | null;
  /**
   * Extraction confidence: 0.5 = minimum ready, 1.0 = all fields present
   */
  confidence: number;
}
