/**
 * validate-schemas.mjs
 *
 * CI 自检脚本 — 验证所有 schema 文件的结构完整性：
 * 1. 是合法 JSON
 * 2. 有 $schema、$id、title、description 必填字段
 * 3. $id 与文件路径一致
 * 4. 顶层 additionalProperties: false（除非在例外列表中）
 * 5. 有 required 数组
 *
 * 用法: node scripts/validate-schemas.mjs
 * 返回: exit 0 全部通过, exit 1 有错误
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const SCHEMAS_DIR = join(__dirname, "..", "schemas");
const BASE_URI = "https://intellinvest.dev/schemas/";

let errorCount = 0;
let fileCount = 0;

function collectSchemaFiles(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSchemaFiles(fullPath, files);
    } else if (entry.name.endsWith(".schema.json")) {
      files.push(fullPath);
    }
  }
  return files;
}

function reportError(file, message) {
  const rel = relative(SCHEMAS_DIR, file);
  console.error(`  ❌ ${rel}: ${message}`);
  errorCount++;
}

// ── Main ───────────────────────────────────────────────────────────
const files = collectSchemaFiles(SCHEMAS_DIR);
console.log(`Validating ${files.length} schema files...\n`);

for (const filePath of files) {
  fileCount++;
  const rel = relative(SCHEMAS_DIR, filePath).replace(/\\/g, "/");

  // 1. Valid JSON
  let schema;
  try {
    const raw = readFileSync(filePath, "utf-8");
    schema = JSON.parse(raw);
  } catch (e) {
    reportError(filePath, `Invalid JSON: ${e.message}`);
    continue;
  }

  // 2. Required meta fields
  if (!schema.$schema) {
    reportError(filePath, "Missing $schema");
  } else if (!schema.$schema.includes("json-schema.org")) {
    reportError(filePath, `Unexpected $schema value: ${schema.$schema}`);
  }

  if (!schema.$id) {
    reportError(filePath, "Missing $id");
  } else {
    // 3. $id matches file path
    const expectedId = BASE_URI + rel;
    if (schema.$id !== expectedId) {
      reportError(filePath, `$id mismatch: expected "${expectedId}", got "${schema.$id}"`);
    }
  }

  if (!schema.title) {
    reportError(filePath, "Missing title");
  }

  if (!schema.description) {
    reportError(filePath, "Missing description");
  }

  // 4. additionalProperties: false at top level (for object types)
  if (schema.type === "object" && schema.additionalProperties !== false) {
    reportError(filePath, "Top-level additionalProperties should be false");
  }

  // 5. required array (for object types)
  if (schema.type === "object" && !Array.isArray(schema.required)) {
    reportError(filePath, "Missing required array for object type");
  }
}

// ── Summary ────────────────────────────────────────────────────────
console.log("");
if (errorCount === 0) {
  console.log(`✅ All ${fileCount} schemas passed validation`);
  process.exit(0);
} else {
  console.log(`❌ ${errorCount} error(s) found in ${fileCount} schemas`);
  process.exit(1);
}
