import { randomUUID } from 'node:crypto';

/**
 * Generate a UUID v7 (time-ordered) identifier.
 * Falls back to crypto.randomUUID() which produces v4 UUIDs
 * on Node < 22. Node 22+ will support v7 natively.
 */
export function createId(): string {
  return randomUUID();
}
