/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 报告生成 AI 输出 — use_case: report.generate。对应 CC-07 ReportContent 结构
 */
export interface ReportGenerateResponse {
  /**
   * 概览摘要
   */
  summary: string;
  performance_analysis: {
    /**
     * 收益率分析
     */
    portfolio_return: string;
    /**
     * 对标比较
     */
    benchmark_comparison: string;
    /**
     * 表现最好的持仓
     */
    top_performers: string[];
    /**
     * 表现最差的持仓
     */
    underperformers: string[];
  };
  task_analysis: {
    /**
     * 执行总结
     */
    execution_summary: string;
    /**
     * 完成率评估
     */
    completion_assessment: string;
    /**
     * 偏差分析
     */
    deviation_analysis: string;
  };
  market_context: {
    /**
     * 市场概况
     */
    market_summary: string;
    /**
     * 情绪评估
     */
    sentiment_assessment: string;
    /**
     * 关键事件
     */
    key_events: string[];
  };
  recommendations: {
    /**
     * 策略调优建议
     */
    strategy_adjustments: string[];
    /**
     * 任务改进建议
     */
    task_improvements: string[];
    /**
     * 风险提醒
     */
    risk_alerts: string[];
  };
  metrics: {
    /**
     * 综合评分
     */
    overall_score: number;
    /**
     * 纪律性评分
     */
    discipline_score: number;
    /**
     * 业绩评分
     */
    performance_score: number;
  };
}
