/**
 * Seed prompts into database — Phase 4.1 (Data Architecture v0.2)
 *
 * Reads all 21 hardcoded PromptSpec objects from packages/ai/src/prompts/
 * and inserts them as version records in the prompt_versions table.
 *
 * Usage: pnpm seed:prompts
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from '../packages/domain/src/schema/index.js';
import { promptVersions } from '../packages/domain/src/schema/prompt-versions.js';
import { createDefaultPromptRegistry } from '../packages/ai/src/prompts/defaults.js';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

async function seedPrompts() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });

  console.log('=== Prompt Version Seed ===\n');

  const registry = createDefaultPromptRegistry();
  const specs = registry.list();

  console.log(`  Found ${specs.length} prompt spec(s) to seed\n`);

  let inserted = 0;
  let skipped = 0;

  for (const spec of specs) {
    try {
      await db.insert(promptVersions).values({
        promptId: spec.id,
        version: spec.version,
        useCase: spec.use_case,
        systemPrompt: spec.system_prompt,
        userTemplate: spec.user_template,
        model: spec.model,
        maxTokens: spec.max_tokens,
        temperature: String(spec.temperature),
        outputSchemaRef: spec.output_schema_ref ?? null,
        isActive: true,
        createdBy: 'system',
      });
      inserted++;
      console.log(`  [+] ${spec.id} v${spec.version} (${spec.use_case})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE') || msg.includes('unique')) {
        skipped++;
        console.log(`  [=] ${spec.id} v${spec.version} — already exists, skipped`);
      } else {
        console.error(`  [!] ${spec.id} v${spec.version} — error: ${msg}`);
      }
    }
  }

  console.log(`\n=== Seed complete: ${inserted} inserted, ${skipped} skipped ===`);
  client.close();
}

seedPrompts().catch((err) => {
  console.error('Prompt seed failed:', err);
  process.exit(1);
});
