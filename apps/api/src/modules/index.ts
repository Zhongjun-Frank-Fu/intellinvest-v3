import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { healthModule } from './health/index.js';
import { identityModule } from './identity/index.js';
import { strategyModule } from './strategy/index.js';
import { taskModule } from './task/index.js';
import { portfolioModule } from './portfolio/index.js';
import { chatModule } from './chat/index.js';
import { executionModule } from './execution/index.js';
import { marketModule } from './market/index.js';
import { notificationModule } from './notification/index.js';
import { reportModule } from './report/index.js';
import { connectorModule } from './connector/index.js';
import { communityModule } from './community/index.js';
import { conversationModule } from './conversation/index.js';
import { evalModule } from './eval/index.js';
import { auditModule } from './audit/index.js';
import { adminModule } from './admin/index.js';
import { aiTaskModule } from './ai-task/index.js';
import { backtestModule } from './backtest/index.js';

export interface ModuleDefinition {
  name: string;
  prefix: string;
  register: (app: FastifyInstance, container: Container) => Promise<void>;
}

const modules: ModuleDefinition[] = [
  healthModule,
  identityModule,
  strategyModule,
  taskModule,
  portfolioModule,
  chatModule,
  executionModule,
  marketModule,
  notificationModule,
  reportModule,
  connectorModule,
  communityModule,
  conversationModule,
  evalModule,
  auditModule,
  adminModule,
  aiTaskModule,
  backtestModule,
];

export async function registerModules(
  app: FastifyInstance,
  container: Container,
) {
  for (const mod of modules) {
    await app.register(
      async (scoped) => mod.register(scoped, container),
      { prefix: `/v3/${mod.prefix}` },
    );
  }
}
