/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * AI Orchestrator 错误信封，用于 AI 调用失败时的结构化错误返回
 */
export interface AIError {
  /**
   * AI 相关错误码
   */
  error_code: string;
  /**
   * 人类可读错误描述
   */
  message: string;
  /**
   * 触发错误的 AI use case
   */
  use_case: string;
  /**
   * 出错的 provider 标识
   */
  provider_id?: string;
  /**
   * 已重试次数
   */
  retry_count?: number;
  /**
   * 是否尝试过 fallback
   */
  fallback_attempted?: boolean;
  /**
   * 关联的 AIRun 记录 ID（如果已创建）
   */
  ai_run_id?: string;
  /**
   * 链路追踪 ID
   */
  trace_id?: string;
  /**
   * 错误详情（schema validation errors 等）
   */
  details?: {
    [k: string]: unknown | undefined;
  };
}
