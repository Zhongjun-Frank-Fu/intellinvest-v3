/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 投资策略容器 — Strategy Module canonical owner
 */
export interface Strategy {
  id: string;
  user_id: string;
  goal_id: string;
  name: string;
  current_version: number;
  status: "draft" | "active" | "paused" | "archived";
  created_at: string;
  updated_at: string;
}
