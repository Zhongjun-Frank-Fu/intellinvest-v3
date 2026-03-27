/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 报告意图分类 AI 输出 — use_case: report.setup
 */
export interface ReportSetupResponse {
  /**
   * 报告操作子意图
   */
  intent_subtype: "generate" | "view" | "compare";
  /**
   * 报告类型，null 则默认 weekly
   */
  report_type?: "daily" | "weekly" | "monthly" | "strategy_review" | null;
  /**
   * 时间范围
   */
  period?: "today" | "this_week" | "last_week" | "this_month" | "last_month" | "this_quarter" | "custom";
  /**
   * 自定义起始日期 (YYYY-MM-DD)
   */
  period_start?: string | null;
  /**
   * 自定义结束日期 (YYYY-MM-DD)
   */
  period_end?: string | null;
  /**
   * 筛选特定策略名称
   */
  strategy_filter?: string | null;
  /**
   * 对比周期
   */
  compare_with?: "last_week" | "last_month" | "last_quarter" | null;
  /**
   * 分类置信度
   */
  confidence: number;
}
