import type { ModuleDefinition } from '../index.js';
import { backtestRoutes } from './routes.js';

export const backtestModule: ModuleDefinition = {
  name: 'backtest',
  prefix: 'backtest',
  register: async (app, container) => {
    await backtestRoutes(app, container);
  },
};
