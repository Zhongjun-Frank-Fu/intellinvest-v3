# IntelliInvest Lite v0.14 — 精进开发路线图

> **基准**: P0-1 Lite Streaming Upgrade 已完成 (SessionStore / HSM immutable / TokenBudget / DI RateLimiter)
> **目标**: 从 "能跑" 到 "能上线" — 补齐可观测性、前端闭环、部署流水线、质量兜底
> **节奏**: 5 个 Sprint (S11-S15)，每 Sprint 2-3 天，总计 ~12 工作日

---

## 全局原则

| # | 原则 | 说明 |
|---|------|------|
| 1 | **零新功能** | 不增加业务 feature，只打磨已有能力 |
| 2 | **渐进式开关** | 所有基础设施升级走 Feature Flag，可一键回退 |
| 3 | **先测后推** | 每个 Sprint 结束必须 test pass + typecheck clean |
| 4 | **可观测优先** | 没有 metrics/trace 的组件视为未完成 |

---

## Sprint 总览

```
S11 ─ 可观测性闭环          (3d)  ← OTel + Logging + Health
S12 ─ 前端生产化            (3d)  ← Error Boundary + Route Guard + Portfolio Island
S13 ─ 测试兜底              (2d)  ← E2E + FF Toggle + Token Budget E2E
S14 ─ 部署流水线            (2d)  ← CI/CD + Docker + Secret Rotation
S15 ─ 性能基线 + 发布       (2d)  ← Autocannon + Lighthouse + Tag v0.14
                            ─────
                            ~12d
```

---

## S11: 可观测性闭环 (3 天)

> **目标**: 让每个 AI 请求从进入到回复全链路可追踪

### T11-01: OTel Span 注入 — streaming-hsm-bridge (1d)

**背景**: `streaming-hsm-bridge.ts` 是 Chat SSE 的核心管道，当前无 trace。

| Span | 位置 | 属性 |
|------|------|------|
| `chat.stream` | 整个 `handleStreamRequest` | `user_id`, `conversation_id`, `model` |
| `chat.hsm.transition` | HSM 状态转移循环 | `from_state`, `to_state`, `intent` |
| `chat.ai.call` | `confirmIntentWithAI` | `provider`, `tokens_in`, `tokens_out` |
| `chat.focus_stack.update` | `updateFocusStack` | `tickers`, `stack_depth` |
| `chat.session.load` | `loadSessionState` | `source` (cache/db/new), `latency_ms` |

**实现**:
```typescript
// container.telemetry.tracer 已存在，注入 span
const span = telemetry.tracer.startSpan('chat.stream', {
  attributes: { 'user.id': userId, 'conv.id': conversationId },
});
```

**验收**: Jaeger UI (`localhost:16686`) 可看到 5 层 span 嵌套。

### T11-02: initTelemetry() 接入 server.ts (0.5d)

**当前**: `createTelemetry(env)` 在 container 里创建，但 `server.ts` 未调用 SDK init。

**实现**:
- `apps/api/src/utils/telemetry.ts` 添加 `initOtel(env)` (条件初始化)
- `server.ts` 最早期调用 `initOtel(env)` (必须在 import Fastify 之前)
- 当 `OTEL_ENABLED=false` 时 noop，零开销

### T11-03: 结构化日志升级 (0.5d)

**当前**: `console.log/warn/error` 散落各处。

**实现**:
- 在 `apps/api/src/utils/logger.ts` 封装 Pino logger (Fastify 自带)
- 替换 container.ts 中 `consoleLogger` → `pinoLogger`
- 添加 `request_id`, `conversation_id` 到日志上下文

### T11-04: Health Check 增强 (0.5d)

**当前**: `/v3/health` 只返回 `{ status: 'ok' }`.

**增强**:
```json
{
  "status": "ok",
  "version": "0.14.0",
  "uptime_s": 3600,
  "checks": {
    "db": "ok",
    "redis": "ok | degraded | unavailable",
    "ai": "ok | unavailable",
    "session_store": "ok | degraded"
  }
}
```

**依赖**: `sessionStore.isHealthy()`, `db.execute(sql'SELECT 1')`, orchestrator 存在性检查

### T11-05: Grafana/Jaeger 告警配置 (0.5d)

**交付物**: `docker/grafana/` 目录
- `datasources.yml` — Jaeger + Prometheus datasource
- `dashboards/chat-pipeline.json` — Chat 请求量/延迟/错误率
- `alerts.yml` — p95 > 2s、error rate > 5%、token budget exhausted

---

## S12: 前端生产化 (3 天)

> **目标**: 消灭前端 3 个最影响用户体验的空缺

### T12-01: React Error Boundary (0.5d)

**当前**: React island 抛错 = 白屏。

**实现**:
- `apps/web/src/islands/ErrorBoundary.tsx` — catch + fallback UI
- 包裹所有 `client:load` / `client:visible` island
- Fallback 显示 "Something went wrong" + retry 按钮
- 错误上报到 `console.error` (后续可接 Sentry)

### T12-02: Route Guard + Auth Redirect (1d)

**当前**: 未登录用户访问 `/dashboard` 看到空白。

**实现**:
- `apps/web/src/middleware.ts` (Astro middleware)
- 检查 cookie 中 JWT token，过期/缺失 → redirect `/login?redirect=<original>`
- 白名单: `/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/demov1.1-*`
- 登录成功后 redirect 回原页面

### T12-03: Portfolio Island 生产化 (1d)

**当前**: Demo track 有交互式 PortfolioManager，Production track 是静态 HTML。

**实现**:
- `portfolio.astro` 引入 `<PortfolioManager client:load demo={false} />`
- 确保 island 走 `/v3/portfolios` API (非 mock 数据)
- Position CRUD: add/edit/delete
- 无 portfolio 时显示 empty state + "Create Portfolio" CTA

### T12-04: Toast 通知系统 (0.5d)

**当前**: API 操作成功/失败无用户反馈。

**实现**:
- `apps/web/src/islands/ToastProvider.tsx` — 全局 toast 容器
- `useToast()` hook — `success(msg)`, `error(msg)`, `info(msg)`
- 自动消失 (3s success, 5s error)
- 接入 Portfolio CRUD、Strategy 生成、Task 完成等关键操作

---

## S13: 测试兜底 (2 天)

> **目标**: 覆盖 P0-1 审计发现的测试空缺

### T13-01: Feature Flag Toggle 测试 (0.5d)

**范围**: 验证 FF 开/关时 container 行为正确

```typescript
describe('Container Feature Flags', () => {
  it('SESSION_STORE_DRIVER=memory → InMemorySessionStore', ...);
  it('SESSION_STORE_DRIVER=redis + REDIS_URL → WriteThroughSessionStore', ...);
  it('FF_REDIS_TOKEN_BUDGET=true + REDIS_URL → RedisTokenBudget', ...);
  it('FF_REDIS_TOKEN_BUDGET=false → InMemoryTokenBudget', ...);
  it('Redis unavailable → graceful fallback to memory', ...);
});
```

### T13-02: E2E Session Store 往返测试 (0.5d)

**范围**: 模拟完整 Chat 会话，验证 session 持久化

```typescript
describe('Session Store E2E', () => {
  it('chat stream → session saved → reload → session restored', ...);
  it('session TTL expired → creates fresh state', ...);
  it('concurrent sessions → no cross-contamination', ...);
});
```

### T13-03: Playwright E2E — 核心用户流 (1d)

**范围**: 补齐 Sprint 9 规划的完整用户旅程

| 测试 | 步骤 |
|------|------|
| `auth-flow.spec.ts` | register → login → dashboard → logout |
| `goal-strategy.spec.ts` | create goal → generate strategy → view strategy |
| `task-completion.spec.ts` | view tasks → complete task → check stats |
| `chat-session.spec.ts` | open chat → send message → receive SSE → view history |

**标准**: 每个 E2E ≤ 30s，CI 可重试 2 次。

---

## S14: 部署流水线 (2 天)

> **目标**: 一条命令从 commit 到 staging 部署

### T14-01: GitHub Actions CI (0.5d)

**文件**: `.github/workflows/ci.yml`

```yaml
jobs:
  quality:
    steps:
      - pnpm install --frozen-lockfile
      - pnpm build          # Turbo 全量构建
      - pnpm typecheck       # tsc --noEmit 全包
      - pnpm lint            # ESLint
      - pnpm test            # Vitest (unit + integration)
  e2e:
    needs: quality
    steps:
      - npx playwright install --with-deps
      - pnpm --filter web build
      - pnpm --filter api test:e2e
```

### T14-02: Docker Production Build (0.5d)

**文件**: `docker/Dockerfile.api`

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY . .
RUN corepack enable && pnpm install --frozen-lockfile && pnpm build

FROM node:22-alpine AS runtime
COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/node_modules ./node_modules
EXPOSE 3001
CMD ["node", "dist/server.js"]
```

- Multi-stage build，production image < 200MB
- `docker-compose.prod.yml` — API + Redis + PostgreSQL

### T14-03: Secret Rotation 方案 (0.5d)

**当前**: `SECRETS_PROVIDER=env` (纯环境变量)。

**实现**:
- `packages/config/src/secrets.ts` — `ISecretsProvider` 接口
- `EnvSecretsProvider` (默认) / `CloudflareSecretsProvider` (生产)
- Container 启动时从 provider 读取敏感 key
- 支持运行时刷新 (`provider.refresh()`) 无需重启

### T14-04: 环境矩阵验证 (0.5d)

**验证清单**:

| 环境 | DB | Redis | AI | Session | 预期 |
|------|-----|-------|-----|---------|------|
| local-dev | SQLite | 无 | mock/real | memory | 全功能 |
| docker-dev | SQLite | Redis | mock | redis | 全功能 + 共享状态 |
| staging | PostgreSQL | Upstash | Anthropic | redis | 生产级 |
| prod | PostgreSQL | Upstash | Anthropic | redis | 生产级 |

每个环境跑 `/v3/health` + smoke test (login → chat → stream)。

---

## S15: 性能基线 + 发布 (2 天)

> **目标**: 建立量化性能基线，打 v0.14.0 tag

### T15-01: API 性能基线 (0.5d)

**工具**: autocannon (30s, 100 connections)

| 端点 | 目标 p95 | 目标 RPS |
|------|----------|----------|
| `GET /v3/health` | < 5ms | > 10K |
| `POST /v3/identity/login` | < 50ms | > 500 |
| `GET /v3/strategies` | < 30ms | > 1K |
| `POST /v3/chat/stream` (first byte) | < 200ms | > 100 |
| `GET /v3/market/quotes?symbols=AAPL` | < 100ms | > 500 |

**输出**: `benchmarks/baseline-v0.14.json` — 用于后续回归对比

### T15-02: Lighthouse CI (0.5d)

**目标**: 所有生产页面 >= 90 (Performance + Accessibility)

| 页面 | 当前 Perf | 目标 | 当前 A11y | 目标 |
|------|----------|------|----------|------|
| `/` (Landing) | 99 | >= 95 | 90 | >= 90 |
| `/dashboard` | 69 | >= 85 | 96 | >= 90 |
| `/chat` | — | >= 80 | — | >= 90 |
| `/portfolio` | — | >= 85 | — | >= 90 |

**Dashboard 69→85 优化方向**:
- 延迟加载非首屏 island (`client:visible` 替换 `client:load`)
- 图片/图标 preload + 尺寸声明
- 减少 CLS (Cumulative Layout Shift)

### T15-03: CHANGELOG + Release Tag (0.5d)

**CHANGELOG.md** 结构:
```markdown
## [0.14.0] — 2026-04-xx

### Infrastructure (P0-1 → v0.14)
- SessionStore: InMemory / Redis / WriteThrough (ADR-010)
- TokenBudget: Atomic Lua counter (Redis) + in-memory fallback
- HSM focus_stack immutability fix
- AI fallback rate limiter DI injection
- OTel tracing for Chat pipeline (5 spans)
- Structured Pino logging with request context
- Health check with component status

### Frontend
- React Error Boundary for all islands
- Route guard middleware (auth redirect)
- Portfolio interactive CRUD (production track)
- Toast notification system

### DevOps
- GitHub Actions CI (build → test → e2e)
- Docker multi-stage production build
- Secrets provider interface (env / cloudflare)
- Environment matrix validation

### Quality
- 11 token-budget tests
- Feature flag toggle tests
- E2E session store round-trip tests
- 4 Playwright user journey tests
- API performance baseline (autocannon)
- Lighthouse CI >= 85 all pages
```

### T15-04: Git Tag + Release Notes (0.5d)

```bash
git tag -a v0.14.0 -m "Lite v0.14: Observability + Production Hardening"
git push origin v0.14.0
gh release create v0.14.0 --title "v0.14.0 — Lite Production Hardening" --notes-file RELEASE_NOTES.md
```

---

## 依赖关系图

```
S11 (可观测性)
 ├── T11-01 OTel Spans ──────┐
 ├── T11-02 initOtel ────────┤
 ├── T11-03 Pino Logger ─────┤
 ├── T11-04 Health Check ─────┼──→ S14 (部署) T14-04 环境验证
 └── T11-05 Grafana ──────────┘

S12 (前端) ── 独立于 S11，可并行
 ├── T12-01 Error Boundary
 ├── T12-02 Route Guard
 ├── T12-03 Portfolio Island
 └── T12-04 Toast

S13 (测试) ── 依赖 S11 (OTel) + S12 (前端)
 ├── T13-01 FF Toggle Tests
 ├── T13-02 Session E2E
 └── T13-03 Playwright E2E ──→ 依赖 T12-02 Route Guard

S14 (部署) ── 依赖 S13 test pass
 ├── T14-01 GitHub Actions CI
 ├── T14-02 Docker Build
 ├── T14-03 Secrets Rotation
 └── T14-04 环境矩阵

S15 (发布) ── 依赖 S14 全部完成
 ├── T15-01 API Benchmark
 ├── T15-02 Lighthouse CI
 ├── T15-03 CHANGELOG
 └── T15-04 Git Tag
```

**关键路径**: S11 → S13 → S14 → S15 (10d)
**并行路径**: S12 可与 S11 同时进行 (节省 3d)
**最短路径**: 若 S11 + S12 并行 → 总计 ~9 工作日

---

## 风险与缓解

| 风险 | 影响 | 概率 | 缓解 |
|------|------|------|------|
| Upstash Redis 配置延迟 | S14 环境验证阻塞 | 中 | 先用 docker-compose Redis 验证，Upstash 异步申请 |
| Dashboard Lighthouse 69→85 困难 | S15 延期 | 中 | 降低目标到 80，剩余优化放 v0.15 |
| Playwright E2E 不稳定 | S13 反复 debug | 高 | 限制 4 个核心流，设 retry=2，不追求覆盖率 |
| OTel SDK 与 Fastify 冲突 | S11 延期 | 低 | 已验证 `@opentelemetry/auto-instrumentations-node` 兼容 |

---

## 里程碑检查点

| 日期 | 检查点 | 通过标准 |
|------|--------|---------|
| S11 结束 | Observability Gate | Jaeger 可见 chat.stream 完整 span 链 |
| S12 结束 | Frontend Gate | 未登录访问 /dashboard → redirect /login；Portfolio CRUD 可用 |
| S13 结束 | Quality Gate | 全量 test pass + 4 个 Playwright E2E 绿灯 |
| S14 结束 | Deploy Gate | `docker compose up` 一键启动 + CI 绿灯 |
| S15 结束 | Release Gate | p95 达标 + Lighthouse >= 85 + v0.14.0 tag |

---

## v0.15 预告 (不在本轮范围)

以下功能 **不在 v0.14 范围内**，但已识别为下一轮方向:

- **Sentry 错误监控** — 替换 console.error，接入 Error Boundary
- **WebSocket 双向通信** — 替换 SSE 单向流，支持打字指示器
- **多语言 i18n** — 中文/英文切换 (已有 `lib/i18n.ts` 框架)
- **PWA 离线** — Service Worker + 离线 dashboard
- **AI Prompt A/B 测试** — eval 框架扩展，自动选择最优 prompt 版本
- **PostgreSQL 迁移** — SQLite → Neon PostgreSQL 生产切换
- **Rate Limiting UI** — 用户可见的 quota 仪表盘
