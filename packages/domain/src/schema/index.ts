// @intellinvest/domain — Drizzle ORM schema barrel export

// Identity
export { users } from './users.js';

// Strategy
export { userGoals, strategies, strategyVersions } from './strategies.js';

// Tactics
export { tactics } from './tactics.js';

// Tasks
export { tasks, dailyTasks } from './tasks.js';

// Task Generation Pipeline (Contract v0.1)
export {
  taskGenerationRuns,
  candidateTasks,
  taskEvidenceRefs,
  constraintViolations,
} from './task-generation.js';

// Portfolio
export { portfolios, positions } from './portfolios.js';

// Execution
export {
  executionIntents,
  orderRequests,
  orderResults,
} from './executions.js';

// Market Intelligence
export {
  marketSnapshots,
  newsItems,
  sentimentSnapshots,
  stockQuotes,
  technicalIndicators,
  sectorPerformance,
  marketMovers,
} from './market.js';

// Reporting
export { reports } from './reports.js';

// AI
export { aiRuns } from './ai.js';
export { aiTaskRuns } from './ai-task-runs.js';

// Audit
export { auditEvents } from './audit.js';

// Settings
export { userSettings } from './settings.js';

// Notifications
export { notifications } from './notifications.js';

// User Memory
export { userMemories } from './user-memory.js';

// Community
export { publishedStrategies, strategyReviews, strategyClones } from './community.js';

// Connectors
export { connectorAccounts, connectorActions } from './connectors.js';

// Conversations
export { conversations, conversationMessages } from './conversations.js';

// Evaluation
export { evalRuns, evalResults } from './eval.js';

// Intent Misses
export { intentMisses } from './intent-misses.js';

// ── Data Architecture Upgrade v0.2 ──

// Market Intelligence — Extended (Layer A)
export { ohlcvBars } from './ohlcv.js';
export { financialStatements } from './financials.js';
export { companyProfiles } from './company-profiles.js';
export { analystRatings } from './analyst-ratings.js';
export { earningsCalendar } from './earnings-calendar.js';
export { economicIndicators } from './economic-indicators.js';

// Domain Events (Layer B — Event Log)
export { domainEvents } from './domain-events.js';

// Community events & vectors (SSOT #17-19)
export { userBehaviorEvents, strategyFeatureVectors, userPreferenceVectors } from './community-events.js';

// Derived / Materialized (Layer C)
export { portfolioSnapshots } from './portfolio-snapshots.js';
export { embeddings } from './embeddings.js';
export { userMemoryProfiles } from './memory-profiles.js';
export { semanticContextSnapshots, semanticFeedbackSignals } from './semantic-context.js';

// Operational / Config (Layer E)
export { promptVersions } from './prompt-versions.js';
export { featureFlags } from './feature-flags.js';

// Card Pipeline V2 — FEAT-15
export { formCages } from './form-cages.js';
