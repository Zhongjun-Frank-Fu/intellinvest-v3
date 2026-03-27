/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * AI 运行记录 — AI Orchestration Module canonical owner。记录每次 AI 调用的完整追踪
 */
export interface AIRun {
  id: string;
  /**
   * 链路追踪 ID
   */
  trace_id: string;
  /**
   * AI use case 标识
   */
  use_case: string;
  /**
   * 使用的 prompt 标识
   */
  prompt_id: string;
  /**
   * 使用的 prompt 版本
   */
  prompt_version: string;
  /**
   * 使用的 provider 标识
   */
  provider_id: string;
  /**
   * 使用的模型标识
   */
  model_id: string;
  /**
   * 输入 hash（不存原文）
   */
  input_hash: string;
  /**
   * 输出是否通过 schema 校验
   */
  output_valid: boolean;
  fallback_used?: boolean;
  latency_ms: number;
  token_input: number;
  token_output: number;
  error_message?: string | null;
  created_at: string;
}
