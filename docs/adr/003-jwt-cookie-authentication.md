# ADR-003: JWT Authentication via httpOnly Cookies

- **Status**: Accepted
- **Date**: 2025-01-22
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 is a stateless API (Fastify) consumed by a static Astro frontend. We need an authentication mechanism that:

- Works with SSG (no server-side session store in the frontend)
- Supports horizontal API scaling (no shared session state)
- Protects against XSS and CSRF attacks
- Handles token refresh without user friction

## Decision Drivers

- **Stateless API**: No session store = simpler deployment and scaling
- **XSS protection**: JavaScript must not be able to read authentication tokens
- **CSRF protection**: Cross-origin requests must not carry credentials automatically
- **Developer ergonomics**: Frontend `fetch()` should not need manual `Authorization` header management

## Considered Options

1. **JWT in httpOnly cookies** — Browser automatically sends cookies; not accessible via JavaScript
2. **JWT in `Authorization: Bearer` header** — Stored in localStorage; frontend manages manually
3. **Session-based auth** — Server-side session store (Redis); cookie contains session ID
4. **OAuth2 with PKCE** — Third-party IdP (Auth0, Clerk) handles authentication

## Decision

Use **JWT tokens stored in httpOnly cookies**, with dual-token rotation:

### Token Scheme

| Token | Cookie Name | TTL | Path | Purpose |
|-------|------------|-----|------|---------|
| Access | `intellinvest_access` | 15m | `/` | API authorization |
| Refresh | `intellinvest_refresh` | 7d | `/v3/identity` | Token renewal only |

### Cookie Attributes

| Attribute | Production | Development |
|-----------|-----------|-------------|
| `httpOnly` | `true` | `true` |
| `Secure` | `true` | `false` |
| `SameSite` | `strict` | `lax` |
| `Path` | Per token | Per token |

### JWT Payload

```typescript
interface JWTPayload {
  sub: string;    // User ID
  role: string;   // User role (future RBAC)
  type?: 'access' | 'refresh';
}
```

### Authentication Flow

1. **Login** (`POST /v3/identity/login`): Verify credentials → issue both tokens as `Set-Cookie`
2. **API Request**: Browser sends `intellinvest_access` cookie automatically → `@fastify/jwt` verifies
3. **Token Refresh** (`POST /v3/identity/refresh`): Verify refresh token → issue new access token
4. **Logout** (`POST /v3/identity/logout`): Clear both cookies

### Implementation

```typescript
// apps/api/src/plugins/auth.ts
app.register(fjwt, {
  secret,
  cookie: { cookieName: ACCESS_TOKEN_COOKIE, signed: false },
});

app.decorate('authenticate', async (request, reply) => {
  try { await request.jwtVerify(); }
  catch { reply.unauthorized('Invalid or missing authentication token'); }
});
```

## Consequences

### Positive

- **XSS-safe**: `httpOnly` prevents JavaScript access to tokens
- **Automatic transmission**: Browser sends cookies on every request — no frontend token management
- **Stateless**: No session store needed; any API instance can verify the JWT
- **Short-lived access**: 15m access token limits damage window if somehow compromised

### Negative

- **No instant revocation**: JWT is valid until expiry; compromised tokens cannot be revoked within the 15m window
- **Cookie size**: JWT in cookies adds ~500 bytes to every request
- **CORS complexity**: Credentials mode required for cross-origin API calls
- **No CSRF double-submit**: Currently relies solely on `SameSite` attribute

### Risks

- **Token theft via MITM** — Mitigation: `Secure` flag in production ensures HTTPS-only transmission
- **No revocation mechanism** — Mitigation (planned, T-004): Implement token revocation list (Redis-backed with TTL matching token expiry)
- **Missing CSRF protection in dev** — Mitigation (planned, T-013): Add `@fastify/csrf-protection` with double-submit cookie pattern
- **No RBAC enforcement** — Mitigation (planned, T-009): Implement declarative `requireRole()` / `requireOwner()` middleware

## Related

- Implementation: `apps/api/src/plugins/auth.ts`, `apps/api/src/modules/identity/routes.ts`
- Config: `packages/config/src/constants.ts` (`ACCESS_TOKEN_COOKIE`, `REFRESH_TOKEN_COOKIE`)
- Env: `JWT_SECRET`, `JWT_EXPIRY`, `REFRESH_TOKEN_EXPIRY`
- Planned changes: T-004 (Token revocation), T-009 (RBAC middleware), T-013 (CSRF protection)
