import type { ModuleDefinition } from '../index.js';
import { identityRoutes } from './routes.js';

export const identityModule: ModuleDefinition = {
  name: 'identity',
  prefix: 'identity',
  register: async (app, container) => {
    await identityRoutes(app, container);
  },
};
