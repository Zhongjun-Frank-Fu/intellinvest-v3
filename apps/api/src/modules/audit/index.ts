import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { auditRoutes } from './routes.js';

export const auditModule = {
  name: 'audit',
  prefix: 'audit',
  register: async (app: FastifyInstance, container: Container) => {
    await auditRoutes(app, container);
  },
};
