#!/usr/bin/env node
/**
 * Generate TypeScript types from JSON Schema files.
 * Uses json-schema-to-typescript programmatic API for correct $ref resolution.
 */
import { compile } from 'json-schema-to-typescript';
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, relative, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const SCHEMAS_DIR = join(ROOT, 'schemas');
const OUTPUT_DIR = join(ROOT, 'src', 'types', 'generated');

const BANNER = '/* Auto-generated from JSON Schema — DO NOT EDIT */';

// ── Collect all schema files ───────────────────────────────────────
function collectSchemaFiles(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSchemaFiles(fullPath, files);
    } else if (entry.name.endsWith('.schema.json')) {
      files.push(fullPath);
    }
  }
  return files;
}

// ── Main ───────────────────────────────────────────────────────────
const schemaFiles = collectSchemaFiles(SCHEMAS_DIR);
console.log(`Found ${schemaFiles.length} schema files`);

let generated = 0;
let errors = 0;

for (const filePath of schemaFiles) {
  const rel = relative(SCHEMAS_DIR, filePath).replaceAll('\\', '/');
  const outRel = rel.replace(/\.schema\.json$/, '.ts');
  const outPath = join(OUTPUT_DIR, outRel);
  const outDir = dirname(outPath);

  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true });
  }

  try {
    const schemaContent = readFileSync(filePath, 'utf-8');
    const schema = JSON.parse(schemaContent);

    const ts = await compile(schema, schema.title || 'Unknown', {
      bannerComment: BANNER,
      cwd: dirname(filePath),
      declareExternallyReferenced: true,
      additionalProperties: false,
      strictIndexSignatures: true,
      unreachableDefinitions: true,
      format: true,
    });

    writeFileSync(outPath, ts, 'utf-8');
    generated++;
  } catch (err) {
    console.error(`  ❌ ${rel}: ${err.message}`);
    errors++;
  }
}

console.log(`\n✅ Generated ${generated} type files`);
if (errors > 0) {
  console.error(`❌ ${errors} error(s)`);
  process.exit(1);
}
console.log('[generate-types] Done.');
