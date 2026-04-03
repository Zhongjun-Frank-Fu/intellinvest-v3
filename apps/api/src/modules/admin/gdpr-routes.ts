/**
 * GDPR Data Cleanup Routes — P04-S16-T02
 *
 * Provides admin endpoint for GDPR-compliant user data deletion:
 *   DELETE /users/:userId/data — multi-layer data cleanup
 *
 * Requires admin role. Executes cleanup across Redis, OLAP, and App DB.
 */
import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { requireRole } from '../../utils/permissions.js';
import { DataCleanupService } from '../../services/data-cleanup.js';

/** Raw SQL executor for OLAP + app DB queries (production only) */
interface DbExecutor {
  execute(query: string, params?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number }>;
}

export async function gdprRoutes(app: FastifyInstance, container: Container) {
  const adminHooks = {
    onRequest: [app.authenticate],
    preHandler: [requireRole('admin')],
  };

  // DELETE /v3/admin/users/:userId/data — full GDPR data deletion
  app.delete<{ Params: { userId: string } }>(
    '/users/:userId/data',
    adminHooks,
    async (request, reply) => {
      const { userId } = request.params;
      const adminUserId = (request as any).userId as string;

      // Prevent self-deletion
      if (userId === adminUserId) {
        return fail(request, 'SELF_DELETE_FORBIDDEN', 'Cannot delete your own data via admin API');
      }

      // Verify user exists before cleanup
      try {
        const userResult = await (container.db as unknown as DbExecutor).execute(
          'SELECT id FROM users WHERE id = $1',
          [userId],
        );
        if (userResult.rows.length === 0) {
          return fail(request, 'NOT_FOUND', 'User not found');
        }
      } catch (err) {
        request.log.error({ err, userId }, 'User lookup failed');
        return fail(request, 'QUERY_ERROR', 'Failed to verify user existence');
      }

      const cleanup = new DataCleanupService(
        container.db as any,
        (container as any).redis ?? null,
        request.log as any,
      );

      try {
        const result = await cleanup.deleteUserData(userId);

        if (!result.fully_successful) {
          reply.status(207); // Multi-Status — partial success
          return ok(request, {
            message: 'User data cleanup partially completed',
            result,
          });
        }

        return ok(request, {
          message: 'User data fully deleted',
          result,
        });
      } catch (err) {
        request.log.error({ err, userId }, 'GDPR cleanup failed');
        return fail(request, 'CLEANUP_ERROR', 'User data cleanup failed');
      }
    },
  );
}
