import type { ModuleDefinition } from '../index.js';
import { taskRoutes } from './routes.js';

export const taskModule: ModuleDefinition = {
  name: 'task',
  prefix: 'tasks',
  register: async (app, container) => {
    await taskRoutes(app, container);
  },
};
