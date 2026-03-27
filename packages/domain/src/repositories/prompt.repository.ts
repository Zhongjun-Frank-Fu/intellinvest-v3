import { eq, and, desc } from 'drizzle-orm';
import { promptVersions } from '../schema/prompt-versions.js';
import type { DatabaseClient } from '../db.js';

export class PromptRepository {
  constructor(private db: DatabaseClient) {}

  /** Get the active prompt for a given use_case. */
  async getActivePrompt(useCase: string) {
    const result = await this.db
      .select()
      .from(promptVersions)
      .where(
        and(
          eq(promptVersions.useCase, useCase),
          eq(promptVersions.isActive, true),
        ),
      )
      .orderBy(desc(promptVersions.createdAt))
      .limit(1);
    return result[0] ?? null;
  }

  /** Get a specific prompt version. */
  async getPromptVersion(promptId: string, version: string) {
    const result = await this.db
      .select()
      .from(promptVersions)
      .where(
        and(
          eq(promptVersions.promptId, promptId),
          eq(promptVersions.version, version),
        ),
      )
      .limit(1);
    return result[0] ?? null;
  }

  /** List all versions for a prompt. */
  async listVersions(promptId: string) {
    return this.db
      .select()
      .from(promptVersions)
      .where(eq(promptVersions.promptId, promptId))
      .orderBy(desc(promptVersions.createdAt));
  }

  /** Create a new prompt version. */
  async createVersion(data: {
    promptId: string;
    version: string;
    useCase: string;
    systemPrompt: string;
    userTemplate: string;
    model: string;
    maxTokens: number;
    temperature: string;
    outputSchemaRef?: string;
    createdBy?: string;
  }) {
    const [row] = await this.db
      .insert(promptVersions)
      .values(data)
      .returning();
    return row!;
  }

  /** Activate a specific version (deactivates others for same prompt). */
  async activateVersion(promptId: string, version: string) {
    // Deactivate all versions of this prompt
    await this.db
      .update(promptVersions)
      .set({ isActive: false })
      .where(eq(promptVersions.promptId, promptId));
    // Activate the target version
    await this.db
      .update(promptVersions)
      .set({ isActive: true })
      .where(
        and(
          eq(promptVersions.promptId, promptId),
          eq(promptVersions.version, version),
        ),
      );
  }
}
