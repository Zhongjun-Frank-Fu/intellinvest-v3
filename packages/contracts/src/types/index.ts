// @intellinvest/contracts — Type re-exports
// Auto-generated types from JSON Schema, grouped by domain

// ── Domain Types ────────────────────────────────────────────────────
export type { User } from './generated/domain/user.js';
export type { UserGoal } from './generated/domain/user-goal.js';
export type { Strategy } from './generated/domain/strategy.js';
export type { StrategyVersion } from './generated/domain/strategy-version.js';
export type { Tactic } from './generated/domain/tactic.js';
export type { Task } from './generated/domain/task.js';
export type { DailyTask } from './generated/domain/daily-task.js';
export type { Portfolio } from './generated/domain/portfolio.js';
export type { Position } from './generated/domain/position.js';
export type { ExecutionIntent } from './generated/domain/execution-intent.js';
export type { OrderRequest } from './generated/domain/order-request.js';
export type { OrderResult } from './generated/domain/order-result.js';
export type { MarketSnapshot } from './generated/domain/market-snapshot.js';
export type { NewsItem } from './generated/domain/news-item.js';
export type { SentimentSnapshot } from './generated/domain/sentiment-snapshot.js';
export type { Report } from './generated/domain/report.js';
export type { AIRun } from './generated/domain/ai-run.js';
export type { AuditEvent } from './generated/domain/audit-event.js';
export type { ConnectorAccount } from './generated/domain/connector-account.js';
export type { ConnectorAction } from './generated/domain/connector-action.js';

// ── API Types ───────────────────────────────────────────────────────
export type {
  APIResponseEnvelope,
  APISuccessResponse,
  APIErrorResponse,
  APIError,
  ResponseMeta,
  ResponseMetaBase,
  PaginationResponseMetadata,
} from './generated/api/envelope.js';
export type { PaginationRequestParameters } from './generated/api/pagination.js';

// ── AI Types ────────────────────────────────────────────────────────
export type { AIError } from './generated/ai/ai-error.js';
export type { AIRequestEnvelope } from './generated/ai/ai-request-envelope.js';
export type { AIResponseEnvelope } from './generated/ai/ai-response-envelope.js';
export type { StrategyGenerateRequest } from './generated/ai/strategy-generate-request.js';
export type { StrategyGenerateResponse } from './generated/ai/strategy-generate-response.js';
export type { TacticGenerateRequest } from './generated/ai/tactic-generate-request.js';
export type { TacticGenerateResponse } from './generated/ai/tactic-generate-response.js';
export type { TaskGenerateRequest } from './generated/ai/task-generate-request.js';
export type { TaskGenerateResponse } from './generated/ai/task-generate-response.js';
export type { ReportGenerateRequest } from './generated/ai/report-generate-request.js';
export type { ReportGenerateResponse } from './generated/ai/report-generate-response.js';
export type { ChatRespondRequest } from './generated/ai/chat-respond-request.js';
export type { ChatRespondResponse } from './generated/ai/chat-respond-response.js';
export type { MarketInterpretRequest } from './generated/ai/market-interpret-request.js';
export type { MarketInterpretResponse } from './generated/ai/market-interpret-response.js';
export type {
  CardData,
  HoldingRow,
  AllocationItem,
  SectorItem,
  EarningsEvent,
  StressScenario,
  MomentumSignal,
  TaskItem as CardTaskItem,
  AttributionItem,
  NewsItem as CardNewsItem,
  TechnicalIndicator,
  Candle,
  RenkoBrick,
  FootprintLevel,
  KagiLine,
  ComplianceItem,
} from './generated/ai/card-data.js';

// ── Event Payload Types ─────────────────────────────────────────────
export type { StrategyVersionCreatedEventPayload } from './generated/events/strategy-created.js';
export type { TacticBatchGeneratedEventPayload } from './generated/events/tactic-generated.js';
export type { TaskBatchGeneratedEventPayload } from './generated/events/task-generated.js';
export type { DailyTaskStatusChangedEventPayload } from './generated/events/task-completed.js';
export type { PortfolioPositionUpdatedEventPayload } from './generated/events/portfolio-updated.js';
export type { ReportVersionGeneratedEventPayload } from './generated/events/report-generated.js';
export type { ExecutionIntentProposedEventPayload } from './generated/events/execution-proposed.js';
export type { ExecutionOrderApprovedEventPayload } from './generated/events/execution-approved.js';
export type { ExecutionOrderSubmittedEventPayload } from './generated/events/execution-submitted.js';
export type { ConnectorActionSentEventPayload } from './generated/events/connector-action-sent.js';
