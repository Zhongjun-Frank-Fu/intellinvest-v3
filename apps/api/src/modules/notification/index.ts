import type { ModuleDefinition } from '../index.js';
import { notificationRoutes } from './routes.js';

export const notificationModule: ModuleDefinition = {
  name: 'notification',
  prefix: 'notifications',
  register: async (app, container) => {
    await notificationRoutes(app, container);
  },
};
