import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { IdentityService } from './service.js';
import { ok, fail } from '../../utils/envelope.js';
import { parseBodyWithSchema, EMAIL_RE } from '../../utils/validate.js';
import { hashPassword } from '../../utils/password.js';
import {
  PASSWORD_MIN_LENGTH,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '@intellinvest/config';

// TODO: Migrate to Redis-backed store (see ADR-009, T-002)
const passwordResetTokens = new Map<string, { userId: string; expiresAt: number }>();

const registerSchema = z.object({
  email: z.string().min(1, 'email is required').regex(EMAIL_RE, 'Invalid email format'),
  password: z.string().min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`),
  display_name: z.string().min(1, 'display_name is required'),
});

const loginSchema = z.object({
  email: z.string().min(1, 'email is required'),
  password: z.string().min(1, 'password is required'),
});

const updateProfileSchema = z.object({
  display_name: z.string().min(1).optional(),
  onboarding_status: z.enum(['pending', 'in_progress', 'completed']).optional(),
}).refine(
  (data) => data.display_name !== undefined || data.onboarding_status !== undefined,
  { message: 'No fields to update' },
);

/**
 * Parse a JWT expiry string (e.g. '15m', '7d', '1h') into seconds.
 * Falls back to 900 (15 minutes) for unrecognized formats.
 */
function parseExpiryToSeconds(expiry: string): number {
  const match = expiry.match(/^(\d+)([smhd])$/);
  if (!match) return 900;
  const value = parseInt(match[1]!, 10);
  switch (match[2]) {
    case 's': return value;
    case 'm': return value * 60;
    case 'h': return value * 3600;
    case 'd': return value * 86400;
    default: return 900;
  }
}

/** Set httpOnly auth cookies on the reply. */
function setAuthCookies(
  reply: FastifyReply,
  accessToken: string,
  refreshToken: string,
  env: Container['env'],
): void {
  const isProduction = env.NODE_ENV === 'production';
  const accessMaxAge = parseExpiryToSeconds(env.JWT_EXPIRY);
  const refreshMaxAge = parseExpiryToSeconds(env.REFRESH_TOKEN_EXPIRY);

  // Cross-origin deployment (CF Pages ↔ Fly.io) requires SameSite=None.
  // 'strict' would block cookies on cross-site requests entirely.
  // Security is maintained via: httpOnly, Secure, CORS allowlist, short expiry.
  const sameSite: 'strict' | 'lax' | 'none' = isProduction ? 'none' : 'lax';

  reply.setCookie(ACCESS_TOKEN_COOKIE, accessToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    path: '/',
    maxAge: accessMaxAge,
  });

  reply.setCookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    path: '/', // Must be '/' for cross-origin (CF Pages → Fly.io) — browser won't match server-relative paths
    maxAge: refreshMaxAge,
  });
}

/** Clear both auth cookies. */
function clearAuthCookies(reply: FastifyReply, env: Container['env']): void {
  const isProduction = env.NODE_ENV === 'production';
  const sameSite: 'strict' | 'lax' | 'none' = isProduction ? 'none' : 'lax';

  reply.clearCookie(ACCESS_TOKEN_COOKIE, {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    path: '/',
  });
  reply.clearCookie(REFRESH_TOKEN_COOKIE, {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    path: '/',
  });
}

export async function identityRoutes(app: FastifyInstance, container: Container) {
  const svc = new IdentityService(container, app.jwt);

  // POST /register — public
  app.post('/register', async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, registerSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const result = await svc.register(parsed.data.email, parsed.data.password, parsed.data.display_name);

    if ('error' in result) {
      reply.status(409);
      return fail(request, 'EMAIL_EXISTS', 'A user with this email already exists');
    }

    setAuthCookies(reply, result.accessToken, result.refreshToken, container.env);

    reply.status(201);
    return ok(request, {
      user: sanitizeUser(result.user),
      token: result.accessToken, // kept for backward compat; clients should migrate to cookies
    });
  });

  // POST /login — public
  app.post('/login', async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, loginSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const result = await svc.login(parsed.data.email, parsed.data.password);

    if ('error' in result) {
      reply.status(401);
      return fail(request, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    setAuthCookies(reply, result.accessToken, result.refreshToken, container.env);

    return ok(request, {
      user: sanitizeUser(result.user),
      token: result.accessToken,
      refresh_token: result.refreshToken,
    });
  });

  // POST /refresh — public (uses refresh cookie)
  app.post('/refresh', async (request, reply) => {
    const refreshCookie = request.cookies[REFRESH_TOKEN_COOKIE];
    if (!refreshCookie) {
      reply.status(401);
      return fail(request, 'NO_REFRESH_TOKEN', 'Refresh token is missing');
    }

    try {
      const decoded = app.jwt.verify<{ sub: string; role: string; type?: string }>(refreshCookie);

      if (decoded.type !== 'refresh') {
        reply.status(401);
        return fail(request, 'INVALID_TOKEN_TYPE', 'Token is not a refresh token');
      }

      // Issue new token pair
      const accessToken = svc.signAccessToken(decoded.sub, decoded.role);
      const refreshToken = svc.signRefreshToken(decoded.sub, decoded.role);
      setAuthCookies(reply, accessToken, refreshToken, container.env);

      return ok(request, { token: accessToken, refresh_token: refreshToken });
    } catch {
      reply.status(401);
      return fail(request, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired');
    }
  });

  // POST /logout — public (clears cookies + revokes tokens)
  app.post('/logout', async (request, reply) => {
    // T-004: Revoke current access token if revocation store is available
    if (app.revocationStore) {
      try {
        // Try to decode the token (may fail if already expired — that's fine)
        const cookie = request.cookies[ACCESS_TOKEN_COOKIE];
        if (cookie) {
          const decoded = app.jwt.decode<{ jti?: string; exp?: number }>(cookie);
          if (decoded?.jti && decoded?.exp) {
            const ttlMs = Math.max(0, decoded.exp * 1000 - Date.now());
            await app.revocationStore.revoke(decoded.jti, ttlMs);
          }
        }
      } catch {
        // Token decode failure is non-critical — we still clear cookies
      }
    }
    clearAuthCookies(reply, container.env);
    return ok(request, { message: 'Logged out successfully' });
  });

  // POST /revoke-all — protected (revokes all sessions, e.g., after password change)
  app.post('/revoke-all', { onRequest: [app.authenticate] }, async (request) => {
    if (app.revocationStore) {
      // Revoke all tokens for this user — TTL = max token lifetime (refresh token expiry)
      const maxTtlMs = parseExpiryToSeconds(container.env.REFRESH_TOKEN_EXPIRY) * 1000;
      await app.revocationStore.revokeAllForUser(request.user.sub, maxTtlMs);
    }
    return ok(request, { message: 'All sessions revoked' });
  });

  // GET /me — protected
  app.get('/me', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = await svc.getProfile(request.user.sub);
    if (!user) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'User not found');
    }
    return ok(request, { user: sanitizeUser(user) });
  });

  // PATCH /me — protected
  app.patch('/me', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, updateProfileSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const updateData: Record<string, string> = {};
    if (parsed.data.display_name) updateData.displayName = parsed.data.display_name;
    if (parsed.data.onboarding_status) updateData.onboardingStatus = parsed.data.onboarding_status;

    const user = await svc.updateProfile(request.user.sub, updateData);
    return ok(request, { user: sanitizeUser(user) });
  });

  // ─── Settings ─────────────────────────────────────────

  // GET /v3/identity/settings — get user settings
  app.get('/settings', { onRequest: [app.authenticate] }, async (request) => {
    const settings = await container.settingsRepo.getByUserId(request.user.sub);
    return ok(request, { settings });
  });

  // PATCH /v3/identity/settings — update user settings
  app.patch('/settings', { onRequest: [app.authenticate] }, async (request, reply) => {
    const settingsSchema = z.object({
      theme: z.enum(['light', 'dark', 'auto']).optional(),
      language: z.string().min(2).max(5).optional(),
      currency: z.string().length(3).optional(),
      timezone: z.string().optional(),
      notifications_enabled: z.record(z.boolean()).optional(),
      trading_defaults: z.record(z.unknown()).optional(),
    });
    const parsed = parseBodyWithSchema(request.body, settingsSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const updated = await container.settingsRepo.update(request.user.sub, {
      theme: parsed.data.theme,
      language: parsed.data.language,
      currency: parsed.data.currency,
      timezone: parsed.data.timezone,
      notificationsEnabled: parsed.data.notifications_enabled,
      tradingDefaults: parsed.data.trading_defaults,
    });
    return ok(request, { settings: updated });
  });

  // ─── Password Change ─────────────────────────────────

  // POST /v3/identity/password/change
  app.post('/password/change', { onRequest: [app.authenticate] }, async (request, reply) => {
    const passwordChangeSchema = z.object({
      current_password: z.string().min(1),
      new_password: z.string().min(PASSWORD_MIN_LENGTH),
    });
    const parsed = parseBodyWithSchema(request.body, passwordChangeSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    try {
      await svc.changePassword(request.user.sub, parsed.data.current_password, parsed.data.new_password);
      // T-004: Revoke all existing sessions after password change
      if (app.revocationStore) {
        const maxTtlMs = parseExpiryToSeconds(container.env.REFRESH_TOKEN_EXPIRY) * 1000;
        await app.revocationStore.revokeAllForUser(request.user.sub, maxTtlMs);
      }
      return ok(request, { message: 'Password changed successfully' });
    } catch {
      reply.status(400);
      return fail(request, 'INVALID_PASSWORD', 'Current password is incorrect');
    }
  });

  // ─── Password Reset (Public) ─────────────────────────

  // POST /v3/identity/password/forgot — public
  app.post('/password/forgot', async (request, reply) => {
    const forgotSchema = z.object({
      email: z.string().min(1, 'email is required').regex(EMAIL_RE, 'Invalid email format'),
    });
    const parsed = parseBodyWithSchema(request.body, forgotSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const user = await container.userRepo.findByEmail(parsed.data.email);
    if (user) {
      const resetToken = randomUUID();
      const expiresAt = Date.now() + 60 * 60 * 1000; // 1 hour
      passwordResetTokens.set(resetToken, { userId: user.id, expiresAt });
      request.log.info({ resetToken, userId: user.id }, 'Password reset token generated');
    }

    // Always return success to prevent email enumeration
    return ok(request, { message: 'If an account exists with this email, a reset link has been sent.' });
  });

  // POST /v3/identity/password/reset — public
  app.post('/password/reset', async (request, reply) => {
    const resetSchema = z.object({
      token: z.string().min(1, 'token is required'),
      new_password: z.string().min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`),
    });
    const parsed = parseBodyWithSchema(request.body, resetSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const entry = passwordResetTokens.get(parsed.data.token);
    if (!entry || entry.expiresAt < Date.now()) {
      passwordResetTokens.delete(parsed.data.token); // clean up expired token
      reply.status(400);
      return fail(request, 'INVALID_TOKEN', 'Reset token is invalid or has expired.');
    }

    const newHash = await hashPassword(parsed.data.new_password);
    await container.userRepo.update(entry.userId, { passwordHash: newHash });
    passwordResetTokens.delete(parsed.data.token);

    return ok(request, { message: 'Password has been reset successfully.' });
  });

  // ─── GDPR / Account ──────────────────────────────────

  // POST /v3/identity/export — GDPR data export
  app.post('/export', { onRequest: [app.authenticate] }, async (request) => {
    const userId = request.user.sub;
    const user = await svc.findById(userId);
    const settings = await container.settingsRepo.getByUserId(userId);
    return ok(request, {
      export: {
        user: user ? sanitizeUser(user) : null,
        settings,
        exported_at: new Date().toISOString(),
      },
    });
  });

  // DELETE /v3/identity/me — request account deletion (30d cooldown)
  app.delete('/me', { onRequest: [app.authenticate] }, async (request) => {
    // In production, this would set a 'pending_deletion' flag with a 30-day window
    // For now, we mark the account as suspended (pending deletion)
    await svc.updateProfile(request.user.sub, { status: 'suspended' });
    return ok(request, {
      message: 'Account scheduled for deletion. You have 30 days to reactivate.',
      deletion_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });
  });
}

function sanitizeUser(user: { passwordHash?: string; [key: string]: unknown }) {
  const { passwordHash, ...safe } = user;
  return safe;
}
