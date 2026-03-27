/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 市场情绪快照 — Market Intelligence Module canonical owner
 */
export interface SentimentSnapshot {
  id: string;
  snapshot_date: string;
  sentiment_regime: "fear" | "neutral" | "greed";
  fear_greed_index: number;
  /**
   * 置信度 0-1（decimal as string）
   */
  confidence: string;
  /**
   * @minItems 1
   */
  data_sources: [string, ...string[]];
  ai_run_id?: string | null;
  created_at: string;
}
