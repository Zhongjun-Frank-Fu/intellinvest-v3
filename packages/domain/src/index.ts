// @intellinvest/domain — Domain entities, Drizzle schema, repositories, events

// Database
export { createDb, createTestDb, dbReady, waitForDb } from './db.js';
export type { DatabaseClient, DbConfig } from './db.js';

// Migrations
export { runMigrations } from './migrate.js';
export type { MigrationConfig } from './migrate.js';

// Schema (all tables)
export * from './schema/index.js';

// Repositories
export {
  UserRepository,
  type CreateUserDTO,
  type UpdateUserDTO,
  GoalRepository,
  type CreateGoalDTO,
  type UpdateGoalDTO,
  StrategyRepository,
  type CreateStrategyDTO,
  type CreateStrategyVersionDTO,
  DailyTaskRepository,
  PortfolioRepository,
  type Repository,
} from './repositories/index.js';

// Events
export {
  InProcessEventBus,
  createDomainEvent,
  type DomainEvent,
  type IEventBus,
} from './events/index.js';

// Mappers (DB row → contract type)
export { toContractUser, type UserRow } from './mappers/index.js';
export { camelToSnake, snakeToCamel, toSnake, toCamel, toSnakeArray } from './mappers/index.js';

// Task Generation Pipeline Types (Contract v0.1)
export type {
  TaskDecompositionInput,
  TaskDecompositionOutput,
  CandidateTask,
  EvidenceRef,
  DecompositionMeta,
  ValidationResult,
  ScoredCandidate,
  RouteDecision,
  TaskGenerationRunResult,
  TaskGenerationResult,
  TacticDiff,
  TaskRefreshPlan,
  TacticSummary,
  PortfolioSummary,
  MarketSummary,
  ConstraintSummary,
  OpenTaskSummary,
  DecompositionContext,
  PositionSummary,
  ExecutionIntentSummary,
  SignalSummary,
  NewsSummary,
  CandidateTaskType,
  PriorityHint,
  EvidenceRefType,
  VolatilityRegime,
  GenerationTrigger,
} from './types/task-generation.js';

// Task Generation Context Types (Round 2 — Sensing Architecture)
export type {
  TaskGenerationContext,
  PortfolioStateSnapshot,
  PositionDetail,
  PnlSummary,
  PositionChanges,
  MarketEnvironmentSnapshot,
  DataFreshness,
  SectorHeat,
  SentimentSnapshot,
  IndexData,
  UserContextSnapshot,
  UserPreferences,
  ConstraintEvaluation,
  ConstraintViolationItem,
  DriftReport,
  DriftItem,
  SensorDegradationMeta,
} from './types/task-generation-context.js';

// Utilities
export { createId } from './utils/id.js';

// Seed / Demo Data
export { DEMO_MARKET_DATA, type MarketDataPoint } from './seed/demo-market-data.js';
