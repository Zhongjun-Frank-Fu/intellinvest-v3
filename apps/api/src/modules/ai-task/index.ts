import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { aiTaskRoutes } from './routes.js';

export const aiTaskModule = {
  name: 'ai-task',
  prefix: 'ai-tasks',
  register: async (app: FastifyInstance, container: Container) => {
    await aiTaskRoutes(app, container);
  },
};
