import { describe, it, expect, beforeEach } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import * as schema from '../schema/index.js';
import { UserRepository } from '../repositories/user.repository.js';
import type { DatabaseClient } from '../db.js';

function createMemoryDb() {
  const client = createClient({ url: ':memory:' });
  return drizzle(client, { schema });
}

// Create all tables via raw SQL (mimics drizzle-kit push)
async function migrate(db: DatabaseClient) {
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      onboarding_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
}

describe('UserRepository', () => {
  let db: DatabaseClient;
  let repo: UserRepository;

  beforeEach(async () => {
    db = createMemoryDb();
    await migrate(db);
    repo = new UserRepository(db);
  });

  it('should create a user and find by id', async () => {
    const user = await repo.create({
      email: 'test@example.com',
      passwordHash: '$argon2id$hash',
      displayName: 'Test User',
    });

    expect(user.email).toBe('test@example.com');
    expect(user.displayName).toBe('Test User');
    expect(user.status).toBe('active');
    expect(user.id).toBeDefined();

    const found = await repo.findById(user.id);
    expect(found).not.toBeNull();
    expect(found!.email).toBe('test@example.com');
  });

  it('should find by email', async () => {
    await repo.create({
      email: 'lookup@example.com',
      passwordHash: '$argon2id$hash',
      displayName: 'Lookup User',
    });

    const found = await repo.findByEmail('lookup@example.com');
    expect(found).not.toBeNull();
    expect(found!.displayName).toBe('Lookup User');
  });

  it('should return null for non-existent user', async () => {
    const found = await repo.findById('non-existent-id');
    expect(found).toBeNull();
  });

  it('should update a user', async () => {
    const user = await repo.create({
      email: 'update@example.com',
      passwordHash: '$argon2id$hash',
      displayName: 'Before Update',
    });

    const updated = await repo.update(user.id, {
      displayName: 'After Update',
      onboardingStatus: 'completed',
    });

    expect(updated.displayName).toBe('After Update');
    expect(updated.onboardingStatus).toBe('completed');
  });

  it('should delete a user', async () => {
    const user = await repo.create({
      email: 'delete@example.com',
      passwordHash: '$argon2id$hash',
      displayName: 'To Delete',
    });

    await repo.delete(user.id);
    const found = await repo.findById(user.id);
    expect(found).toBeNull();
  });

  it('should enforce unique email constraint', async () => {
    await repo.create({
      email: 'unique@example.com',
      passwordHash: '$argon2id$hash',
      displayName: 'First',
    });

    await expect(
      repo.create({
        email: 'unique@example.com',
        passwordHash: '$argon2id$hash',
        displayName: 'Second',
      }),
    ).rejects.toThrow();
  });

  it('should list all users', async () => {
    await repo.create({
      email: 'a@example.com',
      passwordHash: '$argon2id$hash',
      displayName: 'A',
    });
    await repo.create({
      email: 'b@example.com',
      passwordHash: '$argon2id$hash',
      displayName: 'B',
    });

    const all = await repo.findAll();
    expect(all.length).toBe(2);
  });
});
