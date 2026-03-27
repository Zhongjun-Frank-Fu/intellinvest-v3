/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * AI Orchestrator 统一响应信封，包装 AI 生成的结构化输出
 */
export interface AIResponseEnvelope {
  /**
   * AI 生成的结构化输出（由各 use-case output schema 定义）
   */
  output: {
    [k: string]: unknown | undefined;
  };
  /**
   * 关联的 AIRun 记录 ID (UUID v7)
   */
  ai_run_id: string;
  /**
   * Token 使用统计
   */
  usage: {
    /**
     * 输入 token 数
     */
    input_tokens: number;
    /**
     * 输出 token 数
     */
    output_tokens: number;
    /**
     * 总 token 数
     */
    total_tokens: number;
  };
  /**
   * 端到端延迟（毫秒）
   */
  latency_ms: number;
  /**
   * 使用的 provider 标识
   */
  provider_id: string;
  /**
   * 使用的模型标识
   */
  model_id: string;
  /**
   * 是否使用了 fallback provider 或 fallback schema
   */
  fallback_used?: boolean;
  /**
   * 输出是否为降级结果（rule-based fallback）
   */
  degraded?: boolean;
}
