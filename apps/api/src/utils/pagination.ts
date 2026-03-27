import type { FastifyRequest } from 'fastify';
import { PAGINATION_DEFAULT_PAGE_SIZE, PAGINATION_MAX_PAGE_SIZE } from '@intellinvest/config';

export interface PaginationParams {
  page: number;
  pageSize: number;
}

export function parsePagination(request: FastifyRequest): PaginationParams {
  const query = request.query as Record<string, string | undefined>;
  const page = Math.max(1, parseInt(query.page ?? '1', 10) || 1);
  const pageSize = Math.min(
    PAGINATION_MAX_PAGE_SIZE,
    Math.max(1, parseInt(query.page_size ?? String(PAGINATION_DEFAULT_PAGE_SIZE), 10) || PAGINATION_DEFAULT_PAGE_SIZE),
  );
  return { page, pageSize };
}

export function paginationOffset(params: PaginationParams): number {
  return (params.page - 1) * params.pageSize;
}
