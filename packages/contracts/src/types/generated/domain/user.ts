/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 用户账户实体 — Identity Module canonical owner
 */
export interface User {
  /**
   * 系统唯一标识 (UUID v7)
   */
  id: string;
  /**
   * 登录邮箱（唯一）
   */
  email: string;
  /**
   * Argon2 hash
   */
  password_hash: string;
  /**
   * 显示名称
   */
  display_name: string;
  /**
   * 账户状态
   */
  status: "active" | "suspended" | "deleted";
  /**
   * 引导状态
   */
  onboarding_status: "pending" | "in_progress" | "completed";
  created_at: string;
  updated_at: string;
}
