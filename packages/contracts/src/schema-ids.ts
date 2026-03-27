// @intellinvest/contracts — Schema ID constants
// Maps to the schema ID format used by validators (e.g., "domain.user")

export const SCHEMA_IDS = {
  // ── Domain ──────────────────────────────────────────────────────
  DOMAIN_USER: 'domain.user',
  DOMAIN_USER_GOAL: 'domain.user-goal',
  DOMAIN_STRATEGY: 'domain.strategy',
  DOMAIN_STRATEGY_VERSION: 'domain.strategy-version',
  DOMAIN_TACTIC: 'domain.tactic',
  DOMAIN_TASK: 'domain.task',
  DOMAIN_DAILY_TASK: 'domain.daily-task',
  DOMAIN_PORTFOLIO: 'domain.portfolio',
  DOMAIN_POSITION: 'domain.position',
  DOMAIN_EXECUTION_INTENT: 'domain.execution-intent',
  DOMAIN_ORDER_REQUEST: 'domain.order-request',
  DOMAIN_ORDER_RESULT: 'domain.order-result',
  DOMAIN_MARKET_SNAPSHOT: 'domain.market-snapshot',
  DOMAIN_NEWS_ITEM: 'domain.news-item',
  DOMAIN_SENTIMENT_SNAPSHOT: 'domain.sentiment-snapshot',
  DOMAIN_REPORT: 'domain.report',
  DOMAIN_AI_RUN: 'domain.ai-run',
  DOMAIN_AUDIT_EVENT: 'domain.audit-event',
  DOMAIN_CONNECTOR_ACCOUNT: 'domain.connector-account',
  DOMAIN_CONNECTOR_ACTION: 'domain.connector-action',

  // ── API ─────────────────────────────────────────────────────────
  API_ENVELOPE: 'api.envelope',
  API_ERROR: 'api.error',
  API_PAGINATION: 'api.pagination',

  // ── AI ──────────────────────────────────────────────────────────
  AI_ERROR: 'ai.ai-error',
  AI_REQUEST_ENVELOPE: 'ai.ai-request-envelope',
  AI_RESPONSE_ENVELOPE: 'ai.ai-response-envelope',
  AI_STRATEGY_GENERATE_REQUEST: 'ai.strategy-generate-request',
  AI_STRATEGY_GENERATE_RESPONSE: 'ai.strategy-generate-response',
  AI_TACTIC_GENERATE_REQUEST: 'ai.tactic-generate-request',
  AI_TACTIC_GENERATE_RESPONSE: 'ai.tactic-generate-response',
  AI_TASK_GENERATE_REQUEST: 'ai.task-generate-request',
  AI_TASK_GENERATE_RESPONSE: 'ai.task-generate-response',
  AI_REPORT_GENERATE_REQUEST: 'ai.report-generate-request',
  AI_REPORT_GENERATE_RESPONSE: 'ai.report-generate-response',
  AI_CHAT_RESPOND_REQUEST: 'ai.chat-respond-request',
  AI_CHAT_RESPOND_RESPONSE: 'ai.chat-respond-response',
  AI_MARKET_INTERPRET_REQUEST: 'ai.market-interpret-request',
  AI_MARKET_INTERPRET_RESPONSE: 'ai.market-interpret-response',

  // ── Events ──────────────────────────────────────────────────────
  EVENT_STRATEGY_CREATED: 'events.strategy-created',
  EVENT_TACTIC_GENERATED: 'events.tactic-generated',
  EVENT_TASK_GENERATED: 'events.task-generated',
  EVENT_TASK_COMPLETED: 'events.task-completed',
  EVENT_PORTFOLIO_UPDATED: 'events.portfolio-updated',
  EVENT_REPORT_GENERATED: 'events.report-generated',
  EVENT_EXECUTION_PROPOSED: 'events.execution-proposed',
  EVENT_EXECUTION_APPROVED: 'events.execution-approved',
  EVENT_EXECUTION_SUBMITTED: 'events.execution-submitted',
  EVENT_CONNECTOR_ACTION_SENT: 'events.connector-action-sent',
} as const;

export type SchemaId = (typeof SCHEMA_IDS)[keyof typeof SCHEMA_IDS];
