/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * AI Orchestrator 统一请求信封，所有模块调用 AI 时使用此结构
 */
export interface AIRequestEnvelope {
  /**
   * AI 用例标识
   */
  use_case:
    | "strategy.generate"
    | "strategy.revise"
    | "tactic.generate"
    | "task.generate"
    | "report.generate"
    | "market.interpret"
    | "market.sentiment"
    | "chat.respond"
    | "community.review_content";
  /**
   * 用例特定的输入数据（由各 use-case input schema 定义）
   */
  context: {
    [k: string]: unknown | undefined;
  };
  /**
   * 输出 schema 引用（覆盖 PromptSpec 默认值）
   */
  expected_schema?: string;
  /**
   * 可选覆盖参数
   */
  options?: {
    /**
     * 温度参数覆盖
     */
    temperature?: number;
    /**
     * 最大 token 覆盖
     */
    max_tokens?: number;
    /**
     * 模型覆盖（仅 admin/debug）
     */
    model_override?: string;
  };
  /**
   * 链路追踪元数据
   */
  trace_meta: {
    /**
     * 链路追踪 ID (UUID v7)
     */
    trace_id: string;
    /**
     * 行为主体 ID（user_id 或 'system'）
     */
    actor_id: string;
    /**
     * 发起调用的模块名称
     */
    source_module: string;
  };
}
