import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { adminRoutes } from './routes.js';
import { replayRoutes } from './replay-routes.js';
import { analyticsRoutes } from './analytics-routes.js';
import { gdprRoutes } from './gdpr-routes.js';

export const adminModule = {
  name: 'admin',
  prefix: 'admin',
  register: async (app: FastifyInstance, container: Container) => {
    await adminRoutes(app, container);
    await replayRoutes(app, container);
    await analyticsRoutes(app, container);
    await gdprRoutes(app, container);
  },
};
