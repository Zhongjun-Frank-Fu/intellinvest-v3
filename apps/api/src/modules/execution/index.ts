import type { ModuleDefinition } from '../index.js';
import { executionRoutes } from './routes.js';

export const executionModule: ModuleDefinition = {
  name: 'execution',
  prefix: 'execution',
  register: async (app, container) => {
    await executionRoutes(app, container);
  },
};
