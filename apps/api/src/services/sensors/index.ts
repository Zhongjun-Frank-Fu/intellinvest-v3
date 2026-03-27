// Sensing Layer — S1, S2, S3, S4, S5

export { sensePortfolioState, computeDrift, computeConcentrationFlags } from './portfolio-sensor.js';
export { senseMarketEnvironment, computeDataFreshness } from './market-sensor.js';
export { senseUserContext } from './user-context-sensor.js';
export { evaluateTrigger, resetCooldown, clearAllCooldowns } from './trigger-evaluator.js';
export type { TriggerDecision, TriggerInput } from './trigger-evaluator.js';
export { buildTaskGenerationContext } from './snapshot-manager.js';
export type { SnapshotManagerInput } from './snapshot-manager.js';
