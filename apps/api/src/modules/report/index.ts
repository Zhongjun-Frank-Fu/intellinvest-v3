import type { ModuleDefinition } from '../index.js';
import { reportRoutes } from './routes.js';

export const reportModule: ModuleDefinition = {
  name: 'report',
  prefix: 'reports',
  register: async (app, container) => {
    await reportRoutes(app, container);
  },
};
