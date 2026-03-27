/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * report.version.generated 事件 payload — Reporting Module 触发
 */
export interface ReportVersionGeneratedEventPayload {
  report_id: string;
  report_version_id: string;
  user_id: string;
  report_type: "daily" | "weekly" | "monthly" | "strategy_review";
  version: number;
  period_start: string;
  period_end: string;
  /**
   * 是否为 AI 生成（vs rule-based fallback）
   */
  ai_generated: boolean;
  ai_run_id?: string | null;
}
