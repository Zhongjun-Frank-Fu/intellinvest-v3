import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { adminRoutes } from './routes.js';

export const adminModule = {
  name: 'admin',
  prefix: 'admin',
  register: async (app: FastifyInstance, container: Container) => {
    await adminRoutes(app, container);
  },
};
