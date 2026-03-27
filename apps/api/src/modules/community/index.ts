import type { ModuleDefinition } from '../index.js';
import { communityRoutes } from './routes.js';

export const communityModule: ModuleDefinition = {
  name: 'community',
  prefix: 'community',
  register: async (app, container) => {
    await communityRoutes(app, container);
  },
};
