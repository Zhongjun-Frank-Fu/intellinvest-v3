import type { ModuleDefinition } from '../index.js';
import { marketRoutes } from './routes.js';

export const marketModule: ModuleDefinition = {
  name: 'market',
  prefix: 'market',
  register: async (app, container) => {
    await marketRoutes(app, container);
  },
};
