/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 统一 API 错误格式，包含错误码、描述与可选详情
 */
export interface APIError {
  /**
   * 错误码，格式 E{category}{module}{sequence}，如 E3010
   */
  code: string;
  /**
   * 人类可读错误描述
   */
  message: string;
  /**
   * 校验错误详情、上下文信息等
   */
  details?: {
    [k: string]: unknown | undefined;
  };
}
