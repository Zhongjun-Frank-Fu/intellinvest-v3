/**
 * Admin API Client — P04-S15
 *
 * Typed fetch helpers for Admin Analytics endpoints.
 * Uses the same auth (httpOnly cookies) as the main API client.
 */

const BASE_URL = import.meta.env.PUBLIC_API_URL ?? 'http://localhost:3001';

interface APIEnvelope<T> {
  success: boolean;
  data: T;
  meta: { trace_id: string; timestamp: string; data_source?: string };
}

async function adminFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}/v3/admin${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`Admin API error: ${res.status}`);
  const envelope: APIEnvelope<T> = await res.json();
  if (!envelope.success) throw new Error('API returned failure');
  return envelope.data;
}

// ══════════════════════════════════════════════════════════
// Analytics Types
// ══════════════════════════════════════════════════════════

export interface IntentDistributionData {
  period: string;
  intents: Array<{ intent: string; total_count: number; avg_confidence: number }>;
  total_intents: number;
}

export interface SessionQualityData {
  period: string;
  buckets: Array<{
    bucket: string;
    avg_quality: number;
    min_quality: number;
    max_quality: number;
    avg_latency: number;
    session_count: number;
  }>;
  summary: { avg_quality: number; avg_latency: number; total_sessions: number } | null;
}

export interface CardUsageData {
  period: string;
  cards: Array<{
    card_type: string;
    total_usage: number;
    total_react: number;
    total_html_bridge: number;
  }>;
  total_card_types: number;
}

export interface AiCostData {
  period: string;
  daily_volume: Array<{ date: string; count: number }>;
  command_breakdown: Array<{ command: string; count: number }>;
  total_commands: number;
}

export interface AlertData {
  alerts: Array<{
    id: string;
    type: string;
    title: string;
    message: string;
    metadata: Record<string, unknown>;
    created_at: string;
    is_read: boolean;
  }>;
  count: number;
  filter: { severity: string; limit: number };
}

export interface UserActivityData {
  period: string;
  daily_activity: Array<{ day: string; active_users: number; total_events: number }>;
  top_users: Array<{ user_id: string; event_count: number }>;
  summary: { total_active_users: number; total_events: number };
}

export interface SystemHealthData {
  timestamp: string;
  quality: { avg_quality: number; avg_latency_ms: number; session_count: number };
  errors: { avg_error_rate: number };
  throughput: { events_last_5min: number; events_per_minute: number };
  alerts: { unread_count: number };
  status: 'healthy' | 'degraded' | 'critical';
}

// ══════════════════════════════════════════════════════════
// API Methods
// ══════════════════════════════════════════════════════════

export const adminApi = {
  intentDistribution: (period = '7d') =>
    adminFetch<IntentDistributionData>(`/analytics/intent-distribution?period=${period}`),

  sessionQuality: (period = '24h') =>
    adminFetch<SessionQualityData>(`/analytics/session-quality?period=${period}`),

  cardUsage: (period = '7d') =>
    adminFetch<CardUsageData>(`/analytics/card-usage?period=${period}`),

  aiCost: (period = '30d') =>
    adminFetch<AiCostData>(`/analytics/ai-cost?period=${period}`),

  alerts: (severity?: string, limit = 100) => {
    const params = new URLSearchParams();
    if (severity) params.set('severity', severity);
    params.set('limit', String(limit));
    return adminFetch<AlertData>(`/analytics/alerts?${params}`);
  },

  userActivity: (period = '7d') =>
    adminFetch<UserActivityData>(`/analytics/user-activity?period=${period}`),

  systemHealth: () =>
    adminFetch<SystemHealthData>(`/analytics/system-health`),
};
