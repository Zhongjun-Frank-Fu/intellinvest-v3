/**
 * Flow Registration — Registers all flows at module startup.
 *
 * P02-S5-T03: Accepts optional FlowRegistry for DI.
 * Falls back to defaultFlowRegistry for backward compatibility.
 */

import { type FlowRegistry, registerFlow, defaultFlowRegistry } from '../flow-registry.js';
import { greetingFlow } from './greeting.flow.js';
import { strategyGenerationFlow } from './strategy-generation.flow.js';
import {
  stockAnalysisFlow,
  marketAnalysisFlow,
  riskAnalysisFlow,
  educationFlow,
  chartFlow,
} from './direct-execution.flow.js';
import { goalManagementFlow } from './goal-management.flow.js';
import { taskManagementFlow } from './task-management.flow.js';
import { reportGenerationFlow } from './report-generation.flow.js';
import { portfolioOperationFlow } from './portfolio-operation.flow.js';

/**
 * Register all HSM flows.
 * @param registry - Optional FlowRegistry instance (defaults to module-level singleton).
 */
export function registerAllFlows(registry?: FlowRegistry): void {
  const r = registry ?? defaultFlowRegistry;
  r.register(greetingFlow);
  r.register(strategyGenerationFlow);
  r.register(stockAnalysisFlow);
  r.register(marketAnalysisFlow);
  r.register(riskAnalysisFlow);
  r.register(educationFlow);
  r.register(chartFlow);

  r.register(goalManagementFlow);
  r.register(taskManagementFlow);
  r.register(reportGenerationFlow);
  r.register(portfolioOperationFlow);
}
