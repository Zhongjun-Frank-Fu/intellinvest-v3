# ADR-010: Session State Persistence Strategy

- **Status**: Accepted
- **Date**: 2026-03-27
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

Current `SessionState` is stored in PostgreSQL via `ConversationRepository`, incurring ~20ms per read/write. HSM v1.03 processing requires 1 read + 1 write per message = ~40ms overhead. ADR-005 defines L1 (in-process LRU) + L2 (Cloudflare KV) caching, but neither covers high-frequency read/write online state like session data.

## Decision Drivers

- Sub-5ms latency for session read/write during chat streaming
- Graceful degradation when Redis is unavailable
- Zero data loss for active conversations
- Backward compatibility — system must work without Redis

## Considered Options

1. **Option A** — Direct PostgreSQL (current) — Simple but ~40ms overhead per message
2. **Option B** — In-process Map — Fast but lost on restart, no multi-instance sharing
3. **Option C** — Redis L0 layer with DB write-through — Sub-ms reads, durable via async DB persist

## Decision

Introduce **L0 (Online State)** layer using Upstash Redis, complementing existing cache hierarchy:

```
L0 (Online State): Upstash Redis — SessionState, StreamingLock, TokenBudgetCounter
L1 (Hot Data):     In-process LRU — PromptSpec, Config, FeatureFlags (existing)
L2 (Warm Data):    Cloudflare KV — MarketSnapshots, Leaderboard (existing, ADR-005)
L3 (Cold Data):    PostgreSQL — Persistent storage (existing)
```

### ISessionStore Interface

Three implementations following the Interface-First Pattern (ADR-009):

- `InMemorySessionStore` — Development/testing fallback
- `RedisSessionStore` — Production, Upstash Redis
- `WriteThroughSessionStore` — Redis primary + InMemory fallback + async DB write-through

### Key Design Properties

1. **Redis Degradation**: Redis unavailable → automatic fallback to InMemory + warn log
2. **Async DB Write-Through**: Fire-and-forget persist to PostgreSQL, non-blocking
3. **TTL**: Default 24h (`SESSION_STORE_TTL_MS`), configurable via env var
4. **Feature Flag**: `FF_SESSION_STORE_REDIS` controls Redis activation
5. **Selection**: `SESSION_STORE_DRIVER` env var (`memory` | `redis`), wired in `container.ts`

### Redis Key Naming Convention

| Key Pattern | Purpose | TTL |
|-------------|---------|-----|
| `session:{conversationId}` | Session state JSON | 24h |
| `budget:daily:{userId}:{date}` | Daily token budget counter | 24h |
| `budget:monthly:{userId}:{month}` | Monthly token budget counter | 32d |

## Consequences

### Positive

- Session read/write drops from ~20ms to <1ms (Redis) or <0.1ms (InMemory)
- Multi-instance safe when using Redis backend
- Zero impact on existing code paths (backward-compatible defaults)

### Negative

- Additional infrastructure dependency (Upstash Redis)
- Async DB write-through means brief window of data loss on crash (~1 message)

### Risks

- Upstash Redis TCP compatibility with Cloudflare Workers — Mitigation: Upstash provides HTTP REST API fallback
- JSON serialization size for large SessionState — Mitigation: monitor with OTel metrics

## Related

- Complements: ADR-005 (Cache & Queue Strategy) — adds L0 layer, does not replace L1/L2
- Implements: ADR-009 T-001 pattern (Interface → InMemory → Redis)
- Implementation: `packages/domain/src/session/`
