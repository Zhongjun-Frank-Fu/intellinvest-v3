/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 报告生成 AI 输入 — use_case: report.generate。对应 CC-07 ReportInput 结构
 */
export interface ReportGenerateRequest {
  user_id: string;
  report_type: "daily" | "weekly" | "monthly";
  period: {
    start: string;
    end: string;
  };
  portfolio: {
    summary: {
      [k: string]: unknown | undefined;
    };
    positions: {
      [k: string]: unknown | undefined;
    }[];
    pnl: {
      total_return: string;
      total_return_pct: string;
      realized_pnl: string;
      unrealized_pnl: string;
    };
    orders?: {
      [k: string]: unknown | undefined;
    }[];
  };
  tasks: {
    total: number;
    completed: number;
    skipped: number;
    deferred: number;
    completion_rate: number;
    deviations?: {
      [k: string]: unknown | undefined;
    }[];
  };
  market: {
    snapshots: {
      [k: string]: unknown | undefined;
    }[];
    sentiment: {
      [k: string]: unknown | undefined;
    };
    period_return: {
      sp500: string;
      nasdaq: string;
    };
  };
  strategy: {
    current_version: {
      [k: string]: unknown | undefined;
    };
    version_changes: number;
  };
  previous_report?: {
    period_return?: string;
    completion_rate?: number;
  } | null;
}
