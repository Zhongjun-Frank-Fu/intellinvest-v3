/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 策略版本（不可变）— Strategy Module canonical owner。一旦创建不可修改，修改策略 = 创建新版本
 */
export interface StrategyVersion {
  id: string;
  strategy_id: string;
  /**
   * 版本号（auto-increment）
   */
  version: number;
  /**
   * 投资方法论描述
   */
  methodology: string;
  /**
   * 资产配置方案（结构化 JSON）
   */
  asset_allocation: {
    [k: string]: unknown | undefined;
  };
  /**
   * 风险参数
   */
  risk_parameters: {
    [k: string]: unknown | undefined;
  };
  /**
   * 约束条件
   */
  constraints?: {
    [k: string]: unknown | undefined;
  } | null;
  /**
   * AI 生成的推理说明
   */
  rationale?: string | null;
  /**
   * 关联的 AI 运行记录
   */
  ai_run_id?: string | null;
  /**
   * 版本变更原因
   */
  change_reason?: string | null;
  /**
   * 创建即不可变
   */
  created_at: string;
}
