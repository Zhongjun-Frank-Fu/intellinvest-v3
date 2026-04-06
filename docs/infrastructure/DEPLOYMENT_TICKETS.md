# IntelliInvest v3 — 部署 Tickets 详细分布

| 字段 | 值 |
|------|------|
| 状态 | Active |
| 创建 | 2026-04-03 |
| 关联 | [DEPLOYMENT_PLAN.md](DEPLOYMENT_PLAN.md) |
| 总计 | 39 tickets (Phase 1-5) |
| 预估总工时 | ~18-22 人天 |

---

## 总览

```
Phase 1  ──  CF Pages 前端部署        (7 tickets,  1-2 天)  🔲
Phase 2  ──  Fly.io API 部署          (8 tickets,  2-3 天)  🔲
Phase 3  ──  Cloudflare 生态集成      (8 tickets,  3-5 天)  🔲
Phase 4  ──  CI/CD 自动化             (5 tickets,  1-2 天)  🔲
Phase 5  ──  后续开发 (M3-M6)         (11 tickets, 持续)    🔲
```

### 依赖关系

```
P1-1 → P1-2 → P1-3 → P1-4 → P1-5 → P1-6 → P1-7
                                        ↓
P2-1 → P2-2 → P2-3 → P2-4 → P2-5 → P2-6 → P2-7 → P2-8
                                        ↓           ↓
                                      P3-1 ───→ P3-2 → P3-3 → P3-4
                                        ↓
                                      P3-5 → P3-6 → P3-7 → P3-8
                                        ↓
                                      P4-1 → P4-2 → P4-3 → P4-4 → P4-5
                                                              ↓
                                                        Phase 5 (M3-M6)
```

---

## Phase 1: Cloudflare Pages 前端部署 (1-2 天)

### P1-1: 注册 Cloudflare 账号 + 创建 Pages 项目

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 基础设施 |
| 预估 | 0.5h |
| 前置 | 无 |

**操作步骤**:
1. 访问 [dash.cloudflare.com](https://dash.cloudflare.com) → 注册/登录
2. 侧栏 → Workers & Pages → Create → Pages
3. 选择 "Direct Upload"（手动上传，后续再接 Git）
4. 项目名: `intellinvest-web`
5. 记录 **Account ID**（Settings → Account ID）

**验收标准**:
- [ ] CF 账号已创建
- [ ] Pages 项目 `intellinvest-web` 已创建
- [ ] Account ID 已记录

---

### P1-2: 生成 Cloudflare API Token

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 基础设施 |
| 预估 | 0.5h |
| 前置 | P1-1 |

**操作步骤**:
1. CF Dashboard → My Profile → API Tokens → Create Token
2. 模板: "Edit Cloudflare Workers" 或自定义:
   - **Permissions**: Account / Cloudflare Pages / Edit
   - **Permissions**: Zone / DNS / Edit (Phase 3 需要)
   - **Account Resources**: Include → 你的账号
3. 复制 Token（仅显示一次）
4. 本地测试: `CLOUDFLARE_API_TOKEN=xxx npx wrangler whoami`

**验收标准**:
- [ ] API Token 已创建并安全保存
- [ ] `wrangler whoami` 验证通过

---

### P1-3: 本地构建验证

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 开发 |
| 预估 | 1h |
| 前置 | 无 (可与 P1-1 并行) |

**操作步骤**:
```bash
cd intellinvest-v3

# 1. 全量构建
pnpm build

# 2. 单独构建前端
PUBLIC_API_URL=https://api.intellinvest.com pnpm --filter web build

# 3. 检查产物
ls -la apps/web/dist/
# 应该有 index.html + _astro/ 静态资源

# 4. 本地预览
npx serve apps/web/dist/ -p 4321
# 浏览器访问 http://localhost:4321 检查页面
```

**排错清单**:
- 构建失败 → 检查 `pnpm typecheck` 是否通过
- 缺少依赖 → `pnpm install --frozen-lockfile`
- API 地址硬编码 → 搜索 `localhost:3001` 残留

**验收标准**:
- [ ] `pnpm build` 零错误通过
- [ ] `apps/web/dist/` 包含完整静态资源
- [ ] 本地 serve 后页面正常渲染（允许 API 调用失败）

---

### P1-4: 首次部署到 CF Pages

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 部署 |
| 预估 | 0.5h |
| 前置 | P1-1, P1-2, P1-3 |

**操作步骤**:
```bash
cd intellinvest-v3

# 设置环境变量
export CLOUDFLARE_API_TOKEN=your-token
export CLOUDFLARE_ACCOUNT_ID=your-account-id

# 部署
npx wrangler pages deploy apps/web/dist/ --project-name=intellinvest-web
```

**验收标准**:
- [ ] 部署成功，获得 `*.pages.dev` URL
- [ ] 访问 URL 可看到完整页面
- [ ] 静态资源（CSS/JS/字体）加载正常
- [ ] Console 无 CORS 错误（API 暂时不通是预期的）

---

### P1-5: CF Pages 环境变量配置

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 配置 |
| 预估 | 0.5h |
| 前置 | P1-4 |

**操作步骤**:
1. CF Dashboard → Pages → intellinvest-web → Settings → Environment variables
2. **Production** 环境添加:
   - `PUBLIC_API_URL` = `https://api.intellinvest.com` (Phase 2 完成后替换为真实地址)
   - `NODE_VERSION` = `22`
3. **Preview** 环境添加:
   - `PUBLIC_API_URL` = `https://intellinvest-api-staging.fly.dev` (可选)
   - `NODE_VERSION` = `22`

**验收标准**:
- [ ] Production 环境变量已设置
- [ ] Preview 环境变量已设置

---

### P1-6: 验证前端 API 连接机制

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 验证 |
| 预估 | 1h |
| 前置 | P1-4 |

**检查项**:
1. 检查 `<meta name="api-base-url">` 标签在生产构建中输出正确值
2. 检查 `api-client.ts:13` 的 `BASE_URL` 是否读取 `PUBLIC_API_URL`
3. 检查所有硬编码 `http://localhost:3001` 是否在构建时被替换
4. 特别注意 `demov1.1-chat.astro` 中的硬编码 API URL (line 777, 1934)

**修复清单** (如果发现问题):
- `pages/demov1.1-chat.astro:777` — 硬编码 `'http://localhost:3001'`，需改为从 meta 标签读取
- `pages/demov1.1-chat.astro:1934` — 同上
- `lib/auth-guard.ts:8-9` — 使用 `window.__PUBLIC_API_URL`，确认构建时注入

**验收标准**:
- [ ] 所有页面的 `<meta name="api-base-url">` 输出 `PUBLIC_API_URL` 值
- [ ] 无残留硬编码 localhost URL (Demo 页面除外，但最好也修复)
- [ ] 浏览器 Network tab 确认 API 请求指向正确地址

---

### P1-7: CF Pages 自定义域名 (可延后到 Phase 3)

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 配置 |
| 预估 | 0.5h |
| 前置 | P1-4, 域名已购买 |

**操作步骤**:
1. CF Dashboard → Pages → intellinvest-web → Custom domains
2. 添加 `intellinvest.com` (或 `www.intellinvest.com`)
3. CF 自动创建 DNS CNAME 记录
4. 等待 SSL 证书自动签发（通常 < 5 分钟）

**验收标准**:
- [ ] 自定义域名解析到 CF Pages
- [ ] HTTPS 正常工作
- [ ] `www` → 根域名重定向（可选）

---

## Phase 2: Fly.io API 容器部署 (2-3 天)

### P2-1: 注册 Neon PostgreSQL + 创建数据库

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 基础设施 |
| 预估 | 0.5h |
| 前置 | 无 |

**操作步骤**:
1. 访问 [neon.tech](https://neon.tech) → 注册/登录
2. Create Project:
   - Name: `intellinvest`
   - Region: **Asia Pacific (Singapore)** 或 **Hong Kong**（与 Fly.io 同区域）
   - Database: `intellinvest`
3. 复制 Connection string (pooled):
   ```
   postgresql://intellinvest_owner:xxx@ep-xxx.ap-southeast-1.aws.neon.tech/intellinvest?sslmode=require
   ```
4. 注意区分 **pooled** (用于应用) 和 **direct** (用于迁移) 连接串

**验收标准**:
- [ ] Neon 项目已创建
- [ ] 连接字符串已记录（pooled + direct）
- [ ] 区域与 Fly.io hkg 尽量接近

---

### P2-2: 执行数据库迁移

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 数据库 |
| 预估 | 1h |
| 前置 | P2-1 |

**操作步骤**:
```bash
cd intellinvest-v3/packages/domain

# 1. 生成 PG 迁移文件
DB_DRIVER=pg DATABASE_URL="postgresql://...direct连接串" pnpm db:generate

# 2. 检查生成的迁移 SQL
ls drizzle/pg/

# 3. 执行迁移
DB_DRIVER=pg DATABASE_URL="postgresql://...direct连接串" pnpm db:migrate

# 4. 验证表结构
DB_DRIVER=pg DATABASE_URL="postgresql://...direct连接串" pnpm db:studio
```

**排错清单**:
- 连接超时 → 确认用的是 **direct** 连接串（非 pooled）
- SSL 错误 → 连接串需包含 `?sslmode=require`
- 迁移冲突 → 检查 `drizzle/pg/` 目录是否有旧文件

**验收标准**:
- [ ] 迁移 SQL 文件已生成 (`drizzle/pg/*.sql`)
- [ ] 所有表已在 Neon 中创建 (35+ 表)
- [ ] Drizzle Studio 可连接并显示表结构
- [ ] 无报错

---

### P2-3: 注册 Fly.io + 安装 CLI

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 基础设施 |
| 预估 | 0.5h |
| 前置 | 无 (可与 P2-1 并行) |

**操作步骤**:
```bash
# 1. 安装 flyctl
# Windows (PowerShell):
pwsh -Command "iwr https://fly.io/install.ps1 -useb | iex"
# 或 via npm:
npm install -g flyctl

# 2. 登录
fly auth login

# 3. 验证
fly auth whoami
```

**验收标准**:
- [ ] flyctl CLI 已安装
- [ ] `fly auth whoami` 显示正确账号

---

### P2-4: 创建 Fly.io App (不部署)

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 基础设施 |
| 预估 | 0.5h |
| 前置 | P2-3 |

**操作步骤**:
```bash
cd intellinvest-v3

# 创建 app（fly.toml 已存在，会读取配置）
fly launch --no-deploy

# 如果提示覆盖 fly.toml，选择 No
# 确认区域选择 hkg (Hong Kong)
```

**验收标准**:
- [ ] App `intellinvest-api` 已在 Fly.io Dashboard 可见
- [ ] 区域为 hkg
- [ ] `fly.toml` 未被覆盖

---

### P2-5: 配置 Fly.io Secrets

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 配置 |
| 预估 | 0.5h |
| 前置 | P2-1, P2-4 |

**操作步骤**:
```bash
# 数据库（使用 pooled 连接串）
fly secrets set DATABASE_URL="postgresql://...pooled连接串"

# 认证
fly secrets set JWT_SECRET="$(openssl rand -base64 48)"

# AI Providers
fly secrets set ANTHROPIC_API_KEY="sk-ant-..."
fly secrets set OPENAI_API_KEY="sk-..."

# 市场数据
fly secrets set FINNHUB_API_KEY="..."
fly secrets set TWELVE_DATA_API_KEY="..."
fly secrets set FMP_API_KEY="..."

# Broker (Alpaca Paper)
fly secrets set ALPACA_API_KEY="..."
fly secrets set ALPACA_SECRET_KEY="..."
fly secrets set ALPACA_BASE_URL="https://paper-api.alpaca.markets"

# 验证所有 secrets 已设置
fly secrets list
```

**Secret 来源清单**:

| Secret | 获取位置 |
|--------|----------|
| `DATABASE_URL` | Neon Dashboard → Connection Details (pooled) |
| `JWT_SECRET` | 自生成: `openssl rand -base64 48` |
| `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com) → API Keys |
| `OPENAI_API_KEY` | [platform.openai.com](https://platform.openai.com) → API Keys |
| `FINNHUB_API_KEY` | [finnhub.io](https://finnhub.io) → Dashboard |
| `TWELVE_DATA_API_KEY` | [twelvedata.com](https://twelvedata.com) → Account |
| `FMP_API_KEY` | [financialmodelingprep.com](https://financialmodelingprep.com) → Dashboard |
| `ALPACA_API_KEY` | [app.alpaca.markets](https://app.alpaca.markets) → Paper Trading → API Keys |
| `ALPACA_SECRET_KEY` | 同上 |

**验收标准**:
- [ ] `fly secrets list` 显示全部 9+ secrets
- [ ] 所有 key 已验证有效（各平台 Dashboard 检查）

---

### P2-6: Docker 构建验证

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 验证 |
| 预估 | 1h |
| 前置 | P1-3 (构建通过) |

**操作步骤**:
```bash
cd intellinvest-v3

# 1. 本地构建 Docker 镜像
docker build -t intellinvest-api:test .

# 2. 检查镜像大小 (应 < 500MB)
docker image inspect intellinvest-api:test --format='{{.Size}}'

# 3. 本地运行测试
docker run --rm -p 3001:3001 \
  -e NODE_ENV=production \
  -e DB_DRIVER=sqlite \
  -e JWT_SECRET=test-secret-at-least-32-characters-long \
  -e ANTHROPIC_API_KEY=sk-test \
  intellinvest-api:test

# 4. 健康检查
curl http://localhost:3001/v3/health
```

**排错清单**:
- 构建失败 → 检查 `Dockerfile` 多阶段构建的包顺序
- 启动崩溃 → 检查必需环境变量是否都有默认值
- 内存不足 → 检查 pnpm install 阶段是否使用 `--frozen-lockfile`
- 镜像过大 → 检查 `.dockerignore` 是否排除 `node_modules`、`.git`

**验收标准**:
- [ ] Docker 构建成功，镜像 < 500MB
- [ ] 容器启动无崩溃
- [ ] `/v3/health` 返回 200
- [ ] 日志输出正常（pino JSON 格式）

---

### P2-7: 首次部署到 Fly.io

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 部署 |
| 预估 | 1h |
| 前置 | P2-2, P2-4, P2-5, P2-6 |

**操作步骤**:
```bash
cd intellinvest-v3

# 部署（远程构建）
fly deploy --remote-only

# 查看部署状态
fly status

# 查看日志
fly logs

# 健康检查
curl https://intellinvest-api.fly.dev/v3/health
```

**验收标准**:
- [ ] `fly deploy` 成功
- [ ] `fly status` 显示 1 台 running 机器
- [ ] `/v3/health` 返回 `{ ok: true }` + 数据库连接正常
- [ ] 日志无启动错误
- [ ] 迁移自动执行成功 (server.ts:56-68)

---

### P2-8: API 端到端冒烟测试

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 验证 |
| 预估 | 1h |
| 前置 | P2-7 |

**测试清单**:
```bash
BASE=https://intellinvest-api.fly.dev

# 1. 健康检查
curl -s $BASE/v3/health | jq .

# 2. 注册用户
curl -s -X POST $BASE/v3/identity/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Test123456!","name":"Test User"}' | jq .

# 3. 登录
TOKEN=$(curl -s -X POST $BASE/v3/identity/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Test123456!"}' | jq -r '.data.token')

# 4. 获取用户信息
curl -s $BASE/v3/identity/me \
  -H "Authorization: Bearer $TOKEN" | jq .

# 5. 创建策略
curl -s -X POST $BASE/v3/strategies \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Strategy","description":"Testing","risk_level":"moderate"}' | jq .

# 6. 市场数据 (需要 API key 正确)
curl -s $BASE/v3/market/quote?symbol=AAPL \
  -H "Authorization: Bearer $TOKEN" | jq .

# 7. Chat (简单消息)
curl -s -X POST $BASE/v3/chat \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"你好"}' | jq .
```

**验收标准**:
- [ ] 注册 → 登录 → 获取用户信息 全链路通过
- [ ] 策略 CRUD 正常
- [ ] 市场数据返回真实数据 (非 mock)
- [ ] Chat AI 返回有效响应
- [ ] 所有响应符合 envelope 格式 `{ ok, data, error, meta }`

---

## Phase 3: Cloudflare 生态集成 (3-5 天)

### P3-1: 配置 Cloudflare DNS

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 基础设施 |
| 预估 | 1h |
| 前置 | P1-7 (域名), P2-7 (API 上线) |

**操作步骤**:
1. CF Dashboard → DNS → Add record
2. 添加以下记录:

| Type | Name | Target | Proxy |
|------|------|--------|-------|
| CNAME | `@` | `intellinvest-web.pages.dev` | ✅ (橙色) |
| CNAME | `www` | `intellinvest-web.pages.dev` | ✅ (橙色) |
| CNAME | `api` | `intellinvest-api.fly.dev` | ✅ (橙色) |

3. SSL/TLS → Overview → 设为 **Full (strict)**
4. Edge Certificates → Always Use HTTPS: ✅
5. Edge Certificates → Minimum TLS Version: 1.2

**验收标准**:
- [ ] `intellinvest.com` 解析到 CF Pages
- [ ] `api.intellinvest.com` 代理到 Fly.io
- [ ] HTTPS 全链路正常
- [ ] `www.intellinvest.com` 重定向到根域名

---

### P3-2: 更新 CORS 配置

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 开发 |
| 预估 | 1h |
| 前置 | P3-1 |

**修改文件**: `apps/api/src/plugins/cors.ts` (或 plugins/index.ts)

**需要更新的 CORS origin**:
```typescript
// 允许的 origins
const allowedOrigins = [
  'https://intellinvest.com',
  'https://www.intellinvest.com',
  'https://intellinvest-web.pages.dev',
  // Preview deployments (CF Pages 自动生成)
  /^https:\/\/[a-z0-9]+\.intellinvest-web\.pages\.dev$/,
  // Development
  ...(env.NODE_ENV === 'development' ? ['http://localhost:4321'] : []),
];
```

**同时更新**: `fly secrets set` 添加 `CORS_ORIGINS` (如果使用环境变量配置)

**验收标准**:
- [ ] `intellinvest.com` 前端可成功调用 `api.intellinvest.com`
- [ ] 无 CORS 错误
- [ ] `credentials: 'include'` cookie 传递正常
- [ ] CF Pages preview URL 也能正常调用 API

---

### P3-3: 配置 Cloudflare WAF 规则

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 安全 |
| 预估 | 1h |
| 前置 | P3-1 |

**操作步骤**:
1. CF Dashboard → Security → WAF → Custom rules
2. 创建以下规则:

| Rule | Expression | Action |
|------|-----------|--------|
| Block API abuse | `http.request.uri.path contains "/v3/" and rate > 100/min` | Rate Limit |
| Block non-API paths on api subdomain | `http.host eq "api.intellinvest.com" and not http.request.uri.path starts_with "/v3/"` | Block |
| Challenge suspicious auth | `http.request.uri.path contains "/identity/login" and rate > 10/min` | Challenge |

3. CF Dashboard → Security → Bots → 开启 Bot Fight Mode (免费)

**验收标准**:
- [ ] WAF 规则已创建并激活
- [ ] Bot Fight Mode 已开启
- [ ] 正常请求不受影响
- [ ] 测试 rate limit 触发 (可用 `ab` 或 `hey` 工具)

---

### P3-4: 配置 Cache Rules

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 性能 |
| 预估 | 0.5h |
| 前置 | P3-1 |

**操作步骤**:
1. CF Dashboard → Caching → Cache Rules → Create rule
2. 规则:

| Rule | Match | TTL | 说明 |
|------|-------|-----|------|
| Static assets | `URI path contains "/_astro/"` | 30 天 | Astro hashed 静态文件 |
| Fonts | `URI path contains "/fonts/"` | 30 天 | 字体文件 |
| API no-cache | `hostname eq "api.intellinvest.com"` | Bypass | API 不缓存 |

3. CF Dashboard → Speed → Optimization:
   - Auto Minify: HTML ✅, CSS ✅, JS ✅
   - Brotli: ✅
   - Early Hints: ✅

**验收标准**:
- [ ] `/_astro/*` 响应包含 `cf-cache-status: HIT` (第二次请求)
- [ ] API 响应包含 `cf-cache-status: DYNAMIC`
- [ ] 页面加载速度有可测量改善

---

### P3-5: 创建 Cloudflare KV 命名空间

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 基础设施 |
| 预估 | 0.5h |
| 前置 | P1-2 (API Token) |

**操作步骤**:
```bash
# 创建 KV 命名空间
npx wrangler kv namespace create MARKET_CACHE
npx wrangler kv namespace create SESSION_CACHE

# 记录返回的 namespace ID
# 输出类似: { id: "abc123..." }
```

**验收标准**:
- [ ] 两个 KV namespace 已创建
- [ ] namespace ID 已记录

---

### P3-6: 实现 KV 缓存接口适配器

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 开发 |
| 预估 | 4h |
| 前置 | P3-5 |

**新建文件**: `packages/domain/src/cache/kv-cache.ts`

**设计**:
```typescript
// ICache 接口 (已存在或需新建)
interface ICache {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<void>;
}

// Cloudflare KV 实现 (通过 REST API 从 Fly.io 调用)
class CloudflareKVCache implements ICache {
  constructor(
    private accountId: string,
    private namespaceId: string,
    private apiToken: string,
  ) {}
  // 实现 get/set/delete via CF KV REST API
}

// 内存缓存实现 (已存在，作为降级)
class MemoryCache implements ICache { ... }
```

**修改文件**:
- `packages/domain/src/repositories/market-repo.ts` — 注入 ICache
- `apps/api/src/container.ts` — 根据配置选择缓存实现

**验收标准**:
- [ ] `ICache` 接口定义完成
- [ ] `CloudflareKVCache` 通过 REST API 读写 KV
- [ ] 内存降级正常工作
- [ ] 市场数据查询命中缓存时 < 50ms

---

### P3-7: 创建 R2 Bucket (文件存储)

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 基础设施 |
| 预估 | 0.5h |
| 前置 | P1-2 |

**操作步骤**:
```bash
# 创建 R2 bucket
npx wrangler r2 bucket create intellinvest-assets

# 配置公共访问 (可选)
# CF Dashboard → R2 → intellinvest-assets → Settings → Public Access
```

**验收标准**:
- [ ] R2 bucket `intellinvest-assets` 已创建
- [ ] 可通过 API 上传/下载文件

---

### P3-8: CF Pages 环境变量更新为正式域名

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 配置 |
| 预估 | 0.5h |
| 前置 | P3-1, P3-2 |

**操作步骤**:
1. CF Dashboard → Pages → intellinvest-web → Settings → Environment variables
2. 更新 Production:
   - `PUBLIC_API_URL` = `https://api.intellinvest.com` (从 fly.dev 改为自定义域名)
3. 重新部署前端:
```bash
PUBLIC_API_URL=https://api.intellinvest.com pnpm --filter web build
npx wrangler pages deploy apps/web/dist/ --project-name=intellinvest-web
```
4. 验证所有 API 调用指向 `api.intellinvest.com`

**验收标准**:
- [ ] 前端所有 API 请求指向 `https://api.intellinvest.com`
- [ ] 注册/登录/Chat 全链路通过
- [ ] Cookie domain 设置正确（`intellinvest.com`）

---

## Phase 4: CI/CD 自动化 (1-2 天)

### P4-1: 配置 GitHub Repository Secrets

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 配置 |
| 预估 | 0.5h |
| 前置 | P1-2, P2-3 |

**操作步骤**:
1. GitHub → repo → Settings → Secrets and variables → Actions
2. **Secrets** (加密):

| Name | 来源 |
|------|------|
| `CLOUDFLARE_API_TOKEN` | P1-2 生成的 Token |
| `CLOUDFLARE_ACCOUNT_ID` | CF Dashboard → Account ID |
| `FLY_API_TOKEN` | `fly tokens create deploy -x 999999h` |

3. **Variables** (明文):

| Name | Value |
|------|-------|
| `PUBLIC_API_URL` | `https://api.intellinvest.com` |
| `API_HEALTH_URL` | `https://intellinvest-api.fly.dev/v3/health` |
| `WEB_URL` | `https://intellinvest.com` |

**验收标准**:
- [ ] 3 个 Secrets 已设置
- [ ] 3 个 Variables 已设置
- [ ] `FLY_API_TOKEN` 为 deploy scope（非 personal）

---

### P4-2: 验证 deploy.yml 工作流

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 验证 |
| 预估 | 1h |
| 前置 | P4-1 |

**操作步骤**:
1. Push 一个小改动到 `main` 分支
2. GitHub → Actions → 观察 "Deploy" workflow 运行
3. 检查每个 job 的日志:
   - `ci` → 测试通过
   - `deploy-web` → CF Pages 部署成功
   - `deploy-api` → Fly.io 部署成功
   - `verify` → 健康检查通过

**排错清单**:
- CI 失败 → 检查测试/lint/typecheck
- CF Pages 部署失败 → 检查 `CLOUDFLARE_API_TOKEN` 权限
- Fly.io 部署失败 → 检查 `FLY_API_TOKEN`，确认 `fly.toml` 中 app 名正确
- 健康检查失败 → 检查 `API_HEALTH_URL` 是否正确

**验收标准**:
- [ ] 全部 4 个 jobs 绿色通过
- [ ] 部署后网站可正常访问
- [ ] 整个流水线 < 15 分钟

---

### P4-3: 配置 PR Preview 环境

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 配置 |
| 预估 | 1h |
| 前置 | P4-2 |

**操作步骤**:
1. CF Pages 自动为非-main 分支创建 Preview URL
2. 修改 `deploy.yml` 添加 PR comment with preview URL:

```yaml
# 在 deploy-web job 末尾添加
- name: Comment PR with preview URL
  if: github.event_name == 'pull_request'
  uses: actions/github-script@v7
  with:
    script: |
      github.rest.issues.createComment({
        owner: context.repo.owner,
        repo: context.repo.repo,
        issue_number: context.issue.number,
        body: `🚀 Preview: https://${context.sha.slice(0,8)}.intellinvest-web.pages.dev`
      })
```

3. (可选) 创建 Fly.io staging app:
```bash
fly apps create intellinvest-api-staging
```

**验收标准**:
- [ ] PR 创建后自动生成 preview URL
- [ ] Preview URL 可访问
- [ ] PR comment 包含 preview 链接

---

### P4-4: 配置部署通知

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 配置 |
| 预估 | 0.5h |
| 前置 | P4-2 |

**选项 A: GitHub → 邮件** (最简):
- GitHub → Settings → Notifications → Actions → 开启失败通知

**选项 B: GitHub → Slack/Discord Webhook**:
```yaml
# deploy.yml 末尾添加
notify:
  needs: verify
  if: always()
  runs-on: ubuntu-latest
  steps:
    - uses: slackapi/slack-github-action@v2
      with:
        webhook: ${{ secrets.SLACK_WEBHOOK_URL }}
        payload: |
          {"text": "Deploy ${{ needs.verify.result }}: ${{ github.sha }}"}
```

**验收标准**:
- [ ] 部署成功/失败有通知
- [ ] 通知包含关键信息（commit SHA, 状态, 链接）

---

### P4-5: 手动触发部署测试

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 验证 |
| 预估 | 0.5h |
| 前置 | P4-2 |

**操作步骤**:
1. GitHub → Actions → Deploy → Run workflow
2. 选择 target: `web` → 只部署前端
3. 观察只有 `deploy-web` 运行
4. 再次 Run workflow，选择 target: `api`
5. 观察只有 `deploy-api` 运行
6. 再次 Run workflow，选择 target: `all`
7. 观察两个都运行

**验收标准**:
- [ ] `workflow_dispatch` 触发器正常工作
- [ ] target 选择过滤生效
- [ ] 单独部署前端/后端均成功

---

## Phase 5: 后续开发路线 (持续)

### D-01: E2E 测试 — 核心流程覆盖 (Playwright)

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 测试 |
| 预估 | 2 天 |
| 前置 | Phase 2 完成 |
| Sprint | M3 |

**测试场景**:

| # | 场景 | 步骤 | 断言 |
|---|------|------|------|
| 1 | 注册新用户 | 打开 /register → 填表 → 提交 | 重定向到 dashboard |
| 2 | 登录 | 打开 /login → 输入凭据 → 提交 | 看到用户名 |
| 3 | 创建策略 | Dashboard → 新建策略 → 填写 → 提交 | 策略列表显示新项 |
| 4 | 生成任务 | 策略详情 → 生成任务 | 任务列表非空 |
| 5 | Chat 对话 | 打开 Chat → 发送消息 → 等待回复 | AI 响应出现 |
| 6 | 查看市场 | 打开 Market → 搜索 AAPL | 显示股票数据 |
| 7 | 注销 | 点击退出 | 重定向到 /login |

**文件**: `apps/web/tests/e2e/*.spec.ts`

**验收标准**:
- [ ] 7 个 E2E 场景全部通过
- [ ] CI 中 Playwright job 绿色
- [ ] 截图存档用于回归对比

---

### D-02: 错误监控接入 (Sentry)

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 可观测性 |
| 预估 | 1 天 |
| 前置 | Phase 2 完成 |
| Sprint | M3 |

**前端**:
```bash
cd apps/web
pnpm add @sentry/astro
```
- 配置 `astro.config.mjs` 添加 Sentry 集成
- 设置 `SENTRY_DSN` 环境变量

**后端**:
```bash
cd apps/api
pnpm add @sentry/node
```
- 在 `server.ts` 初始化 Sentry
- 在 Fastify `onError` hook 捕获异常

**验收标准**:
- [ ] 前端 JS 错误自动上报 Sentry
- [ ] 后端未捕获异常自动上报
- [ ] Sentry Dashboard 可查看错误详情 + 堆栈

---

### D-03: 性能基线建立

| 字段 | 值 |
|------|------|
| 优先级 | P0 |
| 类型 | 性能 |
| 预估 | 1 天 |
| 前置 | Phase 1+2 完成 |
| Sprint | M3 |

**前端 Lighthouse**:
- 使用 CI 中的 `lighthouse` job (已存在)
- 目标: Performance > 90, A11y > 90, BP = 100

**后端 API 基准**:
```bash
# 使用 autocannon 或 hey
hey -n 1000 -c 10 https://api.intellinvest.com/v3/health
hey -n 100 -c 5 -H "Authorization: Bearer $TOKEN" https://api.intellinvest.com/v3/market/quote?symbol=AAPL
```
- 目标: P95 < 500ms, P99 < 1000ms

**验收标准**:
- [ ] Lighthouse 分数满足目标
- [ ] API P95 延迟记录并达标
- [ ] 基准数据记录为后续对比基线

---

### D-04: 健康检查 + 告警

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 运维 |
| 预估 | 0.5 天 |
| 前置 | Phase 2 完成 |
| Sprint | M3 |

**选项** (任选一):
1. **UptimeRobot** (免费 50 monitors): 监控 `api.intellinvest.com/v3/health` + `intellinvest.com`
2. **CF Health Checks**: CF Dashboard → Traffic → Health Checks

**配置**:
- 检查间隔: 5 分钟
- 告警渠道: 邮件 (最简) 或 Slack webhook
- 告警条件: 2 次连续失败

**验收标准**:
- [ ] 前端 + API 健康检查已配置
- [ ] 手动停止 API → 收到告警
- [ ] 恢复后收到恢复通知

---

### D-05: PWA 支持

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 功能 |
| 预估 | 1 天 |
| Sprint | M4 |

**新建文件**:
- `apps/web/public/manifest.json` — PWA manifest
- `apps/web/public/sw.js` — Service Worker (缓存策略)
- `apps/web/public/icons/` — 192px + 512px 图标

**修改文件**:
- `BaseLayout.astro` / `ProdLayout.astro` — 添加 `<link rel="manifest">`

**验收标准**:
- [ ] Chrome DevTools → Application → Manifest 检测通过
- [ ] 可 "Add to Home Screen"
- [ ] 离线时显示缓存页面

---

### D-06: 实时市场数据推送

| 字段 | 值 |
|------|------|
| 优先级 | P1 |
| 类型 | 功能 |
| 预估 | 2 天 |
| Sprint | M5 |

**方案**: SSE (与 Chat streaming 复用基础设施)

**新端点**: `GET /v3/market/stream?symbols=AAPL,GOOGL`

**实现**:
- 后端: Finnhub WebSocket → 聚合 → SSE 推送
- 前端: `EventSource` 消费 → nanostores 更新

**验收标准**:
- [ ] Market 页面实时更新价格
- [ ] 断线自动重连
- [ ] 支持多 symbol 订阅

---

### D-07: 社区模块上线

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 功能 |
| 预估 | 1 天 |
| Sprint | M5 |

**操作**:
- 将 `FF_COMMUNITY_ENABLED` 设为 `true`
- `fly secrets set FF_COMMUNITY_ENABLED=true`
- 验证 7 个社区端点工作正常
- 前端社区页面连接真实 API

**验收标准**:
- [ ] 社区帖子 CRUD 正常
- [ ] 社区事件推送正常
- [ ] 前端页面展示社区内容

---

### D-08: OAuth 社交登录

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 功能 |
| 预估 | 2 天 |
| Sprint | M5 |

**方案**: Google + GitHub OAuth 2.0

**新端点**:
- `GET /v3/identity/oauth/google` → 重定向到 Google
- `GET /v3/identity/oauth/google/callback` → 处理回调
- `GET /v3/identity/oauth/github` → 同上

**新表** (如果需要):
- `oauth_accounts` (user_id, provider, provider_user_id, access_token)

**验收标准**:
- [ ] Google 登录 → 自动创建/关联账号
- [ ] GitHub 登录 → 同上
- [ ] 已有账号可关联 OAuth provider

---

### D-09: 热路径迁移到 Workers (架构演进)

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 架构 |
| 预估 | 3 天 |
| Sprint | M6 |

**目标**: 将高频只读端点迁移到 CF Workers，减轻 Fly.io 负载

**候选端点**:
- `GET /v3/market/quote` → Worker + KV 缓存
- `GET /v3/market/quotes` → Worker + KV 缓存
- `GET /v3/health` → Worker (直接返回)

**框架**: Hono (Workers 原生，API 兼容)

**新项目**: `apps/edge-api/` (Hono + wrangler)

**验收标准**:
- [ ] 迁移的端点响应 < 50ms (边缘缓存命中)
- [ ] API 兼容性保持（相同 envelope 格式）
- [ ] 回退到 Fly.io 时无感知

---

### D-10: CF Queues 生产化

| 字段 | 值 |
|------|------|
| 优先级 | P2 |
| 类型 | 架构 |
| 预估 | 2 天 |
| Sprint | M6 |

**目标**: 替代内存任务队列，实现持久化异步任务

**操作**:
```bash
npx wrangler queues create task-generation
npx wrangler queues create ai-task
```

**修改**:
- `packages/streaming/src/stream-bus.ts` — 添加 CF Queues driver
- `apps/api/src/container.ts` — 根据 `STREAM_BUS_DRIVER=cloudflare-queues` 选择

**验收标准**:
- [ ] 异步任务通过 CF Queues 执行
- [ ] 任务失败自动重试 (3 次)
- [ ] Dead letter queue 处理

---

### D-11: Edge AI 推理

| 字段 | 值 |
|------|------|
| 优先级 | P3 |
| 类型 | 架构 |
| 预估 | 2 天 |
| Sprint | M6 |

**目标**: 将轻量 AI 任务（意图分类、情感分析）迁移到 Workers AI

**候选任务**:
- Chat intent classification (27 intents) — 目前用 regex + AI fallback
- Chat emotion detection — 简单分类任务

**框架**: CF Workers AI (Llama 3.1, Mistral)

**优势**:
- 延迟 < 100ms (边缘推理)
- 无需 API key
- 按使用计费（免费层 10K requests/天）

**验收标准**:
- [ ] 意图分类延迟 < 100ms
- [ ] 准确率 ≥ 当前 regex 方案
- [ ] 降级到 OpenAI 时无感知

---

## 附录: Ticket 状态跟踪模板

```
| Ticket | 状态 | 完成日期 | 备注 |
|--------|------|----------|------|
| P1-1   | 🔲   |          |      |
| P1-2   | 🔲   |          |      |
| ...    |      |          |      |
```

状态图例: 🔲 未开始 | ⚠️ 进行中 | ✅ 完成 | ❌ 阻塞
