# ADR-007: Contract-First API Design with JSON Schema

- **Status**: Accepted
- **Date**: 2025-02-20
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 has 50+ API endpoints and 10+ AI use cases, each with specific request/response shapes. Without a formal contract system:

- Frontend and backend can drift on field names and types
- AI prompt output validation is ad-hoc
- API documentation requires manual maintenance
- Type safety breaks at system boundaries

## Decision Drivers

- **Single source of truth**: One definition generates TypeScript types, runtime validators, and documentation
- **AI output validation**: LLM responses are unpredictable; schema validation catches malformed output
- **Cross-package sharing**: Contracts must be usable by API, frontend, and AI packages
- **Runtime performance**: Validation must be fast (compiled validators, not interpreted)

## Considered Options

1. **JSON Schema → TypeScript + AJV** — Standard schema language with mature tooling
2. **Zod schemas shared across packages** — TypeScript-first with runtime validation
3. **Protobuf** — Binary serialization with code generation
4. **OpenAPI spec** — API-first with code generation via openapi-generator

## Decision

Use **JSON Schema** as the canonical contract format, with a build pipeline that generates TypeScript types and compiled AJV validators:

### Package Structure

```
packages/contracts/
  schemas/
    api/            → Request/response envelope schemas
    ai/             → AI input/output schemas (chat, strategy, report, task)
    domain/         → Domain model schemas (User, Strategy, Portfolio, Goal, Task)
    events/         → Domain event payload schemas
  src/
    types/generated/  → TypeScript types (auto-generated)
    validators/       → Compiled AJV validators (auto-generated)
    schema-ids.ts     → Schema ID catalog
  scripts/
    generate-types.mjs    → JSON Schema → TypeScript via json-schema-to-typescript
    compile-validators.mjs → JSON Schema → AJV standalone validators
    validate-schemas.mjs   → Self-validation of all schemas
```

### Build Pipeline

```bash
# 1. Validate all schemas are well-formed
node scripts/validate-schemas.mjs

# 2. Generate TypeScript types
node scripts/generate-types.mjs
# Output: src/types/generated/*.ts

# 3. Compile AJV validators (standalone, no runtime AJV needed)
node scripts/compile-validators.mjs
# Output: src/validators/*.js
```

### Usage

```typescript
// Runtime validation (API handlers, AI output)
import { getValidator } from '@intellinvest/contracts';
const validate = getValidator('ai.chat-respond-response');
if (!validate(data)) {
  console.warn('Validation errors:', validate.errors);
}

// Type usage
import type { ChatRespondResponse } from '@intellinvest/contracts/types';
```

### Validation Layers

| Layer | Tool | Purpose | Behavior on failure |
|-------|------|---------|-------------------|
| Request body | Zod (`parseBodyWithSchema`) | Strict input validation | 400 Bad Request |
| AI output | AJV (compiled) | Schema conformance check | Warning log (advisory) |
| Environment | Zod (`parseEnv`) | Config validation | Startup crash |
| Domain events | TypeScript interfaces | Compile-time safety | Build error |

## Consequences

### Positive

- **Single source of truth**: 60+ JSON Schemas define every contract boundary
- **Type safety**: Generated TypeScript types catch mismatches at compile time
- **Fast runtime validation**: Pre-compiled AJV validators (no runtime schema parsing)
- **AI safety net**: Schema validation catches malformed LLM output before it reaches users
- **Documentation**: JSON Schemas serve as machine-readable API documentation

### Negative

- **Manual schema maintenance**: 60+ schemas require updates when API changes
- **Dual validation**: Zod for requests + AJV for contracts = two validation systems
- **Build step required**: Type changes need `pnpm build` in contracts package before downstream sees them
- **Schema-type drift**: Generated types can become stale if build is skipped

### Risks

- **Schema-code inconsistency** — Schema updated but handler not, or vice versa
  - Mitigation (planned): CI step to regenerate types on schema changes and fail if diff is non-empty
- **Advisory AI validation** — Schema failures are logged but not enforced; bad AI output may reach users
  - Mitigation: Downstream Zod validation in handlers provides hard enforcement; schema validation is early warning

## Related

- Implementation: `packages/contracts/`
- Schema directory: `packages/contracts/schemas/`
- Build scripts: `packages/contracts/scripts/`
- Consumer examples: `packages/ai/src/orchestrator.ts:136-151` (AI output validation)
- Request validation: `apps/api/src/utils/validate.ts` (Zod)
