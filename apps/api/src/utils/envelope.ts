import type { FastifyRequest } from 'fastify';

export interface PaginationMeta {
  total: number;
  page: number;
  page_size: number;
  has_next: boolean;
}

/** Degradation metadata for responses (T-008). */
export interface DegradationMeta {
  degraded?: boolean;
  data_source?: 'live' | 'cache' | 'mock';
  data_age_ms?: number;
}

interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta: {
    trace_id: string;
    timestamp: string;
    pagination?: PaginationMeta;
  } & DegradationMeta;
}

interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: {
    trace_id: string;
    timestamp: string;
  };
}

export function ok<T>(
  request: FastifyRequest,
  data: T,
  pagination?: { total: number; page: number; page_size: number },
  degradation?: DegradationMeta,
): SuccessEnvelope<T> {
  return {
    success: true,
    data,
    meta: {
      trace_id: request.traceId,
      timestamp: new Date().toISOString(),
      ...(pagination && {
        pagination: {
          ...pagination,
          has_next: pagination.page * pagination.page_size < pagination.total,
        },
      }),
      ...(degradation && {
        ...(degradation.degraded !== undefined && { degraded: degradation.degraded }),
        ...(degradation.data_source && { data_source: degradation.data_source }),
        ...(degradation.data_age_ms !== undefined && { data_age_ms: degradation.data_age_ms }),
      }),
    },
  };
}

export function fail(
  request: FastifyRequest,
  code: string,
  message: string,
  details?: unknown,
): ErrorEnvelope {
  return {
    success: false,
    error: { code, message, ...(details !== undefined && { details }) },
    meta: {
      trace_id: request.traceId,
      timestamp: new Date().toISOString(),
    },
  };
}
