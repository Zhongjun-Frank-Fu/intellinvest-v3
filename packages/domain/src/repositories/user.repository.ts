import { eq } from 'drizzle-orm';
import { users } from '../schema/users.js';
import type { DatabaseClient } from '../db.js';

export interface CreateUserDTO {
  email: string;
  passwordHash: string;
  displayName: string;
}

export interface UpdateUserDTO {
  displayName?: string;
  status?: 'active' | 'suspended' | 'deleted';
  onboardingStatus?: 'pending' | 'in_progress' | 'completed';
  passwordHash?: string;
}

export class UserRepository {
  constructor(private db: DatabaseClient) {}

  async findById(id: string) {
    const result = await this.db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  async findByEmail(email: string) {
    const result = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return result[0] ?? null;
  }

  async create(data: CreateUserDTO) {
    const [user] = await this.db
      .insert(users)
      .values(data)
      .returning();
    return user!;
  }

  async update(id: string, data: UpdateUserDTO) {
    const [user] = await this.db
      .update(users)
      .set({ ...data, updatedAt: new Date().toISOString() })
      .where(eq(users.id, id))
      .returning();
    return user!;
  }

  async delete(id: string) {
    await this.db.delete(users).where(eq(users.id, id));
  }

  async findAll() {
    return this.db.select().from(users);
  }
}
