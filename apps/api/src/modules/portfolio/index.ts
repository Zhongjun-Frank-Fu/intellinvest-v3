import type { ModuleDefinition } from '../index.js';
import { portfolioRoutes } from './routes.js';

export const portfolioModule: ModuleDefinition = {
  name: 'portfolio',
  prefix: 'portfolios',
  register: async (app, container) => {
    await portfolioRoutes(app, container);
  },
};
