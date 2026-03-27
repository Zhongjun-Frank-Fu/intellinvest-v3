/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * Chat 响应规划 AI 输入 — use_case: chat.respond。Chat 作为交互入口，路由到业务模块
 */
export interface ChatRespondRequest {
  /**
   * 用户消息文本
   */
  user_message: string;
  /**
   * 最近对话历史（滑动窗口）
   */
  conversation_history?: {
    role: "user" | "assistant";
    content: string;
    timestamp?: string;
  }[];
  /**
   * 用户上下文摘要
   */
  user_context: {
    display_name: string;
    risk_tolerance?: string;
    experience_level?: string;
    active_strategy_name?: string | null;
    portfolio_summary?: {
      [k: string]: unknown | undefined;
    } | null;
    pending_tasks_count?: number;
    pending_approvals_count?: number;
  };
}
