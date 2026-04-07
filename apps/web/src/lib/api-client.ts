import type {
  User,
  Strategy,
  StrategyVersion,
  Tactic,
  UserGoal,
  DailyTask,
  Task,
  Portfolio,
  Position,
} from '@intellinvest/contracts';

import { isSessionDead, reportAuthFailure, reportRateLimit } from './auth-recovery';

// In production, use the same-origin proxy (/api) to avoid third-party cookie
// blocking on mobile browsers. In development, call the API directly.
const BASE_URL = import.meta.env.DEV
  ? 'http://localhost:3001'
  : '/api';

// ─── Strategy Metrics Types ─────────────────────────────────

export interface StrategyMetrics {
  expected_return: number;
  risk_score: number;
  diversification_score: number;
  max_drawdown_estimate: number;
  sharpe_estimate: number;
}

export interface MetricDelta {
  old: number;
  new: number;
  change: number;
  pct_change: number;
  direction: 'better' | 'worse' | 'neutral';
}

export interface AllocationChange {
  asset: string;
  old_weight: number;
  new_weight: number;
  change: number;
}

export interface VersionComparison {
  metrics_delta: Record<keyof StrategyMetrics, MetricDelta>;
  allocation_changes: AllocationChange[];
  methodology_changed: boolean;
  risk_params_changed: boolean;
}

export interface RefinePreviewData {
  preview: {
    methodology: string;
    asset_allocation: Record<string, unknown>;
    risk_parameters: Record<string, unknown>;
    constraints?: Record<string, unknown> | null;
    rationale?: string;
    rationale_detailed?: string;
    risk_assessment?: string;
    predicted_tactics?: Array<{ title: string; action_type: string; target_asset?: string | null; frequency: string }>;
    metrics: StrategyMetrics;
  };
  current: {
    version: number;
    methodology: string;
    asset_allocation: Record<string, unknown>;
    risk_parameters: Record<string, unknown>;
    metrics: StrategyMetrics;
  };
  comparison: VersionComparison;
  ai_run_id?: string;
  usage?: Record<string, unknown>;
  source?: 'llm' | 'local';
}

/**
 * Returns the API base URL for use in islands that cannot use `import.meta.env`.
 * Reads from the `<meta name="api-base-url">` tag injected by layouts,
 * falling back to the compile-time env var.
 */
export function getApiBaseUrl(): string {
  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="api-base-url"]');
    if (meta) return meta.getAttribute('content') ?? BASE_URL;
  }
  return BASE_URL;
}

/**
 * Lightweight fetch wrapper for public endpoints (no auth required).
 * Market data islands use this instead of hardcoded URLs.
 */
export async function publicFetch<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/v3${path}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.data ?? null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface APIEnvelope<T> {
  success: boolean;
  data: T;
  meta: {
    trace_id: string;
    timestamp: string;
    pagination?: {
      total: number;
      page: number;
      page_size: number;
      has_next: boolean;
    };
  };
}

interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasNext: boolean;
}

/**
 * Core fetch wrapper. Auth is handled via httpOnly cookies (`credentials: 'include'`).
 * On 401, automatically attempts one silent refresh before throwing.
 * Integrates with auth-recovery circuit breaker to prevent request floods.
 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Circuit breaker: abort immediately if session is unrecoverable or rate-limited.
  // EXCEPT for login/register — these must always work so users can re-authenticate.
  const isAuthEntry = path === '/identity/login' || path === '/identity/register';
  if (isSessionDead() && !isAuthEntry) {
    throw new ApiError(503, 'SESSION_DEAD', 'Auth recovery in progress');
  }

  const base = getApiBaseUrl();
  let res = await fetch(`${base}/v3${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  // 429 — rate limited: trip the circuit breaker
  if (res.status === 429) {
    const retryAfter = parseInt(res.headers.get('Retry-After') ?? '60', 10) * 1000;
    reportRateLimit(retryAfter);
    throw new ApiError(429, 'RATE_LIMITED', 'Too many requests, backing off');
  }

  // If 401 and not already an auth endpoint, try a silent token refresh once
  if (res.status === 401 && !path.startsWith('/identity/')) {
    const refreshed = await silentRefresh();
    if (refreshed) {
      res = await fetch(`${base}/v3${path}`, {
        ...init,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...init?.headers,
        },
      });
    } else {
      // Refresh failed — session is unrecoverable, trigger recovery
      reportAuthFailure();
      throw new ApiError(401, 'SESSION_EXPIRED', 'Session expired, redirecting to login');
    }
  }

  if (!res.ok) {
    let code = 'UNKNOWN_ERROR';
    let message = `Request failed with status ${res.status}`;
    try {
      const body = await res.json();
      if (body.error) {
        code = body.error.code ?? code;
        message = body.error.message ?? message;
      }
    } catch {
      // Response not JSON
    }
    throw new ApiError(res.status, code, message);
  }

  const json: APIEnvelope<T> = await res.json();
  return json.data;
}

/**
 * Attempt to refresh the access token using the refresh cookie.
 * Returns true if refresh succeeded, false otherwise.
 */
let _refreshing: Promise<boolean> | null = null;
async function silentRefresh(): Promise<boolean> {
  // Don't attempt refresh if circuit breaker is tripped
  if (isSessionDead()) return false;

  // Deduplicate concurrent refresh attempts
  if (_refreshing) return _refreshing;
  _refreshing = (async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/v3/identity/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') ?? '60', 10) * 1000;
        reportRateLimit(retryAfter);
        return false;
      }
      return res.ok;
    } catch {
      return false;
    } finally {
      _refreshing = null;
    }
  })();
  return _refreshing;
}

async function requestPaginated<T>(
  path: string,
  page = 1,
  pageSize = 20,
): Promise<PaginatedResult<T>> {
  const separator = path.includes('?') ? '&' : '?';
  const url = `${path}${separator}page=${page}&page_size=${pageSize}`;
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/v3${url}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    throw new ApiError(res.status, 'UNKNOWN_ERROR', `Request failed with status ${res.status}`);
  }

  const json: APIEnvelope<Record<string, T[]> | T[]> = await res.json();

  // Extract items array from data — handle both wrapped objects and raw arrays.
  // Wrapped: { portfolios: [...] } → Object.values()[0]
  // Raw array: [...] → use directly (shouldn't happen with normalized backend, but defensive)
  let items: T[];
  if (Array.isArray(json.data)) {
    items = json.data;
  } else {
    // Find the first array value in the data object
    const values = Object.values(json.data);
    const arr = values.find((v) => Array.isArray(v));
    items = (arr as T[] | undefined) ?? [];
  }

  const pagination = json.meta.pagination;

  return {
    items,
    total: pagination?.total ?? items.length,
    page: pagination?.page ?? page,
    pageSize: pagination?.page_size ?? pageSize,
    hasNext: pagination?.has_next ?? false,
  };
}

export const api = {
  auth: {
    register: (email: string, password: string, displayName: string) =>
      request<{ user: User; token: string }>('/identity/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, display_name: displayName }),
      }),
    login: (email: string, password: string) =>
      request<{ user: User; token: string; refresh_token: string }>('/identity/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    /** Refresh access token using httpOnly refresh cookie. */
    refresh: () =>
      request<{ token: string; refresh_token: string }>('/identity/refresh', {
        method: 'POST',
      }),
    /** Clear auth cookies on the server. */
    logout: () =>
      request<{ message: string }>('/identity/logout', {
        method: 'POST',
      }),
    me: () => request<{ user: User }>('/identity/me'),
    updateProfile: (data: { display_name?: string }) =>
      request<{ user: User }>('/identity/me', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    deleteAccount: () =>
      request<{ message: string; deletion_date: string }>('/identity/me', { method: 'DELETE' }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ message: string }>('/identity/password/change', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      }),
    exportData: () =>
      request<{ export: Record<string, unknown> }>('/identity/export', { method: 'POST' }),
  },

  settings: {
    get: () => request<{ settings: Record<string, unknown> }>('/identity/settings'),
    update: (data: Record<string, unknown>) =>
      request<{ settings: Record<string, unknown> }>('/identity/settings', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
  },

  goals: {
    list: (page?: number, pageSize?: number) =>
      requestPaginated<UserGoal>('/strategies/goals', page, pageSize),
    get: (id: string) =>
      request<{ goal: UserGoal; strategies: Strategy[] }>(`/strategies/goals/${id}`),
    create: (data: { title: string; description?: string; target_amount?: string; target_date?: string; priority?: number }) =>
      request<{ goal: UserGoal }>('/strategies/goals', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { title?: string; description?: string; target_amount?: string; target_date?: string; priority?: number; status?: 'active' | 'achieved' | 'abandoned' }) =>
      request<{ goal: UserGoal }>(`/strategies/goals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<{ message: string }>(`/strategies/goals/${id}`, { method: 'DELETE' }),
    getDetails: (id: string) =>
      request<{
        goal: UserGoal;
        strategies: Array<{ id: string; name: string; status: string; tactic_count: number; allocation_summary: string | null; methodology: string | null }>;
        active_tasks: Array<{ id: string; title: string; action_type: string; target_asset: string | null; due_date: string | null; status: string }>;
        recent_executions: Array<{ id: string; symbol: string; intentType: string; quantity: string; status: string; createdAt: string }>;
        stats: { strategy_count: number; active_task_count: number; completed_task_count: number; execution_count: number };
      }>(`/strategies/goals/${id}/details`),
    enhance: (id: string) =>
      request<{ goal: UserGoal; enhanced?: boolean; skipped?: boolean; ai_run_id?: string }>(`/strategies/goals/${id}/enhance`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
  },

  strategies: {
    list: (page?: number, pageSize?: number) =>
      requestPaginated<Strategy>('/strategies', page, pageSize),
    get: (id: string) =>
      request<{ strategy: Strategy; versions: StrategyVersion[] }>(`/strategies/${id}`),
    create: (data: {
      goal_id: string;
      name: string;
      methodology: string;
      asset_allocation: Record<string, unknown>;
      risk_parameters: Record<string, unknown>;
      constraints?: Record<string, unknown>;
      rationale?: string;
    }) =>
      request<{ strategy: Strategy; version: StrategyVersion }>('/strategies', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    generate: (data: {
      goal_id: string;
      risk_tolerance?: string;
      market_context?: string;
      holdings_summary?: string;
    }) =>
      request<{ strategy: Strategy; version: StrategyVersion; ai_run_id: string }>('/strategies/generate', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    activate: (id: string) =>
      request<{ strategy: Strategy }>(`/strategies/${id}/activate`, { method: 'PATCH', body: '{}' }),
    pause: (id: string) =>
      request<{ strategy: Strategy }>(`/strategies/${id}/pause`, { method: 'PATCH', body: '{}' }),
    /** List tactics for a strategy's current version. */
    tactics: (id: string) =>
      request<{ tactics: Tactic[] }>(`/strategies/${id}/tactics`),
    /** AI chain: generate tactics + tasks + daily tasks for a strategy. */
    generateTasks: (id: string) =>
      request<{ tactics: Record<string, unknown>[]; tasks_generated: number; daily_tasks_generated: number; ai_run_id: string }>(`/strategies/${id}/generate-tasks`, {
        method: 'POST',
      }),
    /** Update a tactic (status, title, etc.). */
    updateTactic: (strategyId: string, tacticId: string, data: { status?: string; title?: string; description?: string; priority?: number }) =>
      request<{ tactic: Tactic }>(`/strategies/${strategyId}/tactics/${tacticId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    /** Delete a tactic with cascade. */
    deleteTactic: (strategyId: string, tacticId: string) =>
      request<{ deleted: boolean }>(`/strategies/${strategyId}/tactics/${tacticId}`, {
        method: 'DELETE',
      }),
    /** Regenerate tasks for a single tactic. */
    regenerateTacticTasks: (strategyId: string, tacticId: string) =>
      request<{ tactic_id: string; tasks_generated: number; daily_tasks_generated: number; ai_run_id: string }>(`/strategies/${strategyId}/tactics/${tacticId}/generate-tasks`, {
        method: 'POST',
      }),
    /** Refine a tactic with AI instructions. */
    refineTactic: (strategyId: string, tacticId: string, instructions: string) =>
      request<{ tactic: Tactic; rationale: string | null; ai_run_id: string }>(`/strategies/${strategyId}/tactics/${tacticId}/refine`, {
        method: 'POST',
        body: JSON.stringify({ instructions }),
      }),
    /** AI-powered strategy refinement → creates new version. */
    refine: (id: string, data: { instructions: string; risk_tolerance?: string; market_context?: string }) =>
      request<{ strategy: Strategy; version: StrategyVersion; ai_run_id: string; usage?: Record<string, unknown> }>(`/strategies/${id}/refine`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    /** Preview strategy refinement without committing. */
    previewRefine: (id: string, data: { instructions: string; risk_tolerance?: string; market_context?: string }) =>
      request<RefinePreviewData>(`/strategies/${id}/preview-refine`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    /** Apply a previewed refinement (no AI call). */
    applyRefine: (id: string, data: {
      methodology: string;
      asset_allocation: Record<string, unknown>;
      risk_parameters: Record<string, unknown>;
      constraints?: Record<string, unknown> | null;
      rationale?: string;
      change_reason: string;
      ai_run_id?: string;
    }) =>
      request<{ strategy: Strategy; version: StrategyVersion; tactics_generated: number; metrics: StrategyMetrics }>(`/strategies/${id}/apply-refine`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    /** Evaluate strategy fitness against linked goal. */
    evaluate: (id: string, force?: boolean) =>
      request<Record<string, unknown>>(`/strategies/${id}/evaluate${force ? '?force=true' : ''}`, {
        method: 'POST',
      }),
    /** Run backtest on a strategy using its asset allocation. */
    backtest: (id: string, opts?: { strategy_id?: string; strategy_params?: Record<string, unknown>; initial_capital?: number; start_date?: string; end_date?: string }) =>
      request<Record<string, unknown>>(`/strategies/${id}/backtest`, {
        method: 'POST',
        body: JSON.stringify(opts ?? {}),
      }),
  },

  tasks: {
    daily: (page?: number, pageSize?: number, date?: string) =>
      requestPaginated<DailyTask>(`/tasks/daily${date ? `?date=${date}` : ''}`, page, pageSize),
    get: (id: string) => request<{ daily_task: DailyTask }>(`/tasks/daily/${id}`),
    complete: (id: string) =>
      request<{ daily_task: DailyTask }>(`/tasks/daily/${id}/complete`, { method: 'PATCH' }),
    skip: (id: string) =>
      request<{ daily_task: DailyTask }>(`/tasks/daily/${id}/skip`, { method: 'PATCH' }),
    upcoming: (days = 7) =>
      request<{ tasks: DailyTask[]; start_date: string; end_date: string }>(`/tasks/daily/upcoming?days=${days}`),
    stats: (start?: string, end?: string) => {
      const today = new Date().toISOString().slice(0, 10);
      const s = start ?? today;
      const e = end ?? today;
      return request<{ stats: { pending: number; completed: number; skipped: number; deferred: number; total: number; by_type: Record<string, number> }; start_date: string; end_date: string }>(`/tasks/daily/stats?start=${s}&end=${e}`);
    },
    create: (data: { title: string; action_type: string; target_asset?: string; target_quantity?: string; due_date?: string; tactic_id?: string }) =>
      request<{ task: Task; daily_task: DailyTask }>('/tasks/daily', { method: 'POST', body: JSON.stringify(data) }),
    generate: (strategyId?: string) =>
      request<{ tasks_created: number; daily_tasks_created: number; strategy_ids: string[]; source: string }>('/tasks/daily/generate', {
        method: 'POST',
        body: JSON.stringify(strategyId ? { strategy_id: strategyId } : {}),
      }),
    /** V2 pipeline: Context → LLM Decompose → Validate → Score → Materialize */
    generateV2: (opts?: { strategy_id?: string; trigger?: string; enable_llm?: boolean }) =>
      request<{
        user_id: string;
        total_tasks_created: number;
        total_daily_tasks_created: number;
        strategy_ids: string[];
        runs: Array<{
          generation_run_id: string;
          tactic_id: string;
          trigger: string;
          source: string;
          candidates_produced: number;
          candidates_valid: number;
          candidates_materialized: number;
          latency_ms: number;
        }>;
      }>('/tasks/daily/generate-v2', {
        method: 'POST',
        body: JSON.stringify(opts ?? {}),
      }),
    /** Batch create tasks from chat-generated proposals */
    batch: (proposals: Array<{
      title: string;
      description?: string;
      action_type?: string;
      target_asset?: string;
      target_quantity?: string;
      category?: string;
      due_date?: string;
      tactic_id?: string;
    }>, strategyId?: string) =>
      request<{ tasks_created: number; tasks: Array<{ task_id: string; daily_task_id: string; title: string }> }>('/tasks/daily/batch', {
        method: 'POST',
        body: JSON.stringify({ proposals, strategy_id: strategyId }),
      }),
  },

  portfolio: {
    list: (page?: number, pageSize?: number) =>
      requestPaginated<Portfolio>('/portfolios', page, pageSize),
    get: (id: string) => request<{ portfolio: Portfolio }>(`/portfolios/${id}`),
    positions: (id: string) =>
      request<{ positions: Position[] }>(`/portfolios/${id}/positions`),
    sync: (id: string) =>
      request<{ portfolio: Portfolio; sync_status: string }>(`/portfolios/${id}/sync`, { method: 'POST' }),
    create: (data: { name: string; initial_cash?: string; base_currency?: string; portfolio_type?: string }) =>
      request<{ portfolio: Portfolio; positions: Position[] }>('/portfolios/', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: { name?: string; base_currency?: string }) =>
      request<{ portfolio: Portfolio }>(`/portfolios/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    delete: (id: string) =>
      request<{ message: string }>(`/portfolios/${id}`, { method: 'DELETE' }),
    addPosition: (id: string, data: { symbol: string; asset_type: string; quantity: string; cost_basis: string }) =>
      request<{ position: Position }>(`/portfolios/${id}/positions`, { method: 'POST', body: JSON.stringify(data) }),
    updatePosition: (id: string, positionId: string, data: { quantity?: string; cost_basis?: string }) =>
      request<{ position: Position } | { deleted: boolean; cash_refunded: string }>(`/portfolios/${id}/positions/${positionId}`, { method: 'PATCH', body: JSON.stringify(data) }),
    removePosition: (id: string, positionId: string) =>
      request<{ deleted: boolean; cash_refunded: string }>(`/portfolios/${id}/positions/${positionId}`, { method: 'DELETE' }),
    linkStrategy: (id: string, strategyId: string) =>
      request<{ portfolio: Portfolio }>(`/portfolios/${id}/link-strategy`, { method: 'POST', body: JSON.stringify({ strategy_id: strategyId }) }),
    unlinkStrategy: (id: string) =>
      request<{ portfolio: Portfolio }>(`/portfolios/${id}/link-strategy`, { method: 'DELETE' }),
  },

  execution: {
    pending: (page?: number, pageSize?: number) =>
      requestPaginated<Record<string, unknown>>('/execution/pending', page, pageSize),
    history: (page?: number, pageSize?: number) =>
      requestPaginated<Record<string, unknown>>('/execution/history', page, pageSize),
    get: (id: string) =>
      request<{ intent: Record<string, unknown>; orders: Record<string, unknown>[] }>(`/execution/${id}`),
    approve: (id: string, data?: { order_type?: string; time_in_force?: string; limit_price?: string }) =>
      request<{ intent: Record<string, unknown>; order: Record<string, unknown> }>(`/execution/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify(data ?? {}),
      }),
    reject: (id: string) =>
      request<{ intent: Record<string, unknown> }>(`/execution/${id}/reject`, { method: 'POST' }),
  },

  market: {
    snapshot: () =>
      request<{ snapshot: Record<string, unknown> }>('/market/snapshot'),
    snapshots: () =>
      request<{ snapshots: Record<string, unknown>[] }>('/market/snapshots'),
    news: (page?: number, pageSize?: number, symbol?: string) => {
      const params = symbol ? `?symbol=${encodeURIComponent(symbol)}` : '';
      return requestPaginated<Record<string, unknown>>(`/market/news${params}`, page, pageSize);
    },
    sentiment: () =>
      request<{ sentiment: Record<string, unknown> }>('/market/sentiment'),
    sentimentHistory: () =>
      request<{ history: Record<string, unknown>[] }>('/market/sentiment/history'),
    // New endpoints
    quote: (symbol: string) =>
      request<{ quote: Record<string, unknown> }>(`/market/quote/${symbol}`),
    quotes: (symbols: string[]) =>
      request<{ quotes: Record<string, unknown>[] }>(`/market/quotes?symbols=${symbols.join(',')}`),
    indicators: (symbol: string) =>
      request<{ indicators: Record<string, unknown> }>(`/market/indicators/${symbol}`),
    sectors: () =>
      request<{ sectors: Record<string, unknown>[] }>('/market/sectors'),
    movers: (type?: 'gainer' | 'loser') =>
      request<{ movers: Record<string, unknown>[] }>(`/market/movers${type ? `?type=${type}` : ''}`),
    state: () =>
      request<Record<string, unknown>>('/market/state'),
  },

  notifications: {
    list: (page?: number, pageSize?: number) =>
      requestPaginated<Record<string, unknown>>('/notifications', page, pageSize),
    unreadCount: () =>
      request<{ unread_count: number }>('/notifications/unread-count'),
    markRead: (id: string) =>
      request<{ notification: Record<string, unknown> }>(`/notifications/${id}/read`, { method: 'PATCH' }),
    markAllRead: () =>
      request<{ message: string }>('/notifications/read-all', { method: 'POST' }),
    streamUrl: () => `${getApiBaseUrl()}/v3/notifications/stream`,
  },

  community: {
    list: (page?: number, pageSize?: number, sort?: 'recent' | 'trending' | 'top') => {
      const params = sort ? `?sort=${sort}` : '';
      return requestPaginated<Record<string, unknown>>(`/community${params}`, page, pageSize);
    },
    get: (id: string) =>
      request<{ strategy: Record<string, unknown> }>(`/community/${id}`),
    publish: (data: { strategy_id: string; title: string; description?: string; tags?: string[]; risk_level: string; expected_return?: string }) =>
      request<{ strategy: Record<string, unknown> }>('/community/publish', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    unlist: (id: string) =>
      request<{ strategy: Record<string, unknown> }>(`/community/${id}`, { method: 'DELETE' }),
    reviews: (id: string, page?: number, pageSize?: number) =>
      requestPaginated<Record<string, unknown>>(`/community/${id}/reviews`, page, pageSize),
    addReview: (id: string, data: { rating: number; comment?: string }) =>
      request<{ review: Record<string, unknown> }>(`/community/${id}/reviews`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    clone: (id: string) =>
      request<{ clone: Record<string, unknown>; strategy: Record<string, unknown> }>(`/community/${id}/clone`, { method: 'POST' }),
  },

  connectors: {
    list: () =>
      request<{ connectors: Record<string, unknown>[] }>('/connectors'),
    get: (id: string) =>
      request<{ connector: Record<string, unknown> }>(`/connectors/${id}`),
    register: (data: { connector_type: string; provider_name: string; credentials_ref: string; metadata?: Record<string, unknown> }) =>
      request<{ connector: Record<string, unknown> }>('/connectors/register', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    connect: (id: string) =>
      request<{ connector: Record<string, unknown> }>(`/connectors/${id}/connect`, { method: 'PATCH' }),
    disconnect: (id: string) =>
      request<{ connector: Record<string, unknown> }>(`/connectors/${id}/disconnect`, { method: 'PATCH' }),
    remove: (id: string) =>
      request<{ message: string }>(`/connectors/${id}`, { method: 'DELETE' }),
  },

  reports: {
    list: (page?: number, pageSize?: number) =>
      requestPaginated<Record<string, unknown>>('/reports', page, pageSize),
    get: (id: string) =>
      request<{ report: Record<string, unknown> }>(`/reports/${id}`),
    generate: (data: { report_type: string; period_start: string; period_end: string }) =>
      request<{ report: Record<string, unknown> }>('/reports/generate', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  chat: {
    send: (message: string, conversationId?: string, setupState?: Record<string, unknown>, formData?: Record<string, unknown>) =>
      request<{
        response_text: string;
        conversation_id: string;
        intent: string | null;
        suggested_actions: string[];
        requires_confirmation: boolean;
        card_data?: Record<string, unknown> | null;
        _setup_state?: Record<string, unknown> | null;
        emotion?: string;
        ai_run_id: string;
      }>('/chat', {
        method: 'POST',
        body: JSON.stringify({
          message,
          conversation_id: conversationId,
          ...(setupState ? { _setup_state: setupState } : {}),
          ...(formData ? { form_data: formData } : {}),
        }),
      }),
    /** System-initiated entry (zero AI tokens) */
    systemEntry: (intent: string, params?: Record<string, string>, conversationId?: string) =>
      request<{
        conversation_id: string;
        user_message: string;
        response_text: string;
        card_data?: Record<string, unknown> | null;
        suggested_actions: Array<{ icon: string; label: string; href?: string; action_type?: string; primary?: boolean }>;
        session_state: Record<string, unknown>;
        ai_invoked: boolean;
      }>('/chat/system-entry', {
        method: 'POST',
        body: JSON.stringify({ intent, params: params ?? {}, conversation_id: conversationId }),
      }),

    streamUrl: () => `${getApiBaseUrl()}/v3/chat/stream`,
    /**
     * Stream a chat message via SSE (POST /v3/chat/stream).
     * Calls `onChunk` for each text fragment and `onDone` when the stream ends.
     * Returns an AbortController so the caller can cancel.
     */
    stream: (
      message: string,
      callbacks: {
        onChunk: (text: string) => void;
        onDone: (usage?: Record<string, unknown>) => void;
        onError: (err: { error_code: string; message: string }) => void;
      },
      conversationId?: string,
    ): AbortController => {
      const controller = new AbortController();
      (async () => {
        try {
          const res = await fetch(`${getApiBaseUrl()}/v3/chat/stream`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message, conversation_id: conversationId }),
            signal: controller.signal,
          });

          if (!res.ok || !res.body) {
            callbacks.onError({
              error_code: 'STREAM_CONNECT_ERROR',
              message: `Stream failed with status ${res.status}`,
            });
            return;
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            let currentEvent = '';
            for (const line of lines) {
              if (line.startsWith('event: ')) {
                currentEvent = line.slice(7).trim();
              } else if (line.startsWith('data: ')) {
                const raw = line.slice(6);
                try {
                  const data = JSON.parse(raw);
                  if (currentEvent === 'chunk' && data.text) {
                    callbacks.onChunk(data.text);
                  } else if (currentEvent === 'done') {
                    callbacks.onDone(data.usage);
                  } else if (currentEvent === 'error') {
                    callbacks.onError(data);
                  }
                } catch {
                  // skip malformed JSON
                }
                currentEvent = '';
              }
            }
          }
        } catch (err: unknown) {
          if ((err as Error).name !== 'AbortError') {
            callbacks.onError({
              error_code: 'STREAM_ERROR',
              message: (err as Error).message ?? 'Stream failed',
            });
          }
        }
      })();
      return controller;
    },
  },

  conversations: {
    create: (title?: string, context?: string) =>
      request<{
        id: string;
        user_id: string;
        title: string;
        context: string | null;
        status: string;
        created_at: string;
        updated_at: string;
      }>('/conversations', {
        method: 'POST',
        body: JSON.stringify({ ...(title ? { title } : {}), ...(context ? { context } : {}) }),
      }),

    list: (page = 1, pageSize = 20) =>
      requestPaginated<{
        id: string;
        title: string;
        context: string | null;
        status: string;
        created_at: string;
        updated_at: string;
      }>('/conversations', page, pageSize),

    get: (id: string) =>
      request<{
        id: string;
        user_id: string;
        title: string;
        context: string | null;
        status: string;
        created_at: string;
        updated_at: string;
      }>(`/conversations/${id}`),

    getMessages: async (id: string, page = 1, pageSize = 50) => {
      type Msg = {
        id: string;
        conversation_id: string;
        role: 'user' | 'assistant';
        content: string;
        card_data: Record<string, unknown> | null;
        setup_state: Record<string, unknown> | null;
        emotion: string | null;
        created_at: string;
      };
      // Backend returns paginated envelope: data is the messages array, pagination in meta
      const result = await requestPaginated<Msg>(`/conversations/${id}/messages`, page, pageSize);
      return result;
    },

    update: (id: string, data: { title?: string; status?: 'active' | 'archived' }) =>
      request<{
        id: string;
        title: string;
        status: string;
        updated_at: string;
      }>(`/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    delete: (id: string) =>
      request<{ deleted: boolean }>(`/conversations/${id}`, { method: 'DELETE' }),
  },
};
