import type { ModuleDefinition } from '../index.js';
import { chatRoutes } from './routes.js';

export const chatModule: ModuleDefinition = {
  name: 'chat',
  prefix: 'chat',
  register: chatRoutes,
};
