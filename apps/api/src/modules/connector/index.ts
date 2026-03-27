import type { ModuleDefinition } from '../index.js';
import { connectorRoutes } from './routes.js';

export const connectorModule: ModuleDefinition = {
  name: 'connector',
  prefix: 'connectors',
  register: async (app, container) => {
    await connectorRoutes(app, container);
  },
};
