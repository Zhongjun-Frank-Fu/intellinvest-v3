# CC-04: Sync Protocols

> **关联文档**: [Charter §14.3](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [CC-10 Error Retry](cc-error-retry-idempotency.md) · [M-06 Market Intelligence](../modules/module-market-intelligence.md) · [M-09 Connector Hub](../modules/module-connector-hub.md)

> 本文档定义模块间同步通信的协议规范，包括调用约定、超时、重试、序列化与依赖管理。

---

## 1. 通信方式分类

### 1.1 同进程内直接调用

| 特性       | 规范                                           |
| ---------- | ---------------------------------------------- |
| 适用场景   | API 层内模块间调用（同一 Fastify 进程）        |
| 接口形式   | TypeScript typed interface（Service 抽象层）   |
| 序列化     | 无需序列化，直接传递 typed object              |
| 错误处理   | 抛出 typed error，调用方 catch                 |
| trace_id   | 通过 AsyncLocalStorage 传播                    |
| 超时       | 无需（同进程）                                 |

```typescript
// 示例：Task Module 调用 Strategy Module
interface IStrategyService {
  getStrategyVersion(id: string): Promise<StrategyVersion>;
}

// Task Module 中使用
const version = await strategyService.getStrategyVersion(versionId);
```

### 1.2 HTTP API 调用（Web → API）

| 特性       | 规范                                           |
| ---------- | ---------------------------------------------- |
| 适用场景   | 前端 → 后端 API                                |
| 协议       | HTTPS REST                                     |
| 序列化     | JSON（typed via shared schemas）               |
| 认证       | JWT Bearer token (httpOnly cookie)；详见 M-02 §13 JWT Lifecycle（15min access / 7d refresh / rotation） |
| 错误处理   | API Error Envelope（见 §3）                    |
| trace_id   | 请求头 `X-Trace-Id`                            |
| 超时       | 客户端 15s 默认（见 §1.4 长时操作例外）        |

### 1.4 长时操作通信模式

> AI 生成类端点（strategy.generate、report.generate 等）的端到端耗时可达 15-30s，超出 §1.2 的 15s 默认超时。这些端点必须采用以下模式之一：

| 模式 | 适用场景 | 说明 |
|------|----------|------|
| **SSE Streaming** | Chat 响应、策略生成 | 实时流式返回 chunk，客户端逐步渲染 |
| **Async Job + Polling** | 报告生成 | POST 返回 job_id → 客户端轮询状态 → 就绪后获取结果 |

**SSE Streaming 端点**：

```
POST /api/ai/stream
  → Content-Type: text/event-stream
  → 客户端超时：60s（覆盖默认 15s）
  → 心跳：每 10s 发送 keepalive event
```

**Async Job 端点**（报告生成）：

```
POST /api/reports/generate
  → 立即返回 { report_id, status: "generating" }
  → 客户端使用标准 15s 超时

GET /api/reports/{id}/status
  → { status: "generating" | "ready" | "failed", progress?: number }
  → 客户端轮询间隔：3s

GET /api/reports/{id}
  → 完整报告内容（status = ready 时）
```

### 1.5 认证流程跨文档引用

> Auth lifecycle 由 Identity & Access Module (M-02) 单独管理，不需要独立 CC 文档。以下为关键引用：

| 流程 | 权威来源 | 说明 |
|------|----------|------|
| JWT 签发/刷新/轮换/撤销 | M-02 §13 | 15min access + 7d refresh + rotation |
| Cookie 安全属性 | M-02 §13.5 | httpOnly, Secure, SameSite, path 限制 |
| Token DB 模型 | M-02 §13.6 | refresh_token 表结构 |
| 密码重置流程 | M-02 §13.6 | 30min TTL reset token |
| 授权 middleware | M-02 §12.4 | 三层检查（认证 → 角色 → 所有权） |
| 错误码 | CC-10 §1.3 E1xxx | E1001-E1013 |

### 1.3 HTTP 外部 API 调用（API → External）

| 特性       | 规范                                           |
| ---------- | ---------------------------------------------- |
| 适用场景   | Connector Hub → Broker / Market / LLM API      |
| 协议       | HTTPS                                          |
| 序列化     | JSON                                           |
| 认证       | API Key / OAuth2（per provider）               |
| 错误处理   | Provider Adapter 统一转换为内部 error          |
| trace_id   | 请求头传播（如 provider 支持）                 |
| 超时       | 见 §2 超时矩阵                                |

---

## 2. 超时与重试矩阵

### 2.1 内部模块间调用

| 调用场景                         | 超时   | 重试   | 说明                     |
| -------------------------------- | ------ | ------ | ------------------------ |
| Module → Module (query)          | 无     | 无     | 同进程，不会超时         |
| Module → AI Orchestrator         | 60s    | 内置   | AI 层自行管理重试        |
| Module → Connector Hub           | 30s    | 无     | Connector Hub 自行管理   |

### 2.2 外部 API 调用

> **SSOT 说明（MOD-105）**：本表定义外部 API 的**超时参数**（连接超时、读取超时）。重试次数、退避算法、重试条件判断的权威定义在 [CC-10 §2](cc-error-retry-idempotency.md)。两者协同：CC-04 管超时，CC-10 管重试。如有矛盾，以 CC-10 为准。

| 外部系统       | 连接超时 | 读取超时 | 最大重试 | 退避策略          |
| -------------- | -------- | -------- | -------- | ----------------- |
| LLM API        | 5s       | 30s      | 2        | 固定 2s 间隔      |
| Broker API     | 3s       | 10s      | 3        | 指数退避 1s/2s/4s |
| Market Data API| 3s       | 5s       | 2        | 指数退避 1s/2s    |
| News API       | 3s       | 5s       | 1        | 无退避            |
| Messaging API  | 3s       | 10s      | 2        | 指数退避 1s/2s    |

### 2.3 重试条件

| 条件                     | 是否重试 | 说明                     |
| ------------------------ | -------- | ------------------------ |
| 网络错误 (ECONNRESET)    | 是       | 暂时性错误               |
| HTTP 408 (Timeout)       | 是       | 超时可重试               |
| HTTP 429 (Rate Limited)  | 是       | 等待 Retry-After 后重试  |
| HTTP 500 (Server Error)  | 是       | 服务端暂时错误           |
| HTTP 502/503             | 是       | 上游暂时不可用           |
| HTTP 400 (Bad Request)   | 否       | 客户端错误，重试无意义   |
| HTTP 401 (Unauthorized)  | 否       | 需要重新认证             |
| HTTP 403 (Forbidden)     | 否       | 权限不足                 |
| HTTP 404 (Not Found)     | 否       | 资源不存在               |
| HTTP 422 (Validation)    | 否       | 输入错误                 |

---

## 3. 错误信封（Error Envelope）

### 3.1 API Error Response

```typescript
interface APIErrorResponse {
  success: false;
  error: {
    code: string;           // e.g. "E3010"
    message: string;        // 人类可读错误描述
    details?: Record<string, unknown>;  // 校验错误详情等
  };
  meta: {
    trace_id: string;
    timestamp: string;
  };
}
```

### 3.2 错误码分类与 HTTP 状态码映射

| 错误码前缀 | 类别       | HTTP 状态码 | 示例               |
| ---------- | ---------- | ----------- | ------------------ |
| E1xxx      | 认证/授权  | 401/403     | E1001 (invalid token) |
| E2xxx      | 输入校验   | 422         | E2050 (schema violation) |
| E3xxx      | 业务规则   | 409/422     | E3020 (intent expired) |
| E4xxx      | 外部依赖   | 502/503     | E4030 (market API timeout) |
| E5xxx      | AI 平台    | 500/503     | E5801 (use_case not found) |
| E9xxx      | 内部错误   | 500         | E9001 (audit write failed) |

---

## 4. 序列化规范

### 4.1 JSON 规范

| 规则                         | 说明                           |
| ---------------------------- | ------------------------------ |
| 字段命名                     | snake_case                     |
| 日期格式                     | ISO 8601（见 §4.3 时区规则） |
| UUID 格式                    | UUID v7（时间排序）            |
| Decimal 精度                 | string 表示（见 §4.4 金融精度规则） |
| null 值                      | 显式 null，不省略字段          |
| 枚举值                       | lowercase_snake_case           |
| 数组空值                     | 空数组 `[]`，不用 null         |

### 4.2 API 响应信封

```typescript
// 成功响应
interface APISuccessResponse<T> {
  success: true;
  data: T;
  meta: {
    trace_id: string;
    timestamp: string;
    pagination?: {
      total: number;
      page: number;
      page_size: number;
    };
  };
}
```

### 4.3 ISO 8601 时区标准化

| 字段类型 | 格式 | 示例 | 说明 |
|----------|------|------|------|
| datetime（时刻） | 必须带时区偏移 | `2026-03-13T10:30:00+08:00` | 服务端存储 UTC，响应带原始偏移 |
| datetime（UTC） | `Z` 后缀 | `2026-03-13T02:30:00Z` | 系统内部事件、AuditEvent |
| date-only（日期） | 无时区 | `2026-03-13` | `due_date`、`start_date` 等业务日期 |
| timestamp（创建/更新） | UTC + `Z` | `2026-03-13T02:30:00.000Z` | `created_at`、`updated_at` |

**规则**：
- API 请求中的 datetime 字段**必须**带时区偏移（缺失返回 400 + `E1031`）
- API 响应中的 datetime 字段统一使用 UTC（`Z` 后缀）
- 前端负责 UTC → 用户本地时区的转换
- date-only 字段不附带时区信息（避免跨时区日期漂移）

### 4.4 ISO 4217 金融数据精度规范

| 数据类型 | 表示方式 | 精度规则 | 示例 |
|----------|---------|---------|------|
| 货币金额（法币） | string | 小数点后 2 位 | `"1234.56"` |
| 货币金额（加密） | string | 小数点后 8 位 | `"0.00123456"` |
| 百分比 | string | 小数点后 4 位 | `"12.3456"` |
| 资产价格 | string | 由资产类型决定 | `"156.78"` (股票) / `"0.00005432"` (加密) |
| 份额/数量 | string | 小数点后 6 位 | `"100.123456"` |

**货币代码规则**（ISO 4217）：
- 所有金额字段必须关联 `currency` 字段（3 字母代码：`USD`, `CNY`, `BTC` 等）
- 金额 + 货币始终成对出现：`{ amount: "1234.56", currency: "USD" }`
- 禁止使用浮点数（float/double）表示金融数值——统一使用 string
- 计算在服务端使用 `Decimal` 库（如 `decimal.js`），前端仅展示

---

## 5. 依赖调用链规则

### 5.1 调用深度限制

| 规则                               | 约束                           |
| ---------------------------------- | ------------------------------ |
| 最大同步调用链深度                 | 3 层（A→B→C）                  |
| 禁止循环依赖                       | 模块 A 调用 B，B 不可回调 A   |
| AI Orchestrator 是终端节点         | 仅向外部 LLM 调用，不回调业务 |

### 5.2 调用链示例

```
合法：
  Web → Portfolio Module → Market Intelligence (getAssetQuote)
  Web → Task Module → Strategy Module (getStrategyVersion)
  Web → Reporting Module → AI Orchestrator → LLM API

非法：
  Strategy Module → Task Module → Strategy Module (循环)
  Market Intelligence → Reporting Module (反向依赖)
```

### 5.3 依赖方向约束

```
┌───────────────────────────────────────────────────────┐
│                  只允许向下调用                         │
│                                                       │
│  Web Experience (消费层)                               │
│        ↓                                              │
│  Business Modules (Strategy, Task, Portfolio, ...)    │
│        ↓                                              │
│  Platform Modules (AI Orchestrator, Connector Hub)    │
│        ↓                                              │
│  Infrastructure (Database, External APIs)             │
│                                                       │
│  例外：Audit & Ops 接受所有模块的写入（反向 fire-and-forget）│
└───────────────────────────────────────────────────────┘
```

---

## 6. trace_id 传播规则

### 6.1 生命周期

| 阶段                   | trace_id 来源                        |
| ---------------------- | ------------------------------------ |
| HTTP 请求入口          | 从 `X-Trace-Id` header 读取或生成新  |
| 模块间调用             | 通过 AsyncLocalStorage 传播          |
| AI Orchestrator 调用   | 从 AIRequest.trace_meta.trace_id 传入 |
| 外部 API 调用          | 写入请求 header（如支持）            |
| AuditEvent 写入        | 从当前 context 读取                  |
| 事件 payload           | 写入 DomainEvent.trace_id            |

### 6.2 trace_id 格式

```
UUID v7（时间排序，含毫秒精度）
示例：019538a4-7e5c-7000-8000-abcdef123456
```

---

## 7. 缓存策略

### 7.1 服务端缓存

| 缓存层       | 实现                 | 适用场景                     |
| ------------ | -------------------- | ---------------------------- |
| 内存缓存     | LRU Map              | 模块内热数据（PromptSpec 等）|
| 查询缓存     | per-request cache    | 同一请求中重复查询去重       |

### 7.2 客户端缓存

| 缓存策略     | 适用场景                 | TTL               |
| ------------ | ------------------------ | ------------------ |
| 无缓存       | PendingApprovals, DailyTask | -               |
| 短 TTL       | Portfolio, Strategy      | 30s - 5min         |
| 长 TTL       | Report (immutable), AI Run | 24h+             |
| 不可变       | ReportVersion, StrategyVersion | 永久 (version-keyed) |

### 7.3 缓存失效规则

| 触发条件                     | 失效操作                       |
| ---------------------------- | ------------------------------ |
| 用户写操作成功               | 失效相关 query 缓存            |
| 收到相关 domain event        | 失效对应 read model 缓存       |
| TTL 过期                     | 自动失效                       |

> 详细缓存实现方案（KV 选型、key 规范、TTL 矩阵）见 ADR-005。

---

## 8. Security Headers

> **覆盖 QAR Gap**: G-03-02

所有 API 响应必须包含以下安全 headers。在 Fastify `onSend` hook 中统一注入。

### 8.1 Header 清单

| Header | 值 | 说明 |
|--------|-----|------|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` | 强制 HTTPS |
| `X-Content-Type-Options` | `nosniff` | 防止 MIME 类型嗅探 |
| `X-Frame-Options` | `DENY` | 禁止 iframe 嵌入（防 clickjacking） |
| `X-XSS-Protection` | `0` | 禁用旧版浏览器 XSS 过滤器（依赖 CSP） |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | 限制 Referer 泄露 |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | 禁用不需要的 API |
| `Content-Security-Policy` | 见 §8.2 | XSS 防护核心 |

### 8.2 Content Security Policy

```
default-src 'self';
script-src 'self' 'wasm-unsafe-eval';
style-src 'self' 'nonce-{random}';
img-src 'self' data: https:;
font-src 'self';
connect-src 'self' https://api.intellinvest.dev wss://api.intellinvest.dev;
frame-src 'none';
object-src 'none';
base-uri 'self';
form-action 'self';
upgrade-insecure-requests;
```

**说明：**
- `'wasm-unsafe-eval'`：为 Astro 构建产物可能需要的 wasm 评估
- **Style nonce**：使用 per-request `nonce-{random}` 替代 `'unsafe-inline'`（消除内联样式 XSS 风险）
- `connect-src`：限制 API 连接白名单
- `frame-src 'none'`：配合 X-Frame-Options

**Style Nonce 实现**：
```typescript
// 每个请求生成 16 字节随机 nonce
const nonce = crypto.randomBytes(16).toString('base64');
// 注入到 CSP header: style-src 'self' 'nonce-{nonce}'
// 注入到 HTML: <style nonce="{nonce}">
// Astro 集成: defineMiddleware() 在 SSR 中注入 nonce
```

> **降级策略**：如 nonce 注入在 Astro SSG 页面不可行（纯静态页无 middleware），该页面可临时使用 `'unsafe-inline'`，但必须在 CSP report-uri 监控违规事件。M6 完全消除 `unsafe-inline`。

### 8.3 Fastify 实现

```typescript
// packages/api/src/plugins/security-headers.ts
import fp from 'fastify-plugin';

export default fp(async (app) => {
  app.addHook('onSend', async (request, reply) => {
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('X-XSS-Protection', '0');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // CSP 在生产环境启用，开发环境宽松
    if (process.env.NODE_ENV === 'production') {
      reply.header('Content-Security-Policy', CSP_POLICY);
    }
  });
});
```

### 8.4 OAuth2/OIDC 联合认证协议

v3 使用自建 JWT 认证（M-02）。以下定义外部 IdP（Google/GitHub）联合登录的协议规范，供 M3+ 引入社交登录时使用。

#### 8.4.1 授权码流程（Authorization Code + PKCE）

```
1. 前端生成 code_verifier + code_challenge (S256)
2. 重定向到 IdP: /authorize?response_type=code&client_id=...&code_challenge=...&redirect_uri=...
3. 用户授权后 IdP 回调: /api/v3/auth/oauth/callback?code=...&state=...
4. 服务端用 code + code_verifier 换取 access_token + id_token
5. 验证 id_token（签名 + iss + aud + exp + nonce）
6. 查找或创建本地用户 → 签发内部 JWT
```

#### 8.4.2 Token 管理

| 行为 | 规则 |
|------|------|
| access_token 存储 | httpOnly + Secure + SameSite=Strict cookie |
| refresh_token 存储 | httpOnly + Secure + SameSite=Strict cookie（独立域） |
| Token 轮换 | 每次 refresh 同时轮换 refresh_token（检测重用 → 全部撤销） |
| IdP token | 仅在 OAuth callback 时使用，不持久化到客户端 |

#### 8.4.3 外部 IdP 注册

| 字段 | 说明 |
|------|------|
| `provider_name` | `google`, `github` |
| `client_id` | 存储在 env（非 Secrets） |
| `client_secret` | 存储在 Cloudflare Secrets |
| `discovery_url` | `https://accounts.google.com/.well-known/openid-configuration` |
| `scopes` | `openid email profile` |

> **v3 立场**：M1-M2 仅 email/password 登录。M3+ 引入 Google OAuth；M5+ 评估 GitHub/Apple。协议预定义以确保 M-02 Identity 模块的接口预留 OAuth 回调路由。

#### 8.4.4 OAuth 安全加固

| 安全措施 | 规则 | 说明 |
|----------|------|------|
| PKCE 强制 | **必须**使用 S256 code_challenge | 防止授权码拦截（MITM）|
| State 参数 | 随机 32 字节 hex + 服务端 session 绑定 | 防 CSRF；验证后立即销毁 |
| Nonce 验证 | id_token 中 nonce 必须匹配请求时存储值 | 防重放攻击 |
| Redirect URI 白名单 | 仅允许预注册的 redirect_uri | 拒绝 open redirect |
| Token 端点认证 | 使用 `client_secret_post`（不使用 Basic Auth） | Cloudflare 环境下更可靠 |
| IdP 响应超时 | 10s 连接 + 15s 读取 | 防止 IdP 卡住阻塞用户 |

### 8.5 CORS 策略

| 配置项 | 值 | 说明 |
|--------|-----|------|
| `Access-Control-Allow-Origin` | **白名单**：`https://intellinvest.dev`, `https://app.intellinvest.dev` | 不使用 `*` 通配符 |
| `Access-Control-Allow-Methods` | `GET, POST, PUT, PATCH, DELETE, OPTIONS` | 仅允许必要方法 |
| `Access-Control-Allow-Headers` | `Content-Type, Authorization, X-Trace-Id, X-Idempotency-Key` | 显式列出允许的自定义 header |
| `Access-Control-Allow-Credentials` | `true` | 需要携带 cookie（JWT） |
| `Access-Control-Max-Age` | `86400` (24h) | 减少预检请求频率 |
| `Access-Control-Expose-Headers` | `X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-Trace-Id` | 客户端可读的响应 header |

**规则**：
- 开发环境额外允许 `http://localhost:*`
- 不在白名单中的 Origin：不返回 CORS header（浏览器自动拒绝）
- Preflight (`OPTIONS`) 返回 204 No Content + CORS headers

**Fastify 实现**：
```typescript
import cors from '@fastify/cors';

app.register(cors, {
  origin: (origin, cb) => {
    const allowed = ['https://intellinvest.dev', 'https://app.intellinvest.dev'];
    if (process.env.NODE_ENV === 'development') allowed.push(/^http:\/\/localhost:\d+$/);
    if (!origin || allowed.some(a => a instanceof RegExp ? a.test(origin) : a === origin)) {
      cb(null, true);
    } else {
      cb(new Error('Not allowed by CORS'), false);
    }
  },
  credentials: true,
  maxAge: 86400,
});
```

### 8.6 TLS 与传输安全

| 规则 | 说明 |
|------|------|
| 最低 TLS 版本 | **TLS 1.2**（Cloudflare 边缘层强制） |
| 推荐 TLS 版本 | TLS 1.3（启用 0-RTT 除敏感操作外） |
| 证书管理 | Cloudflare 自动管理 SSL 证书（Let's Encrypt / Cloudflare CA） |
| HSTS | 已在 §8.1 定义（`max-age=31536000; includeSubDomains; preload`） |
| 内部通信 | API → External Provider API 必须 HTTPS；拒绝 HTTP 降级 |
| 证书固定 | 不使用（Cloudflare 代理场景下不适用） |
| 0-RTT 限制 | POST/PUT/DELETE 请求禁用 TLS 0-RTT（防重放） |

---

## 9. Structured Logging Standard

> **覆盖 QAR Gap**: G-08-01

### 9.1 日志格式

所有模块统一使用 **JSON 结构化日志**，便于机器解析和集中收集。

```json
{
  "timestamp": "2026-03-12T10:30:45.123Z",
  "level": "info",
  "module": "strategy",
  "trace_id": "019538a4-7e5c-7000-8000-abcdef123456",
  "user_id": "user-abc-123",
  "message": "Strategy generation completed",
  "context": {
    "strategy_id": "strat-xyz-789",
    "version_number": 3,
    "latency_ms": 12500
  },
  "error": null
}
```

### 9.2 字段规范

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `timestamp` | string (ISO 8601) | ✅ | UTC 时间，毫秒精度 |
| `level` | enum | ✅ | `debug` / `info` / `warn` / `error` / `fatal` |
| `module` | string | ✅ | 模块名（identity, strategy, task, portfolio, ai, market, report, connector, community, audit） |
| `trace_id` | string (UUID) | ✅ | 从 AsyncLocalStorage 获取 |
| `user_id` | string \| null | ⬜ | 当前请求用户（系统任务为 null） |
| `message` | string | ✅ | 人类可读描述，不含变量（变量放 context） |
| `context` | object | ⬜ | 结构化上下文数据 |
| `error` | object \| null | ⬜ | 错误详情（仅 error/fatal 级别） |
| `error.code` | string | ⬜ | 内部错误码 (E1001 等) |
| `error.stack` | string | ⬜ | 仅 development 环境输出 |

### 9.3 日志级别使用规范

| 级别 | 使用场景 | 生产环境默认 |
|------|----------|------------|
| `debug` | 开发调试信息 | ❌ 不输出 |
| `info` | 业务操作完成、请求处理 | ✅ |
| `warn` | 可恢复的异常、降级、重试 | ✅ |
| `error` | 不可恢复错误、外部依赖失败 | ✅ |
| `fatal` | 进程级错误、启动失败 | ✅ |

### 9.4 Logger 实现

```typescript
// packages/logger/src/logger.ts
import pino from 'pino';
import { getTraceId, getUserId } from './async-context';

export function createLogger(module: string) {
  const base = pino({
    level: process.env.LOG_LEVEL || 'info',
    formatters: {
      level: (label) => ({ level: label }),
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });

  return {
    info: (message: string, context?: Record<string, unknown>) =>
      base.info({ module, trace_id: getTraceId(), user_id: getUserId(), context }, message),
    warn: (message: string, context?: Record<string, unknown>) =>
      base.warn({ module, trace_id: getTraceId(), user_id: getUserId(), context }, message),
    error: (message: string, error?: Error, context?: Record<string, unknown>) =>
      base.error({ module, trace_id: getTraceId(), user_id: getUserId(), context,
        error: error ? { code: (error as any).code, message: error.message, stack: process.env.NODE_ENV === 'development' ? error.stack : undefined } : null
      }, message),
  };
}
```

### 9.5 禁止事项与日志脱敏

- ❌ 不输出敏感信息（password, token, credentials）
- ❌ 不在日志中包含完整请求 body（schema 校验错误可记录 field path）
- ❌ 不使用 `console.log`（统一使用 `createLogger`）

**日志脱敏规则**（强制执行）：

| 字段类型 | 脱敏方式 | 示例 |
|----------|---------|------|
| `password` / `secret` / `token` | 完全屏蔽 `"[REDACTED]"` | `"password": "[REDACTED]"` |
| `email` | 保留域名 `"***@domain.com"` | `"email": "***@gmail.com"` |
| `ip_address` | 保留前两段 `"203.0.***.**"` | 内部日志可保留完整 IP（安全审计用） |
| `api_key` / `credential` | 首尾各 4 字符 `"abcd...wxyz"` | — |
| JWT payload | 仅记录 `sub`, `exp`, `iat` | 不记录 role 或自定义 claims |
| 金融数据（`amount`/`price`） | 正常记录（非 PII） | 但错误响应中必须 mask（见 CC-10 §4.2） |
| 请求/响应 body | 不记录完整 body；仅记录 content_length | 错误时可记录 field path |

**实现**：`createLogger` 内置 `pino.redact` 配置：
```typescript
const base = pino({
  redact: {
    paths: ['password', 'token', 'secret', 'api_key', 'credential', '*.password', '*.token', '*.secret'],
    censor: '[REDACTED]',
  },
});
```

---

## 10. Rate Limiting

> **覆盖 QAR Gap**: G-01-03

### 10.1 策略矩阵

| 维度 | 限额 | 窗口 | 适用端点 |
|------|------|------|----------|
| **per-IP** | 100 req | 1 min | 所有公开端点（login, register） |
| **per-IP (auth)** | 5 req | 1 min | POST /api/auth/login |
| **per-user** | 300 req | 1 min | 所有已认证端点 |
| **per-user (AI)** | 10 req | 1 min | AI 生成类端点 |
| **per-user (write)** | 60 req | 1 min | 所有写操作（POST/PUT/DELETE） |

### 10.2 响应格式

超限时返回 HTTP 429：

```json
{
  "success": false,
  "error": {
    "code": "E1020",
    "message": "Rate limit exceeded. Try again in 45 seconds.",
    "details": {
      "limit": 100,
      "window_seconds": 60,
      "retry_after": 45
    }
  },
  "meta": {
    "trace_id": "...",
    "timestamp": "..."
  }
}
```

**响应 Headers：**

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1710200045
Retry-After: 45
```

**Header 规范说明**（遵循 IETF draft-ietf-httpapi-ratelimit-headers）：

| Header | 类型 | 说明 |
|--------|------|------|
| `X-RateLimit-Limit` | integer | 当前窗口的请求配额上限 |
| `X-RateLimit-Remaining` | integer | 当前窗口剩余配额（≥ 0） |
| `X-RateLimit-Reset` | integer (Unix timestamp) | 窗口重置的 UTC 时间戳（秒） |
| `Retry-After` | integer (seconds) | 仅 429 响应包含；距重置的秒数 |

**所有已认证响应**（非仅 429）均返回 `X-RateLimit-*` 三个 header，便于客户端主动限流。

### 10.3 实现方案

| 环境 | 存储后端 | 说明 |
|------|----------|------|
| 生产 | **Cloudflare KV** (RATE_LIMIT namespace) | 边缘层限流，最早拦截 |
| 本地 | **内存 Map** | 开发不受限 |

**Key 格式：**

```
rl:{dimension}:{identifier}:{window}

示例：
  rl:ip:203.0.113.5:2026031210        # per-IP, minute window
  rl:user:user-abc:ai:2026031210      # per-user AI, minute window
```

### 10.4 Sliding Window 算法

采用 **Fixed Window Counter**（简单、KV 友好）：

```typescript
async function checkRateLimit(key: string, limit: number, windowSeconds: number): Promise<{
  allowed: boolean;
  remaining: number;
  resetAt: number;
}> {
  const windowKey = `${key}:${Math.floor(Date.now() / (windowSeconds * 1000))}`;
  const current = parseInt(await kv.get(windowKey) || '0');

  if (current >= limit) {
    return { allowed: false, remaining: 0, resetAt: /* next window */ };
  }

  await kv.put(windowKey, String(current + 1), { expirationTtl: windowSeconds });
  return { allowed: true, remaining: limit - current - 1, resetAt: /* window end */ };
}
```

### 10.5 新增错误码

| 错误码 | HTTP | 说明 |
|--------|------|------|
| E1020 | 429 | Rate limit exceeded (通用) |
| E1021 | 429 | Login rate limit exceeded |
| E1022 | 429 | AI generation rate limit exceeded |
