// @intellinvest/testing — Test factories, fixtures, and helpers

export {
  // New typed factory functions
  resetFactoryCounter,
  createMockUser,
  createMockGoal,
  createMockStrategy,
  createMockStrategyVersion,
  createMockTactic,
  createMockTask,
  createMockDailyTask,
  createMockPortfolio,
  createMockPosition,

  // Legacy aliases (deprecated — kept for backward compat)
  buildUser,
  buildGoal,
  buildStrategy,
  buildStrategyVersion,
  buildPortfolio,
  buildPosition,
  buildExecutionIntent,
  buildMarketSnapshot,
  buildNewsItem,
} from './factories.js';

export {
  fixtureFullUser,
  fixtureProposedTrade,
  fixtureMarketData,
} from './fixtures.js';
