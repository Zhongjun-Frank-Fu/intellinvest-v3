import type { User } from '@intellinvest/contracts';
import type { users } from '../schema/users.js';
import type { InferSelectModel } from 'drizzle-orm';

/** Drizzle row type (camelCase) */
export type UserRow = InferSelectModel<typeof users>;

/**
 * Convert a Drizzle row to the contracts User type (snake_case).
 * This function serves as a compile-time binding between the DB schema
 * and the JSON Schema contract — any field mismatch causes a type error.
 */
export function toContractUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    password_hash: row.passwordHash,
    display_name: row.displayName,
    status: row.status,
    onboarding_status: row.onboardingStatus,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}
