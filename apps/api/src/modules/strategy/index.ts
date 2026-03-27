import type { ModuleDefinition } from '../index.js';
import { strategyRoutes } from './routes.js';

export const strategyModule: ModuleDefinition = {
  name: 'strategy',
  prefix: 'strategies',
  register: async (app, container) => {
    await strategyRoutes(app, container);
  },
};
