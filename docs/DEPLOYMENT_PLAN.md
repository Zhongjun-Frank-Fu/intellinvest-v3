# IntelliInvest v3 — 部署计划与后续开发路线图

| 字段 | 值 |
|------|------|
| 状态 | Active |
| 版本 | 1.0.0 |
| 创建 | 2026-03-30 |
| 架构 | 混合部署 (CF Pages + Fly.io + Neon) |
| 月成本 | ~$20-25 |

---

## 1. 部署架构

```
                    Cloudflare Edge
┌─────────────────────────────────────────────┐
│  ┌─────────────┐    ┌───────────────────┐   │
│  │ CF Pages    │    │ CF DNS + Proxy    │   │
│  │ Astro SSG   │    │ DDoS / WAF / CDN  │   │
│  └─────────────┘    └────────┬──────────┘   │
│  ┌─────────────┐             │              │
│  │ CF KV       │             │              │
│  │ 缓存层      │             │              │
│  └─────────────┘             │              │
└──────────────────────────────┼──────────────┘
                               │
                    ┌──────────▼──────────┐
                    │ Fly.io (hkg)       │
                    │ Fastify API 容器    │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │ Neon PostgreSQL     │
                    │ Serverless DB       │
                    └─────────────────────┘
```

### 为什么是混合架构

| 组件 | 技术 | 部署目标 | 原因 |
|------|------|----------|------|
| 前端 | Astro 5.5 SSG | **CF Pages** | 静态输出，完美契合，无限免费带宽 |
| 后端 | Fastify 5.2 | **Fly.io 容器** | Fastify 依赖 TCP listener，Workers 不支持 |
| 数据库 | Drizzle + PG | **Neon** | Serverless PostgreSQL，代码已支持 (ADR-002) |
| 缓存 | 接口化 | **CF KV** (Phase 3) | 替代 Redis，边缘访问，免费层 100K reads/天 |
| DNS/安全 | — | **CF Proxy** | 免费 DDoS/WAF/SSL，全球 CDN |

---

## 2. 部署阶段

### Phase 1: CF Pages 前端部署 (1-2 天)

**前提**: Cloudflare 账号已创建

| 步骤 | 命令/操作 | 说明 |
|------|-----------|------|
| 1 | CF Dashboard → Pages → Create | 创建 Pages 项目 `intellinvest-web` |
| 2 | `pnpm --filter web build` | 本地验证构建 |
| 3 | `npx wrangler pages deploy apps/web/dist/` | 手动部署 |
| 4 | CF Dashboard → 设置环境变量 | `PUBLIC_API_URL` = API 地址 |
| 5 | 验证 `*.pages.dev` 可访问 | 检查页面渲染 |

**配置文件**: `apps/web/wrangler.toml`

**环境变量机制**: 前端已使用 `import.meta.env.PUBLIC_API_URL`，构建时注入，运行时通过 `<meta name="api-base-url">` 传递给客户端 JS。

### Phase 2: Fly.io API 部署 (2-3 天)

**前提**: Fly.io 账号 + `flyctl` CLI

| 步骤 | 命令 | 说明 |
|------|------|------|
| 1 | `fly auth login` | 登录 |
| 2 | `fly launch --no-deploy` | 创建 app (选 hkg 区域) |
| 3 | `fly secrets set DATABASE_URL=...` | 设置所有 secrets (见下表) |
| 4 | `fly deploy` | 首次部署 |
| 5 | `curl .../v3/health` | 健康检查 |
| 6 | 本地 `DB_DRIVER=pg pnpm db:migrate` | 迁移数据库 (或服务器自动执行) |

**配置文件**: `fly.toml` (项目根目录)

**必需 Secrets**:

| Secret | 来源 |
|--------|------|
| `DATABASE_URL` | Neon Dashboard → Connection string |
| `JWT_SECRET` | 自生成 (≥32 字符) |
| `ANTHROPIC_API_KEY` | Anthropic Console |
| `OPENAI_API_KEY` | OpenAI Platform |
| `FINNHUB_API_KEY` | Finnhub Dashboard |
| `TWELVE_DATA_API_KEY` | Twelve Data Dashboard |
| `FMP_API_KEY` | FMP Dashboard |
| `ALPACA_API_KEY` | Alpaca Dashboard (paper) |
| `ALPACA_SECRET_KEY` | Alpaca Dashboard (paper) |

### Phase 3: Cloudflare 生态集成 (3-5 天)

| 服务 | 用途 | 操作 |
|------|------|------|
| **CF DNS** | `intellinvest.com` → Pages, `api.` → Fly.io CNAME | CF Dashboard DNS 设置 |
| **CF Proxy** | DDoS/WAF/SSL | 开启橙色云朵，SSL = Full (strict) |
| **CF KV** | 市场数据缓存 | `wrangler kv namespace create MARKET_CACHE` |
| **CF R2** | 报告/文件存储 | `wrangler r2 bucket create intellinvest-assets` |
| **CF WAF** | API 防护 | 自定义规则限制滥用 |

### Phase 4: CI/CD 自动化 (2 天)

**配置文件**: `.github/workflows/deploy.yml`

**GitHub Secrets 需配置**:

| Secret | 用途 |
|--------|------|
| `CLOUDFLARE_API_TOKEN` | CF Pages 部署 (需 Pages Edit 权限) |
| `CLOUDFLARE_ACCOUNT_ID` | CF 账号 ID |
| `FLY_API_TOKEN` | Fly.io 部署 (`fly tokens create deploy`) |

**GitHub Variables 需配置**:

| Variable | 值 |
|----------|---|
| `PUBLIC_API_URL` | `https://api.intellinvest.com` |
| `API_HEALTH_URL` | `https://intellinvest-api.fly.dev/v3/health` |
| `WEB_URL` | `https://intellinvest.com` |

**部署流程**: `push main` → CI (test/lint/build) → deploy-web + deploy-api → verify

---

## 3. 成本预估

| 服务 | 免费层 | 预计月费 |
|------|--------|---------|
| CF Pages | 500 builds/月, 无限带宽 | $0 |
| CF DNS + Proxy | 免费 | $0 |
| CF KV | 100K reads/天 | $0 |
| Fly.io | 3 shared VMs, 256MB | $0-5 |
| Neon PostgreSQL | 0.5 GB, autoscaling | $0 |
| 域名 | — | ~$10/年 |
| API 数据 (FMP+TwelveData+Finnhub+Alpaca+StockTwits) | — | $19 |
| **总计** | | **~$20-25/月** |

---

## 4. 后续开发路线图

### M3: 生产稳定 (1-2 周, P0)

| ID | 任务 | 依赖 | 说明 |
|----|------|------|------|
| D-01 | E2E 测试 (Playwright) | Phase 2 完成 | Sprint 9 缺失项，核心流程覆盖 |
| D-02 | 性能基线 | Phase 1+2 完成 | Lighthouse > 90, API P95 < 500ms |
| D-03 | 错误监控 | Phase 2 完成 | Sentry 或 CF Analytics |
| D-04 | 日志聚合 | Phase 2 完成 | Fly.io logs → Grafana Cloud / Logflare |
| D-05 | 健康告警 | Phase 2 完成 | UptimeRobot → Slack/邮件 |

### M4: 用户体验优化 (2-3 周, P1)

| ID | 任务 | 说明 |
|----|------|------|
| D-06 | PWA 支持 | Service Worker + manifest.json |
| D-07 | 图片优化 | CF Images / Astro Image, WebP/AVIF |
| D-08 | 国际化 (i18n) | 中英双语, Astro i18n 路由 |
| D-09 | 亮色主题 | 已有暗色主题，添加切换 |
| D-10 | 无障碍 (a11y) | WCAG 2.1 AA, axe-core |

### M5: 功能扩展 (3-4 周, P1-P2)

| ID | 任务 | 说明 |
|----|------|------|
| D-11 | 实时市场推送 | WebSocket (Fly.io) 或 SSE 升级 |
| D-12 | 社区模块上线 | FF_COMMUNITY_ENABLED=true |
| D-13 | 邮件通知 | Resend 或 CF Email Workers |
| D-14 | OAuth 登录 | Google/GitHub 社交登录 |
| D-15 | 移动端 | Capacitor 封装 PWA |

### M6: 架构演进 (持续, P2-P3)

| ID | 任务 | 说明 |
|----|------|------|
| D-16 | 热路径迁移 Workers | 市场数据查询 → Hono Workers |
| D-17 | Edge AI 推理 | CF Workers AI 意图分类 |
| D-18 | D1 评估 | 读多写少数据迁移 |
| D-19 | Durable Objects | 用户会话/实时协作 |
| D-20 | CF Queues | 替代内存任务队列 |

---

## 5. 关联文档

| 文档 | 关联 |
|------|------|
| [ADR-002](adr/ADR-002-database-strategy.md) | 双数据库策略 (SQLite dev → PG prod) |
| [ADR-001](adr/ADR-001-deployment-topology.md) | 部署拓扑决策 |
| [SPRINT_PLAN.md](SPRINT_PLAN.md) | Sprint 8 CI/CD |
| [QUALITY_ATTRIBUTE_REQUIREMENTS.md](QUALITY_ATTRIBUTE_REQUIREMENTS.md) | 性能/可靠性指标 |
| `.github/workflows/deploy.yml` | 自动部署流水线 |
| `fly.toml` | Fly.io API 配置 |
| `apps/web/wrangler.toml` | CF Pages 配置 |
