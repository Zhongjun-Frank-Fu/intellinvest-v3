import type { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';

export async function swaggerPlugin(app: FastifyInstance) {
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'IntelliInvestment API',
        description: 'AI-driven investment management platform API',
        version: '3.0.0',
      },
      servers: [
        { url: 'http://localhost:3001', description: 'Development' },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
      tags: [
        { name: 'health', description: 'Health checks' },
        { name: 'identity', description: 'Authentication & user management' },
        { name: 'strategies', description: 'Strategy & goal management' },
        { name: 'tasks', description: 'Daily task management' },
        { name: 'portfolios', description: 'Portfolio & position management' },
        { name: 'chat', description: 'AI chat & streaming' },
        { name: 'execution', description: 'Trade execution flow' },
        { name: 'market', description: 'Market data & indicators' },
        { name: 'notifications', description: 'Notification management' },
        { name: 'reports', description: 'Report generation' },
        { name: 'connectors', description: 'External service connectors' },
        { name: 'community', description: 'Strategy community' },
        { name: 'conversations', description: 'Chat conversation management' },
        { name: 'eval', description: 'AI evaluation dashboard' },
        { name: 'audit', description: 'Audit log' },
        { name: 'admin', description: 'Admin operations' },
        { name: 'ai-tasks', description: 'Async AI task polling' },
      ],
    },
  });
}
