/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 审计事件（不可变）— Audit Module canonical owner。一旦创建不可修改、不可删除
 */
export interface AuditEvent {
  id: string;
  trace_id: string;
  /**
   * user_id 或 'system'
   */
  actor_id: string;
  actor_type: "user" | "system" | "ai";
  /**
   * 来源模块
   */
  module: string;
  /**
   * 动作名称
   */
  action: string;
  /**
   * 操作的实体类型
   */
  entity_type: string;
  entity_id: string;
  /**
   * 变更前快照
   */
  before_snapshot?: {
    [k: string]: unknown | undefined;
  } | null;
  /**
   * 变更后快照
   */
  after_snapshot?: {
    [k: string]: unknown | undefined;
  } | null;
  /**
   * 附加元数据
   */
  metadata?: {
    [k: string]: unknown | undefined;
  } | null;
  /**
   * 不可修改
   */
  created_at: string;
}
