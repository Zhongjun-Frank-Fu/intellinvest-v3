import type { ModuleDefinition } from '../index.js';
import { conversationRoutes } from './routes.js';

export const conversationModule: ModuleDefinition = {
  name: 'conversation',
  prefix: 'conversations',
  register: conversationRoutes,
};
