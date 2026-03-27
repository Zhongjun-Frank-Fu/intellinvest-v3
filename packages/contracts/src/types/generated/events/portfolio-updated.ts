/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * portfolio.position.updated 事件 payload — Portfolio Module 触发
 */
export interface PortfolioPositionUpdatedEventPayload {
  portfolio_id: string;
  position_id: string;
  user_id: string;
  symbol: string;
  /**
   * 持仓变动类型
   */
  change_type: "opened" | "increased" | "decreased" | "closed";
  quantity_before: string;
  quantity_after: string;
  order_request_id: string;
}
