/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 分页请求参数与响应元数据
 */
export interface Pagination {
  [k: string]: unknown | undefined;
}
/**
 * 分页请求参数
 *
 * This interface was referenced by `Pagination`'s JSON-Schema
 * via the `definition` "PaginationParams".
 */
export interface PaginationRequestParameters {
  /**
   * 页码（从 1 开始）
   */
  page?: number;
  /**
   * 每页条数
   */
  page_size?: number;
  /**
   * 排序字段
   */
  sort_by?: string;
  /**
   * 排序方向
   */
  sort_order?: "asc" | "desc";
}
/**
 * 分页响应元数据
 *
 * This interface was referenced by `Pagination`'s JSON-Schema
 * via the `definition` "PaginationMeta".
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
