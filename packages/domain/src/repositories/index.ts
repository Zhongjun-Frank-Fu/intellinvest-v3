export { UserRepository } from './user.repository.js';
export type { CreateUserDTO, UpdateUserDTO } from './user.repository.js';
export { GoalRepository } from './goal.repository.js';
export type { CreateGoalDTO, UpdateGoalDTO } from './goal.repository.js';
export { StrategyRepository } from './strategy.repository.js';
export type {
  CreateStrategyDTO,
  CreateStrategyVersionDTO,
} from './strategy.repository.js';
export { DailyTaskRepository } from './daily-task.repository.js';
export { PortfolioRepository } from './portfolio.repository.js';
export { TacticRepository } from './tactic.repository.js';
export { ExecutionRepository } from './execution.repository.js';
export type {
  CreateExecutionIntentDTO,
  CreateOrderRequestDTO,
} from './execution.repository.js';
export { MarketRepository } from './market.repository.js';
export { NotificationRepository } from './notification.repository.js';
export type { CreateNotificationDTO } from './notification.repository.js';
export { ReportRepository } from './report.repository.js';
export type { CreateReportDTO } from './report.repository.js';
export { ConnectorRepository } from './connector.repository.js';
export type { CreateConnectorDTO } from './connector.repository.js';
export { SettingsRepository } from './settings.repository.js';
export { CommunityRepository } from './community.repository.js';
export { MemoryRepository } from './memory.repository.js';
export type { PublishStrategyDTO } from './community.repository.js';
export { ConversationRepository } from './conversation.repository.js';
export type { CreateConversationDTO, AddMessageDTO } from './conversation.repository.js';
export type { Repository } from './base.js';

// ── Data Architecture Upgrade v0.2 ──
export { OhlcvRepository } from './ohlcv.repository.js';
export { FinancialsRepository } from './financials.repository.js';
export { CompanyProfileRepository } from './company-profile.repository.js';
export { AnalystRatingRepository } from './analyst-rating.repository.js';
export { EarningsCalendarRepository } from './earnings-calendar.repository.js';
export { EconomicIndicatorRepository } from './economic-indicator.repository.js';
export { EventRepository } from './event.repository.js';
export { PortfolioSnapshotRepository } from './portfolio-snapshot.repository.js';
export { PromptRepository } from './prompt.repository.js';
export { FeatureFlagRepository } from './feature-flag.repository.js';
export { AuditRepository } from './audit.repository.js';

// ── Sprint 1: AI Async Task Queue (T-005) ──
export { AiTaskRunRepository } from './ai-task-run.repository.js';
export type { CreateAiTaskRunDTO } from './ai-task-run.repository.js';

// ── Eval ──
export { EvalRepository } from './eval.repository.js';

// ── Semantic Context (Phase 4+5 — EC Snapshot Persistence + Feedback Loop) ──
export { SemanticContextRepository } from './semantic-context.repository.js';
export type { CreateSemanticContextDTO, AggregatedPreferences, CreateFeedbackSignalDTO, FeedbackScores } from './semantic-context.repository.js';
