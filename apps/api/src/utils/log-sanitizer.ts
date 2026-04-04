/**
 * Log Sanitizer — Redacts sensitive fields before logging.
 *
 * Usage:
 *   request.log.info(sanitize({ email, password, token }), 'user login');
 */

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'token',
  'access_token',
  'refresh_token',
  'api_key',
  'secret',
  'authorization',
  'cookie',
  'credentials_ref',
  'jwt_secret',
  'database_url',
]);

const REDACTED = '[REDACTED]';

/**
 * Deep-clone an object and redact any keys that match SENSITIVE_KEYS.
 * Safe for Pino structured logging.
 */
export function sanitize<T extends Record<string, unknown>>(obj: T): T {
  if (!obj || typeof obj !== 'object') return obj;

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.has(lowerKey) || lowerKey.endsWith('_key') || lowerKey.endsWith('_secret')) {
      result[key] = REDACTED;
    } else if (typeof value === 'string' && lowerKey === 'email') {
      // Mask email: show first 2 chars + domain
      const atIdx = value.indexOf('@');
      result[key] = atIdx > 2 ? value.slice(0, 2) + '***' + value.slice(atIdx) : REDACTED;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = sanitize(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result as T;
}

/**
 * Redact a single string value if it looks like a secret (API key, JWT, etc.).
 */
export function redactIfSecret(value: string): string {
  if (value.startsWith('sk-') || value.startsWith('sk_')) return REDACTED;
  if (value.startsWith('eyJ')) return REDACTED; // JWT
  if (value.length > 40 && /^[A-Za-z0-9_-]+$/.test(value)) return REDACTED;
  return value;
}
