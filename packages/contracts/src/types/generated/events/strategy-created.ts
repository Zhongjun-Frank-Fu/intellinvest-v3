/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * strategy.version.created 事件 payload — Strategy Module 触发
 */
export interface StrategyVersionCreatedEventPayload {
  strategy_id: string;
  strategy_version_id: string;
  user_id: string;
  version: number;
  strategy_name: string;
  /**
   * 是否为修订（vs 首次创建）
   */
  is_revision: boolean;
}
