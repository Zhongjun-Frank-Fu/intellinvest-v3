/**
 * Flow Registration — Registers all flows at module startup.
 */

import { registerFlow } from '../flow-registry.js';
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
 * Must be called once at module startup (e.g., in chatRoutes initialization).
 */
export function registerAllFlows(): void {
  registerFlow(greetingFlow);
  registerFlow(strategyGenerationFlow);
  registerFlow(stockAnalysisFlow);
  registerFlow(marketAnalysisFlow);
  registerFlow(riskAnalysisFlow);
  registerFlow(educationFlow);
  registerFlow(chartFlow);

  registerFlow(goalManagementFlow);
  registerFlow(taskManagementFlow);
  registerFlow(reportGenerationFlow);
  registerFlow(portfolioOperationFlow);
}
