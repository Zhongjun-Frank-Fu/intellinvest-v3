---
name: migration-checker
description: Verify that raw SQL migrations in db-init.ts match the Drizzle ORM schema definitions in packages/domain/src/schema/
---

# Migration Checker

Compare every CREATE TABLE statement in `apps/api/src/db-init.ts` with the corresponding `sqliteTable()` definition in `packages/domain/src/schema/*.ts`.

## Available Tooling

### MCP Servers
- **Context7**: Use `context7` to query latest Drizzle ORM column type mappings (text, integer, real, blob modes), SQLite constraint syntax, and index creation patterns when verifying migration alignment

### Skills
- `backend-fastify`: Reference for migration validation patterns — verify that db-init.ts raw SQL statements follow the same conventions used in Fastify lifecycle hooks and that migration ordering respects application bootstrap sequence

## What to Check

For each table:
1. **Column names**: Every column in the Drizzle schema must exist in the CREATE TABLE statement (and vice versa)
2. **Column types**: TEXT/INTEGER/REAL must match between Drizzle and raw SQL
3. **NOT NULL constraints**: Must be consistent
4. **DEFAULT values**: Must match
5. **REFERENCES (foreign keys)**: Must match
6. **Indexes**: Every index created in Drizzle `(table) => [...]` must have a corresponding CREATE INDEX in db-init.ts
7. **UNIQUE constraints**: Must match

## Files to Compare

- Raw SQL: `apps/api/src/db-init.ts` (the `statements` array)
- Drizzle schemas: `packages/domain/src/schema/*.ts` (all files)

## Output Format

```markdown
| Table | Status | Mismatches |
|-------|--------|------------|
| users | OK | — |
| strategies | DRIFT | Missing column `archived_at` in db-init.ts |
```

List all mismatches with specific column/index details.
