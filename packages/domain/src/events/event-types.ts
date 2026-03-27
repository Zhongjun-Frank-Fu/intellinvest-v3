/**
 * Central registry of domain event type constants.
 * Use these instead of raw strings for type safety and discoverability.
 */
export const EVENT_TYPES = {
  // ── Identity ──
  'user.created': 'user.created',
  'user.updated': 'user.updated',

  // ── Goals ──
  'goal.created': 'goal.created',
  'goal.updated': 'goal.updated',
  'goal.achieved': 'goal.achieved',

  // ── Strategy ──
  'strategy.created': 'strategy.created',
  'strategy.updated': 'strategy.updated',
  'strategy.activated': 'strategy.activated',
  'strategy.version.created': 'strategy.version.created',

  // ── Tasks ──
  'task.generated': 'task.generated',
  'task.completed': 'task.completed',
  'task.skipped': 'task.skipped',

  // ── Portfolio & Execution ──
  'portfolio.created': 'portfolio.created',
  'portfolio.updated': 'portfolio.updated',
  'execution.proposed': 'execution.proposed',
  'execution.approved': 'execution.approved',
  'execution.rejected': 'execution.rejected',
  'order.filled': 'order.filled',

  // ── Market Intelligence ──
  'market.snapshot.created': 'market.snapshot.created',
  'market.ingested': 'market.ingested',

  // ── Reporting ──
  'report.generated': 'report.generated',

  // ── Community ──
  'strategy.published': 'strategy.published',
  'strategy.cloned': 'strategy.cloned',

  // ── AI / Chat (Data Architecture v0.2) ──
  'recommendation.served': 'recommendation.served',
  'tool.invoked': 'tool.invoked',
  'portfolio.snapshot.taken': 'portfolio.snapshot.taken',

  // ── Security / Anomaly Detection (T-012) ──
  'auth.login.failed': 'auth.login.failed',
  'api.rate_limited': 'api.rate_limited',
  'api.forbidden': 'api.forbidden',

  // ── Admin ──
  'admin.config.updated': 'admin.config.updated',
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];
