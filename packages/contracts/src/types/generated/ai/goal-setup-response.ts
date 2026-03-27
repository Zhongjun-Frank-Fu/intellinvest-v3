/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * AI output for goal parameter extraction + sub-intent classification. Used by goal.setup PromptSpec (FEAT-8).
 */
export interface GoalSetupResponse {
  /**
   * True when title is non-null (for create intent) or always true for list/progress/update intents
   */
  ready: boolean;
  parameters: {
    /**
     * Goal name, e.g., 'Retirement Fund', '退休基金'
     */
    title?: string | null;
    /**
     * Raw numeric string after unit conversion, e.g., '500000'
     */
    target_amount?: string | null;
    /**
     * Target date in YYYY-MM-DD format
     */
    target_date?: string | null;
    /**
     * Optional goal description
     */
    description?: string | null;
    /**
     * Goal priority: 1=highest, 5=lowest
     */
    priority?: number | null;
  };
  /**
   * Parameter key names that are still null or missing
   */
  missing: string[];
  /**
   * Sub-intent classification: what the user wants to do with goals
   */
  intent_subtype: "create" | "list" | "progress" | "update" | "advise";
  /**
   * Follow-up question in user's language for missing required fields. Null when ready=true.
   */
  clarification_question?: string | null;
  /**
   * Extraction confidence: 0.5 (title only) to 1.0 (all fields)
   */
  confidence: number;
  /**
   * Name of matched existing goal, if user references one
   */
  existing_goal_match?: string | null;
  /**
   * Fields to update when intent_subtype='update' (e.g., { target_amount: '600000' } or { status: 'achieved' })
   */
  update_fields?: {
    [k: string]: unknown | undefined;
  } | null;
}
