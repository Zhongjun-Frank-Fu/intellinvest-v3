/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 投资报告容器 — Reporting Module canonical owner
 */
export interface Report {
  id: string;
  user_id: string;
  report_type: "daily" | "weekly" | "monthly" | "strategy_review";
  period_start: string;
  period_end: string;
  current_version: number;
  status: "generating" | "ready" | "failed";
  created_at: string;
  updated_at: string;
}
