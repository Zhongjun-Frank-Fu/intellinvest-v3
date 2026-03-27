/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 统一 API 响应信封，包含成功响应和错误响应两种变体
 */
export type APIResponseEnvelope = APISuccessResponse | APIErrorResponse;

/**
 * 成功响应信封
 */
export interface APISuccessResponse {
  success: true;
  /**
   * 响应数据（由具体 endpoint 定义类型）
   */
  data: {
    [k: string]: unknown | undefined;
  };
  meta: ResponseMeta;
}
/**
 * 成功响应元数据
 */
export interface ResponseMeta {
  /**
   * 链路追踪 ID (UUID v7)
   */
  trace_id: string;
  /**
   * 响应时间 (ISO 8601)
   */
  timestamp: string;
  pagination?: PaginationResponseMetadata;
}
/**
 * 分页响应元数据
 */
export interface PaginationResponseMetadata {
  /**
   * 总记录数
   */
  total: number;
  /**
   * 当前页码
   */
  page: number;
  /**
   * 每页条数
   */
  page_size: number;
}
/**
 * 错误响应信封
 */
export interface APIErrorResponse {
  success: false;
  error: APIError;
  meta: ResponseMetaBase;
}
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
/**
 * 错误响应元数据（不含分页）
 */
export interface ResponseMetaBase {
  /**
   * 链路追踪 ID (UUID v7)
   */
  trace_id: string;
  /**
   * 响应时间 (ISO 8601)
   */
  timestamp: string;
}
