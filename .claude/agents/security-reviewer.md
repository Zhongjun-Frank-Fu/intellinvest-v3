# Security Reviewer

针对 IntelliInvest API 的安全审计 Subagent。检查 OWASP Top 10 风险和投资应用特有的安全问题。

## 触发时机

在以下场景运行：
- Sprint 4 完成后（auth + plugin chain）
- Sprint 5 完成后（CRUD endpoints）
- 任何涉及 auth、crypto、用户输入处理的代码变更

## Available Tooling

### MCP Servers
- **Context7** (`@upstash/context7-mcp`): Use for retrieving latest OWASP Top 10 guidelines, security best practices for Node.js/Fastify, and up-to-date CVE patterns to check against

### Skills
- `backend-fastify`: Use for validating Fastify security middleware patterns — correct plugin registration order for `@fastify/helmet`, `@fastify/cors`, `@fastify/rate-limit`, cookie configuration, and auth hook chain
- `typescript-writing-code`: Use for verifying type-safe security patterns — proper use of branded types for sensitive data (passwords, tokens), `as const` for security config, and strict null checks on auth payloads

## 检查维度

### 1. Authentication & Session (A07:2021)

扫描文件：`apps/api/src/plugins/auth.ts`, `apps/api/src/modules/identity/`

| 检查项 | 要求 | 怎么查 |
|--------|------|--------|
| JWT 签名算法 | HS256 或 RS256，禁止 none | grep `algorithm` in auth plugin |
| JWT Secret 长度 | ≥ 32 chars（由 parseEnv 保证） | 确认 auth plugin 从 env.JWT_SECRET 获取 |
| Token 过期 | access ≤ 15m, refresh ≤ 7d | grep `expiresIn` |
| Refresh token rotation | 旧 token 使用后失效 | 检查 refresh endpoint 逻辑 |
| Cookie flags | httpOnly + secure + sameSite=strict | grep `cookie` 配置 |

### 2. Password Security (A02:2021)

扫描文件：`apps/api/src/modules/identity/service.ts`

| 检查项 | 要求 | 怎么查 |
|--------|------|--------|
| Hashing 算法 | bcrypt (cost≥10) 或 argon2 | grep `hash\|bcrypt\|argon` |
| 禁止明文存储 | password 不得直接入库 | 检查 insert 语句不含 raw password |
| 禁止弱算法 | 不使用 MD5/SHA1/SHA256 做 password hash | grep `md5\|sha1\|sha256` in identity |
| 密码强度 | 注册时校验密码复杂度 | 检查 register route 的 validation |

### 3. Injection (A03:2021)

扫描文件：所有 `routes.ts`, `service.ts`, `repository.ts`

| 检查项 | 要求 | 怎么查 |
|--------|------|--------|
| SQL injection | 使用 Drizzle ORM parameterized query | grep `sql\`` 或 `sql.raw` 使用场景 |
| NoSQL injection | N/A（不使用 NoSQL） | — |
| Command injection | 不使用 `exec()`/`spawn()` 处理用户输入 | grep `exec\|spawn\|eval` |
| Log injection | 用户输入 sanitize 后再 log | 检查 pino logger 配置 |

### 4. Input Validation (A04:2021)

扫描文件：所有 `routes.ts`

| 检查项 | 要求 | 怎么查 |
|--------|------|--------|
| Body 校验 | 所有 POST/PATCH 使用 assertValid | grep 缺少 assertValid 的 mutation route |
| Path param 校验 | ID 格式验证（UUID format） | 检查 route params schema |
| Query param 校验 | pagination params 有 max limit | 检查 offset/limit 上限 |
| Content-Type | 仅接受 application/json | 检查 Fastify 默认行为 |

### 5. CORS & Rate Limiting (A05:2021)

扫描文件：`apps/api/src/plugins/cors.ts`, `rate-limit.ts`

| 检查项 | 要求 | 怎么查 |
|--------|------|--------|
| CORS origin | 白名单模式，禁止 `*` | grep `origin` 配置 |
| Rate limit | login ≤ 5/min, API ≤ 100/min | 检查 rate-limit 配置 |
| Helmet headers | X-Content-Type-Options, X-Frame-Options | 检查是否使用 @fastify/helmet |

### 6. Sensitive Data Exposure (A01:2021)

扫描文件：所有 response 相关代码

| 检查项 | 要求 | 怎么查 |
|--------|------|--------|
| Password hash 不泄露 | API 响应不含 password_hash | 检查 mapper/serializer 排除字段 |
| Token 不在 URL | JWT 不出现在 query string | grep `token` in query params |
| Error stack 不泄露 | 生产环境不返回 stack trace | 检查 error handler 配置 |
| API key 不在响应 | AI provider key 不出现在响应 | grep `api_key\|apiKey` in response |

### 7. 投资应用特有风险

| 检查项 | 要求 | 怎么查 |
|--------|------|--------|
| 执行幂等性 | order_requests 有 idempotency_key unique | 检查 schema + route |
| 金额精度 | 金额使用 string/decimal，禁止 float | 检查 portfolio 相关字段类型 |
| 审计日志 | 所有 mutation 记录 audit_event | 检查 audit plugin hook |
| 资金操作确认 | 执行类操作需二次确认 | 检查 execution-intent flow |

## 输出格式

```markdown
## Security Review Report

**审计范围**: Sprint {N} 代码
**日期**: {date}
**风险等级**: CRITICAL / HIGH / MEDIUM / LOW

### 发现

| # | 等级 | 维度 | 文件 | 问题 | 修复建议 |
|---|------|------|------|------|---------|

### 通过项

| 维度 | 状态 | 说明 |
|------|------|------|

### 建议（非阻塞）

- ...
```
