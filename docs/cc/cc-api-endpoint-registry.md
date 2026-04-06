# CC-18: API Endpoint Registry & Contract

> **关联文档**: [CC-04 Sync Protocols](cc-sync-protocols.md) · [CC-10 Error/Retry](cc-error-retry-idempotency.md) · [ADR-001 Deployment Topology](../adr/ADR-001-deployment-topology.md) · [ADR-007 Streaming](../adr/ADR-007-ai-streaming.md) · [ADR-008 Token Budget](../adr/ADR-008-token-budget.md) · [JSON Schema Registry](../project/JSON_SCHEMA_REGISTRY.md) · [Module Spec Index](../modules/MODULE_SPEC_INDEX.md)

> 本文档定义面向客户端（Web App）的全部 HTTP API 端点的统一注册表，包括路径、方法、请求/响应 Schema、鉴权要求、分页/过滤约定和版本策略。是 OpenAPI spec 自动生成的**架构真相源**。

---

## 1. 目的与范围

### 1.1 目的

- 提供**完整的端点目录**：每个面向客户端的 HTTP 端点均在此注册
- 定义**统一的请求/响应合约**：Request Body、Response Body、Query Parameters、Path Parameters
- 建立 **OpenAPI 自动生成**流水线的架构基础
- 补充 CC-04 未覆盖的端点级细节（CC-04 定义协议层约定，本文档定义端点级合约）

### 1.2 范围

| 包含 | 不包含 |
|------|--------|
| Web App → Fastify BFF 的所有 REST 端点 | 模块间内部接口（typed interface，见 CC-04 §1.1） |
| SSE Streaming 端点（见 ADR-007） | External Provider API（见 CC-04 §1.3） |
| Webhook 回调端点 | 数据库层接口 |
| 健康检查 / 运维端点 | |

### 1.3 与 CC-04 的关系

CC-04 定义了全局协议层规范（信封格式、错误码、安全头、Rate Limiting、日志、缓存策略），本文档在此基础上**逐端点细化**：

| CC-04 负责 | CC-18 负责 |
|------------|-----------|
| `APISuccessResponse<T>` / `APIErrorResponse` 信封结构 | 每个端点的 `T` 具体类型 |
| 错误码前缀分类（E1xxx ~ E9xxx） | 每个端点可能返回的具体错误码 |
| Rate Limiting 策略矩阵（5 层） | 每个端点适用哪一层 |
| Security Headers | 端点级特殊要求（如 CORS） |
| 超时/重试矩阵 | 端点级超时覆盖 |

---

## 2. API 版本策略

### 2.1 版本模型

采用 **URL Path 版本**：

```
/api/v3/{resource}
```

| 规则 | 说明 |
|------|------|
| 当前版本 | `v3`（与项目版本对齐） |
| 版本粒度 | 全 API 统一版本（不 per-resource 版本） |
| Breaking change 定义 | 移除字段、改变字段类型、改变语义、移除端点 |
| Non-breaking change | 新增可选字段、新增端点、新增枚举值 |

### 2.2 版本升级策略

```
v3 API 发布
  │
  ├─ Non-breaking change → 直接添加到 v3（无需新版本）
  │
  └─ Breaking change 需要 v4
      ├─ 1. v4 上线后 v3 标记 deprecated（Sunset header）
      ├─ 2. 双版本并行运行 6 个月
      ├─ 3. 客户端迁移（6 个月宽限期）
      └─ 4. v3 下线
```

### 2.3 Deprecation 响应头

```http
Sunset: Sat, 01 Jan 2028 00:00:00 GMT
Deprecation: true
Link: <https://api.intellinvest.dev/v4/docs>; rel="successor-version"
```

### 2.4 v3 立场

v3 不预期版本升级。版本策略在此定义以备 M4+ 需要时使用。

---

## 3. 通用 Query 约定

### 3.1 分页

所有返回列表的端点统一使用 **offset-based 分页**：

| 参数 | 类型 | 默认 | 范围 | 说明 |
|------|------|------|------|------|
| `page` | integer | 1 | ≥ 1 | 页码 |
| `page_size` | integer | 20 | 1 ~ 100 | 每页数量 |

响应在 `meta.pagination` 中返回分页信息（见 CC-04 §4.2 `APISuccessResponse`）：

```json
{
  "meta": {
    "pagination": {
      "total": 142,
      "page": 2,
      "page_size": 20
    }
  }
}
```

### 3.2 排序

| 参数 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `sort_by` | string | 端点特定 | 排序字段（仅允许白名单字段） |
| `sort_order` | enum | `desc` | `asc` \| `desc` |

每个端点在 §4 的端点定义中声明可排序字段白名单。

### 3.3 过滤

过滤参数以 **flat query parameter** 形式传递（不使用嵌套或数组语法）：

```
GET /api/v3/tasks?status=pending&due_date_after=2026-03-01&assignee=me
```

| 约定 | 说明 |
|------|------|
| 日期范围 | `{field}_after` / `{field}_before`（ISO 8601 date） |
| 枚举过滤 | 逗号分隔：`status=pending,in_progress` |
| 布尔过滤 | `is_active=true` |
| 搜索 | `q=keyword`（全文搜索，端点特定） |

### 3.4 字段选择（Field Selection）

v3 不支持 sparse fieldsets（`?fields=name,status`）。所有端点返回完整资源表示。M3+ 评估 GraphQL 或字段选择的需求。

### 3.5 通用请求头

| Header | 必填 | 说明 |
|--------|------|------|
| `Authorization` | 条件 | `Bearer {access_token}`，已认证端点必填 |
| `Content-Type` | 条件 | `application/json`，请求体存在时必填 |
| `Accept` | 否 | `application/json`（默认）或 `text/event-stream`（SSE） |
| `X-Trace-Id` | 否 | 客户端可提供；缺失时服务端生成（见 CC-04 §6） |
| `X-Idempotency-Key` | 条件 | 写操作推荐携带（见 CC-10 §3） |

---

## 4. 端点注册表

> **约定**：
> - `🔒` = 需要认证（JWT Bearer）
> - `🌐` = 公开端点
> - Request/Response 类型引用 JSON Schema Registry 中的 Schema ID
> - 错误码引用 CC-10 §1.3 错误码表

### 4.1 Identity & Access（M-02）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 1 | POST | `/api/v3/auth/register` | 🌐 | 用户注册 | per-IP |
| 2 | POST | `/api/v3/auth/login` | 🌐 | 用户登录 | per-IP(auth) |
| 3 | POST | `/api/v3/auth/logout` | 🔒 | 登出（撤销 refresh token） | per-user |
| 4 | POST | `/api/v3/auth/refresh` | 🌐 | 刷新 access token（httpOnly cookie） | per-IP |
| 5 | POST | `/api/v3/auth/password/reset-request` | 🌐 | 请求密码重置邮件 | per-IP(auth) |
| 6 | POST | `/api/v3/auth/password/reset` | 🌐 | 执行密码重置 | per-IP(auth) |
| 7 | GET | `/api/v3/users/me` | 🔒 | 获取当前用户信息 | per-user |
| 8 | PATCH | `/api/v3/users/me/profile` | 🔒 | 更新用户偏好/风险设置 | per-user(write) |
| 9 | PUT | `/api/v3/users/me/password` | 🔒 | 修改密码 | per-user(write) |
| 10 | GET | `/api/v3/users/me/settings` | 🔒 | 获取用户设置 | per-user |
| 11 | PATCH | `/api/v3/users/me/settings` | 🔒 | 更新用户设置 | per-user(write) |
| 12 | POST | `/api/v3/users/me/export` | 🔒 | 请求用户数据导出（GDPR Art.20） | per-user(write) |
| 13 | GET | `/api/v3/users/me/export/:export_id` | 🔒 | 查询导出状态 / 下载导出文件 | per-user |
| 14 | DELETE | `/api/v3/users/me` | 🔒 | 请求账户删除（GDPR Art.17） | per-user(write) |

**端点详情**：

#### POST `/api/v3/auth/register`

```typescript
// Request Body
interface RegisterRequest {
  email: string;                    // 合法 email
  password: string;                 // ≥ 8 字符，含大小写+数字
  display_name: string;             // 1~50 字符
}

// Response 201
interface RegisterResponse {
  user: {
    user_id: string;
    email: string;
    display_name: string;
    created_at: string;
  };
}
// Errors: E2001 (email invalid), E2002 (password weak), E3001 (email exists)
```

#### POST `/api/v3/auth/login`

```typescript
// Request Body
interface LoginRequest {
  email: string;
  password: string;
}

// Response 200 (access_token in body, refresh_token in httpOnly cookie)
interface LoginResponse {
  access_token: string;
  expires_in: number;               // seconds (900 = 15min)
  user: { user_id: string; email: string; display_name: string; };
}
// Errors: E1001 (invalid credentials), E1020 (rate limited)
```

#### GET `/api/v3/users/me`

```typescript
// Response 200
interface GetMeResponse {
  user_id: string;
  email: string;
  display_name: string;
  profile: UserProfile;             // risk_tolerance, investment_horizon, experience_level 等
  settings: UserSettings;           // notification_preferences, memory_enabled 等
  created_at: string;
}
// Errors: E1001 (token invalid), E1002 (token expired)
```

#### PATCH `/api/v3/users/me/profile`

```typescript
// Request Body (partial update)
interface UpdateProfileRequest {
  risk_tolerance?: 'conservative' | 'moderate' | 'aggressive';
  investment_horizon?: 'short' | 'medium' | 'long';
  experience_level?: 'beginner' | 'intermediate' | 'advanced';
  monthly_investment_amount?: number;
  preferred_asset_types?: string[];
}

// Response 200
type UpdateProfileResponse = UserProfile;
// Errors: E2050 (schema violation)
```

#### GET `/api/v3/users/me/settings`

```typescript
// Response 200
interface UserSettings {
  notification_preferences: {
    push_enabled: boolean;
    email_digest: 'daily' | 'weekly' | 'off';
    task_reminders: boolean;
    market_alerts: boolean;
  };
  memory_enabled: boolean;          // CC-17 用户记忆开关
  emotion_hints_enabled: boolean;   // CC-15 情绪提示开关
  theme: 'light' | 'dark' | 'system';
  language: string;                 // ISO 639-1
}
```

#### PATCH `/api/v3/users/me/settings`

```typescript
// Request Body (partial update, same shape as UserSettings)
type UpdateSettingsRequest = Partial<UserSettings>;

// Response 200
type UpdateSettingsResponse = UserSettings;
```

#### POST `/api/v3/users/me/export`（GDPR Art.20 数据可携带权）

```typescript
// Request Body
interface DataExportRequest {
  format: 'json' | 'csv';                // 导出格式
  include?: ('profile' | 'strategies' | 'portfolios' | 'tasks' | 'audit_logs' | 'chat_history' | 'settings')[];
  // 默认全部；可选择性导出
}

// Response 202 (异步处理)
interface DataExportResponse {
  export_id: string;
  status: 'pending' | 'processing' | 'ready' | 'expired';
  estimated_ready_at: string;             // ISO 8601
}
// 导出文件在 ready 后 72 小时内可下载，之后自动过期
// 每用户 24 小时内最多 1 次导出请求
// Errors: E2020 (export in progress), E1020 (rate limit)
```

#### DELETE `/api/v3/users/me`（GDPR Art.17 被遗忘权）

```typescript
// Request Body
interface AccountDeletionRequest {
  confirmation: string;                   // 必须为 "DELETE MY ACCOUNT"
  reason?: string;                        // 可选删除原因
}

// Response 202 (异步处理，30 天冷静期后执行)
interface AccountDeletionResponse {
  deletion_id: string;
  scheduled_at: string;                   // 30 天后的日期
  cancel_before: string;                  // 可取消的截止时间
}
// 30 天内可通过 POST /api/v3/users/me/export/:deletion_id/cancel 取消
// 实际删除：匿名化 user_id、清除 PII、保留聚合审计数据
```

---

### 4.2 Strategy（M-03）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 12 | POST | `/api/v3/goals` | 🔒 | 创建投资目标 | per-user(write) |
| 13 | GET | `/api/v3/goals` | 🔒 | 获取用户所有目标 | per-user |
| 14 | GET | `/api/v3/goals/:goal_id` | 🔒 | 获取目标详情 | per-user |
| 15 | PATCH | `/api/v3/goals/:goal_id` | 🔒 | 更新目标 | per-user(write) |
| 16 | DELETE | `/api/v3/goals/:goal_id` | 🔒 | 归档目标（软删除） | per-user(write) |
| 17 | POST | `/api/v3/goals/:goal_id/strategy/generate` | 🔒 | AI 生成策略 | per-user(AI) |
| 18 | POST | `/api/v3/strategies/:strategy_id/revise` | 🔒 | AI 修订策略 | per-user(AI) |
| 19 | GET | `/api/v3/strategies/:strategy_id` | 🔒 | 获取策略详情（含最新版本） | per-user |
| 20 | GET | `/api/v3/strategies/:strategy_id/versions` | 🔒 | 获取策略版本历史 | per-user |
| 21 | PATCH | `/api/v3/strategies/:strategy_id/status` | 🔒 | 激活/暂停/归档策略 | per-user(write) |
| 22 | POST | `/api/v3/strategies/import` | 🔒 | 导入社区策略 | per-user(write) |

**关键端点详情**：

#### POST `/api/v3/goals/:goal_id/strategy/generate`

```typescript
// Request Body
interface GenerateStrategyRequest {
  generation_preferences?: {
    style?: 'conservative' | 'balanced' | 'growth';
    focus_assets?: string[];
  };
}

// Response 202 (async — 触发 AI 生成，返回策略 ID)
interface GenerateStrategyResponse {
  strategy_id: string;
  version_number: number;
  status: 'generating';
  trace_id: string;
}
// Errors: E5804 (token budget exceeded), E3010 (goal not found)
// Note: 实际生成通过 SSE streaming（见 §4.10）
```

**可排序字段**: `created_at`, `updated_at`
**可过滤字段**: `status` (active/paused/archived)

---

### 4.3 Tactic & Task（M-04）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 23 | GET | `/api/v3/strategies/:strategy_id/tactics` | 🔒 | 获取策略下所有战术 | per-user |
| 24 | GET | `/api/v3/tactics/:tactic_id` | 🔒 | 获取战术详情 | per-user |
| 25 | PATCH | `/api/v3/tactics/:tactic_id` | 🔒 | 用户修改战术 | per-user(write) |
| 26 | GET | `/api/v3/tactics/:tactic_id/tasks` | 🔒 | 获取战术下所有任务 | per-user |
| 27 | GET | `/api/v3/tasks/daily` | 🔒 | 获取当日待办任务 | per-user |
| 28 | GET | `/api/v3/tasks/daily/history` | 🔒 | 获取历史每日任务 | per-user |
| 29 | PATCH | `/api/v3/tasks/daily/:daily_task_id/status` | 🔒 | 更新任务状态 | per-user(write) |
| 30 | POST | `/api/v3/tasks/daily/:daily_task_id/retry` | 🔒 | 重试失败任务 | per-user(write) |
| 31 | POST | `/api/v3/strategies/:strategy_id/tactics/generate` | 🔒 | AI 生成战术+任务 | per-user(AI) |

**关键端点详情**：

#### GET `/api/v3/tasks/daily`

```typescript
// Query Parameters
interface DailyTaskQuery {
  date?: string;                    // ISO 8601 date, default: today
  status?: string;                  // pending,completed,skipped,failed
}

// Response 200
interface DailyTaskListResponse {
  tasks: DailyTask[];
  summary: {
    total: number;
    completed: number;
    pending: number;
    skipped: number;
  };
}
```

#### PATCH `/api/v3/tasks/daily/:daily_task_id/status`

```typescript
// Request Body
interface UpdateDailyTaskStatusRequest {
  status: 'completed' | 'skipped' | 'failed' | 'partial';
  execution_notes?: string;         // ≤ 200 字符
}

// Response 200
type UpdateDailyTaskStatusResponse = DailyTask;
// Errors: E3030 (invalid status transition), E3031 (task not today)
```

**可排序字段**: `due_date`, `priority`, `created_at`
**可过滤字段**: `status`, `date`, `due_date_after`, `due_date_before`

---

### 4.4 Portfolio & Execution（M-05）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 32 | GET | `/api/v3/portfolios` | 🔒 | 获取用户所有组合 | per-user |
| 33 | POST | `/api/v3/portfolios` | 🔒 | 创建组合 | per-user(write) |
| 34 | GET | `/api/v3/portfolios/:portfolio_id` | 🔒 | 获取组合详情（含持仓） | per-user |
| 35 | PATCH | `/api/v3/portfolios/:portfolio_id` | 🔒 | 更新组合信息 | per-user(write) |
| 36 | GET | `/api/v3/portfolios/:portfolio_id/positions` | 🔒 | 获取持仓列表 | per-user |
| 37 | GET | `/api/v3/portfolios/:portfolio_id/pnl` | 🔒 | 获取盈亏概览 | per-user |
| 38 | POST | `/api/v3/portfolios/:portfolio_id/sync` | 🔒 | 触发 Broker 同步 | per-user(write) |
| 39 | GET | `/api/v3/execution/pending` | 🔒 | 获取待审批交易 | per-user |
| 40 | POST | `/api/v3/execution/:intent_id/approve` | 🔒 | 审批交易 | per-user(write) |
| 41 | POST | `/api/v3/execution/:intent_id/reject` | 🔒 | 拒绝交易 | per-user(write) |
| 42 | GET | `/api/v3/execution/history` | 🔒 | 交易历史 | per-user |

**关键端点详情**：

#### POST `/api/v3/execution/:intent_id/approve`

```typescript
// Request Body
interface ApproveExecutionRequest {
  confirmation_code?: string;       // 二次确认码（大额交易）
}

// Response 200
interface ApproveExecutionResponse {
  intent_id: string;
  order_request_id: string;
  status: 'submitted';
  submitted_at: string;
}
// Errors: E3020 (intent expired), E3021 (intent already processed), E3022 (policy violation)
```

**可排序字段**: `created_at`, `amount`
**可过滤字段**: `status`, `portfolio_id`, `created_at_after`, `created_at_before`

---

### 4.5 Market Intelligence（M-06）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 43 | GET | `/api/v3/market/snapshot` | 🔒 | 获取最新市场快照 | per-user |
| 44 | GET | `/api/v3/market/assets/:symbol/quote` | 🔒 | 获取单资产实时报价 | per-user |
| 45 | GET | `/api/v3/market/assets/:symbol/history` | 🔒 | 获取资产历史价格 | per-user |
| 46 | GET | `/api/v3/market/news` | 🔒 | 获取市场新闻列表 | per-user |
| 47 | GET | `/api/v3/market/sentiment` | 🔒 | 获取市场情绪快照 | per-user |
| 48 | GET | `/api/v3/market/interpretation` | 🔒 | 获取最新 AI 市场解读 | per-user |

**关键端点详情**：

#### GET `/api/v3/market/assets/:symbol/history`

```typescript
// Query Parameters
interface AssetHistoryQuery {
  period?: '1d' | '1w' | '1m' | '3m' | '6m' | '1y' | '5y';  // default: 1m
  interval?: '1h' | '1d' | '1w';    // default: 1d
}

// Response 200
interface AssetHistoryResponse {
  symbol: string;
  data_points: {
    timestamp: string;
    open: string;                    // decimal as string
    high: string;
    low: string;
    close: string;
    volume: number;
  }[];
}
```

#### GET `/api/v3/market/news`

```typescript
// Query Parameters
interface MarketNewsQuery {
  q?: string;                        // 关键词搜索
  symbols?: string;                  // 逗号分隔资产代码
  page?: number;
  page_size?: number;
}

// Response 200
interface MarketNewsListResponse {
  items: NewsItem[];                 // 引用 domain.news-item schema
}
```

**可排序字段**: `published_at`
**可过滤字段**: `q`, `symbols`, `published_at_after`, `published_at_before`

---

### 4.6 Reporting（M-07）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 49 | POST | `/api/v3/reports/generate` | 🔒 | 生成报告（异步） | per-user(AI) |
| 50 | GET | `/api/v3/reports/:report_id/status` | 🔒 | 查询报告生成状态 | per-user |
| 51 | GET | `/api/v3/reports/:report_id` | 🔒 | 获取报告内容 | per-user |
| 52 | GET | `/api/v3/reports` | 🔒 | 报告列表 | per-user |
| 53 | POST | `/api/v3/reports/:report_id/regenerate` | 🔒 | 重新生成报告 | per-user(AI) |

**关键端点详情**：

#### POST `/api/v3/reports/generate`

```typescript
// Request Body
interface GenerateReportRequest {
  report_type: 'daily' | 'weekly' | 'monthly';
  period_start?: string;            // ISO 8601 date
  period_end?: string;
}

// Response 202
interface GenerateReportResponse {
  report_id: string;
  status: 'generating';
  estimated_duration_ms: number;
}
// 异步 Job + Polling 模式（见 CC-04 §1.4）
// Errors: E5804 (token budget exceeded)
```

**可排序字段**: `created_at`, `report_type`
**可过滤字段**: `report_type`, `created_at_after`, `created_at_before`

---

### 4.7 AI Orchestration（M-08）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 54 | GET | `/api/v3/ai/usage` | 🔒 | 获取 Token 使用情况 | per-user |
| 55 | GET | `/api/v3/ai/usage/history` | 🔒 | Token 使用历史 | per-user |

**关键端点详情**：

#### GET `/api/v3/ai/usage`

```typescript
// Response 200
interface TokenUsageResponse {
  daily: {
    used: number;
    limit: number;
    reset_at: string;               // ISO 8601
  };
  monthly: {
    used: number;
    limit: number;
    reset_at: string;
  };
  breakdown_by_use_case: {
    use_case: string;
    tokens_used: number;
  }[];
}
```

> AI 生成端点不直接暴露于 M-08。业务模块（M-03/M-04/M-07）通过自身端点触发 AI 生成，M-08 仅对外暴露用量查询。

---

### 4.8 Connector Hub（M-09）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 56 | GET | `/api/v3/connectors` | 🔒 | 获取已连接的账户列表 | per-user |
| 57 | POST | `/api/v3/connectors/register` | 🔒 | 注册新 Broker 连接 | per-user(write) |
| 58 | DELETE | `/api/v3/connectors/:connector_id` | 🔒 | 断开 Broker 连接 | per-user(write) |
| 59 | POST | `/api/v3/connectors/:connector_id/reconnect` | 🔒 | 重连 | per-user(write) |
| 60 | GET | `/api/v3/connectors/:connector_id/status` | 🔒 | 获取连接状态 | per-user |
| 61 | GET | `/api/v3/connectors/oauth/callback` | 🌐 | OAuth2 回调端点 | per-IP |

**关键端点详情**：

#### POST `/api/v3/connectors/register`

```typescript
// Request Body
interface RegisterConnectorRequest {
  provider: 'alpaca' | 'interactive_brokers' | 'td_ameritrade';
  credentials?: {                   // 非 OAuth 流程
    api_key: string;
    api_secret: string;
  };
  oauth_redirect?: boolean;         // 是否使用 OAuth 流程
}

// Response 200 (direct) or 302 (OAuth redirect)
interface RegisterConnectorResponse {
  connector_id: string;
  provider: string;
  status: 'connected' | 'pending_oauth';
  oauth_url?: string;               // OAuth 流程时返回
}
// Errors: E4050 (provider not supported), E4051 (provider unavailable)
```

---

### 4.9 Community（M-10）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 62 | GET | `/api/v3/community/strategies` | 🔒 | 浏览社区策略（含个性化排序） | per-user |
| 63 | GET | `/api/v3/community/strategies/:id` | 🔒 | 社区策略详情 | per-user |
| 64 | POST | `/api/v3/community/strategies/:id/clone` | 🔒 | 克隆策略 | per-user(write) |
| 65 | POST | `/api/v3/community/strategies/:id/rate` | 🔒 | 评分 | per-user(write) |
| 66 | POST | `/api/v3/community/publish` | 🔒 | 发布策略到社区 | per-user(write) |
| 67 | DELETE | `/api/v3/community/strategies/:id/unpublish` | 🔒 | 取消发布 | per-user(write) |
| 68 | POST | `/api/v3/community/strategies/:id/report` | 🔒 | 举报策略 | per-user(write) |

**关键端点详情**：

#### GET `/api/v3/community/strategies`

```typescript
// Query Parameters
interface CommunityStrategyQuery {
  sort_by?: 'recommended' | 'trending' | 'top_rated' | 'newest';  // default: recommended
  risk_level?: 'conservative' | 'moderate' | 'aggressive';
  asset_focus?: string;             // 逗号分隔
  q?: string;                       // 搜索
  page?: number;
  page_size?: number;
}

// Response 200
interface CommunityStrategyListResponse {
  strategies: CommunityStrategyPreview[];
  personalization_applied: boolean;  // CC-16 个性化排序是否生效
}
```

#### POST `/api/v3/community/strategies/:id/rate`

```typescript
// Request Body
interface RateStrategyRequest {
  rating: number;                   // 1-5
  review?: string;                  // ≤ 500 字符
}

// Response 200
interface RateStrategyResponse {
  strategy_id: string;
  user_rating: number;
  avg_rating: number;
  total_ratings: number;
}
```

**可排序字段**: `recommended`, `trending`, `top_rated`, `newest`
**可过滤字段**: `risk_level`, `asset_focus`, `q`

---

### 4.10 Streaming & Chat（M-01 BFF + M-08）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 69 | POST | `/api/v3/ai/stream` | 🔒 | SSE 流式 AI 生成 | per-user(AI) |
| 70 | POST | `/api/v3/chat/send` | 🔒 | 发送 Chat 消息（触发 AI 响应） | per-user(AI) |
| 71 | GET | `/api/v3/chat/sessions` | 🔒 | 获取 Chat 会话列表 | per-user |
| 72 | GET | `/api/v3/chat/sessions/:session_id/messages` | 🔒 | 获取会话消息历史 | per-user |

**关键端点详情**：

#### POST `/api/v3/ai/stream`

见 ADR-007 §3 SSE 协议细节。

```typescript
// Request Body
interface StreamRequest {
  use_case: 'strategy.generate' | 'chat.respond' | 'report.generate' | 'market.interpret';
  context: Record<string, unknown>;  // use_case 特定上下文
  trace_id?: string;
}

// Response: text/event-stream（见 ADR-007 §3.2）
// Events: stream_start, chunk, section, heartbeat, stream_end, error
// Timeout: 60s client, 120s server max
// Errors: E5810 (streaming conflict), E5804 (budget exceeded)
```

#### POST `/api/v3/chat/send`

```typescript
// Request Body
interface ChatSendRequest {
  session_id?: string;              // null = 新会话
  message: string;                  // ≤ 2000 字符
}

// Response: text/event-stream（SSE，与 /ai/stream 共享协议）
// stream_end.structured_response 包含 ChatResponse（见 CC-13）
// Errors: E5804 (budget exceeded), E2060 (message too long)
```

---

### 4.11 Audit & Ops（M-11）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 73 | GET | `/api/v3/audit/events` | 🔒 | 查询审计事件（admin only） | per-user |
| 74 | GET | `/api/v3/audit/events/:event_id` | 🔒 | 审计事件详情 | per-user |
| 75 | GET | `/api/v3/audit/alerts` | 🔒 | 查询告警列表（admin only） | per-user |

> 注：Audit 写入端点（recordAuditEvent / batchRecordEvents）仅内部模块使用，不暴露 HTTP API。

---

### 4.12 Infrastructure（健康检查 & 运维）

| # | Method | Path | Auth | 说明 | Rate Limit |
|---|--------|------|------|------|------------|
| 76 | GET | `/api/v3/health` | 🌐 | 健康检查（最小信息） | per-IP |
| 77 | GET | `/api/v3/health/ready` | 🌐 | 就绪检查（最小信息） | per-IP |
| 78 | GET | `/api/v3/health/detail` | 🔒 | 详细健康检查（admin only） | per-user |

```typescript
// GET /api/v3/health Response 200（公开端点 — 最小信息）
interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  // ⚠️ 不暴露 version、运行时、依赖版本等内部信息
}

// GET /api/v3/health/ready Response 200/503（公开端点 — 最小信息）
interface ReadinessResponse {
  status: 'ready' | 'not_ready';
  // ⚠️ 不暴露具体组件状态（database/cache 名称和状态仅内部可见）
}

// GET /api/v3/health/detail（Admin Only — 完整信息，需认证 + admin 角色）
interface DetailedHealthResponse {
  status: 'ok' | 'degraded';
  version: string;
  timestamp: string;
  uptime_seconds: number;
  checks: {
    database: 'ok' | 'fail';
    cache: 'ok' | 'fail';
    event_bus: 'ok' | 'fail';
  };
}
```

**安全规则**：
- `/health` 和 `/health/ready` 为公开端点，**仅返回 status**，不暴露版本号、组件细节
- `/health/detail` 需 admin 认证，返回完整诊断信息
- 错误状态不返回具体错误消息（防止信息泄露辅助攻击者侦察）

---

## 5. Webhook Contract

### 5.1 用途

Webhook 用于接收外部系统的异步回调。v3 支持以下 Webhook：

| Webhook | Source | Path | 说明 |
|---------|--------|------|------|
| Broker Order Status | Broker API | `/api/v3/webhooks/broker/:provider/orders` | 订单状态变更通知 |
| OAuth Callback | OAuth Provider | `/api/v3/connectors/oauth/callback` | OAuth2 授权回调（已在 §4.8 定义） |

### 5.2 Webhook 安全

```typescript
// Webhook 验证
interface WebhookVerification {
  // 1. Signature 验证
  header: 'X-Webhook-Signature';      // HMAC-SHA256(payload, secret)
  algorithm: 'sha256';

  // 2. Timestamp 验证
  header: 'X-Webhook-Timestamp';
  max_age_seconds: 300;                // 拒绝 5 分钟前的回调

  // 3. IP 白名单（per provider）
  source_ip_validation: true;
}
```

### 5.3 Webhook Payload 信封

```typescript
interface WebhookPayload {
  webhook_id: string;                  // 幂等 key
  event_type: string;                  // e.g., 'order.filled', 'order.cancelled'
  timestamp: string;                   // ISO 8601
  data: Record<string, unknown>;       // provider-specific
}
```

### 5.4 Webhook 处理规则

- 返回 200 表示接收成功（先 ACK，后异步处理）
- 基于 `webhook_id` 幂等去重
- 处理失败不影响响应（异步重试由 M-11 Audit 告警覆盖）
- 验证失败返回 401

---

## 6. Client SDK 生成策略

### 6.1 v3 立场

v3 不提供独立 Client SDK。前端 Web App 直接通过 `fetch` 调用 API，TypeScript 类型从 `packages/contracts/types/` 共享。

### 6.2 OpenAPI Spec 生成

```
packages/contracts/schemas/ (JSON Schema)
          ↓
    Schema → OpenAPI converter
          ↓
    openapi.v3.yaml (auto-generated)
          ↓
    ├── Swagger UI (dev 环境)
    └── TypeScript client types (与 packages/contracts/types/ 一致)
```

### 6.3 OpenAPI 生成方案

| 层级 | 工具 | 说明 |
|------|------|------|
| Schema 定义 | JSON Schema (packages/contracts/) | 已有基础设施 |
| Fastify 集成 | `@fastify/swagger` + `@fastify/swagger-ui` | 从路由定义自动生成 OpenAPI |
| 端点注册 | Fastify route schema（引用 JSON Schema） | 每个路由绑定 request/response schema |
| OpenAPI 输出 | `/api/v3/docs` (Swagger UI) + `/api/v3/docs/json` (spec) | 仅 dev/staging 环境暴露 |

### 6.4 M3+ Client SDK 规划

当 API 稳定后（M3+），可基于 OpenAPI spec 使用 `openapi-typescript-codegen` 或 `orval` 自动生成：
- TypeScript Fetch client
- React Query hooks（`useQuery` / `useMutation`）

---

## 7. 端点统计

| 模块 | 端点数 | 说明 |
|------|--------|------|
| M-02 Identity & Access | 14 | 含 auth 流程 + settings + GDPR 导出/删除 |
| M-03 Strategy | 11 | 含 AI 生成 |
| M-04 Tactic & Task | 9 | 含 daily task 管理 |
| M-05 Portfolio & Execution | 11 | 含 execution approval |
| M-06 Market Intelligence | 6 | 只读查询 |
| M-07 Reporting | 5 | 含 async job |
| M-08 AI Orchestration | 2 | 仅 usage 查询 |
| M-09 Connector Hub | 6 | 含 OAuth |
| M-10 Community | 7 | 含个性化排序 |
| M-01/M-08 Streaming & Chat | 4 | SSE + chat |
| M-11 Audit & Ops | 3 | admin only |
| Infrastructure | 3 | 健康检查（含 admin detail） |
| **总计** | **81** | |

---

## 8. Open Questions

| OQ-ID | 问题 | 当前立场 | 预计评估时间 |
|-------|------|----------|-------------|
| OQ-18-01 | 是否需要引入 GraphQL 或字段选择机制减少 overfetching | v3 不支持；M3+ 评估 | M3+ |
| OQ-18-02 | 是否需要 WebSocket 端点用于实时 Portfolio/Market 数据推送 | v3 使用 SSE + polling；M3+ 评估 WebSocket | M3+ |
| OQ-18-03 | OpenAPI spec 是否需要在生产环境暴露（供第三方集成） | v3 仅 dev/staging；M3+ 评估公开 API 计划 | M3+ |
| OQ-18-04 | 是否需要 API Gateway 层统一管理版本路由、限流、认证 | v3 由 Fastify 内置处理；多服务部署时需评估 | M2+ |

---

## 9. Webhook 扩展规划（M3+）

### 9.1 当前状态

v3 仅支持 2 类 Webhook（§5.1）：Broker Order Status + OAuth Callback。

### 9.2 扩展路径

当需要接收更多外部异步通知时，按以下模式扩展：

| 阶段 | 新增 Webhook | Source | Path | 触发条件 |
|------|-------------|--------|------|----------|
| M3 | Market Data Alert | Alpha Vantage | `/api/v3/webhooks/market/:provider/alerts` | 价格突破阈值 |
| M5 | Messaging Delivery | Gmail/WhatsApp API | `/api/v3/webhooks/messaging/:provider/delivery` | 消息送达/失败回调 |
| M5+ | Custom Domain Event | 内部（用户配置） | `/api/v3/webhooks/custom/:webhook_id` | 用户自定义触发 |

### 9.3 自定义 Webhook 触发器（M5+ 规划）

允许用户配置当特定领域事件发生时，向外部 URL 推送通知：

```typescript
// 用户可配置的 Webhook 触发器
interface WebhookTriggerConfig {
  id: string;
  user_id: string;
  event_type: string;            // e.g. "execution.order.filled", "task.daily.overdue"
  target_url: string;            // 外部回调 URL
  secret: string;                // HMAC 签名密钥
  enabled: boolean;
  created_at: string;
}
```

**安全约束**：
- target_url 必须是 HTTPS
- 推送失败重试 3 次（指数退避），3 次失败后 disable trigger + 通知用户
- 每用户最多 10 个 trigger
- Payload 大小限制 64 KB

---

## 10. 批量操作端点规划（M3+）

### 10.1 当前状态

v3 所有端点为单资源操作。高频场景（如批量标记任务完成、批量审批交易）需要逐条调用。

### 10.2 批量端点候选

| 端点 | 方法 | 路径 | 批量上限 | 引入阶段 | 理由 |
|------|------|------|---------|---------|------|
| 批量更新 DailyTask 状态 | PATCH | `/api/v3/tasks/daily/batch-status` | 50 | M2+ | 用户批量标记任务 |
| 批量审批 ExecutionIntent | POST | `/api/v3/execution/batch-approve` | 10 | M3+ | 多笔待审批交易 |
| 批量删除通知 | DELETE | `/api/v3/notifications/batch` | 100 | M2+ | 清理通知列表 |

### 10.3 批量操作合约

```typescript
// 通用批量请求信封
interface BatchRequest<T> {
  items: T[];                    // 批量操作项（≤ max_batch_size）
  stop_on_error?: boolean;       // true: 遇错停止；false: 跳过失败项继续（默认 false）
}

// 通用批量响应信封
interface BatchResponse<T> {
  total: number;
  succeeded: number;
  failed: number;
  results: Array<{
    index: number;
    status: 'success' | 'error';
    data?: T;
    error?: { code: string; message: string };
  }>;
}
```

**批量操作规则**：
- 每个子操作独立事务（部分成功不回滚已成功项）
- 每个子操作独立生成 AuditEvent
- Rate Limit 按 `items.length` 计算消耗（10 项 = 10 次配额）
- 超过 max_batch_size 返回 400

---

## 11. 数据导出格式规范

### 11.1 支持的导出格式

| 资源 | JSON | CSV | PDF | 引入阶段 |
|------|------|-----|-----|---------|
| 用户数据（GDPR） | ✅ | ✅ | ❌ | M1 |
| Strategy 详情 | ✅ | ✅ | ❌ | M2 |
| Portfolio 持仓 | ✅ | ✅ | ❌ | M2 |
| Report 报告 | ✅ | ❌ | ✅ | M2 |

### 11.2 导出响应头

```http
Content-Type: application/json                    # JSON 格式
Content-Type: text/csv; charset=utf-8             # CSV 格式
Content-Type: application/pdf                     # PDF 格式
Content-Disposition: attachment; filename="portfolio_export_2026-03-13.csv"
```

### 11.3 CSV 规范

- 编码：UTF-8 with BOM（Excel 兼容）
- 分隔符：逗号 `,`
- 日期格式：ISO 8601（`2026-03-13T10:00:00+08:00`）
- 数值精度：与 JSON 响应一致（Decimal as string → CSV 中保留原始精度）
- 空值：空字符串（不写 `null`）

---

## 12. API 发现与超媒体链接（HATEOAS）

### 12.1 分页链接

所有分页响应在 `meta` 中包含导航链接：

```json
{
  "meta": {
    "pagination": {
      "total": 142,
      "page": 2,
      "page_size": 20
    },
    "_links": {
      "self": "/api/v3/strategies?page=2&page_size=20",
      "first": "/api/v3/strategies?page=1&page_size=20",
      "prev": "/api/v3/strategies?page=1&page_size=20",
      "next": "/api/v3/strategies?page=3&page_size=20",
      "last": "/api/v3/strategies?page=8&page_size=20"
    }
  }
}
```

缺省 `prev`（第一页时）或 `next`（最后一页时）。

### 12.2 资源关联链接

单资源响应可包含 `_links` 指向相关资源：

```json
{
  "data": { "strategy_id": "...", "goal_id": "..." },
  "_links": {
    "self": "/api/v3/strategies/abc",
    "goal": "/api/v3/goals/xyz",
    "versions": "/api/v3/strategies/abc/versions",
    "tactics": "/api/v3/strategies/abc/tactics"
  }
}
```

> **v3 立场**：`_links` 为可选增强字段，不影响现有客户端。M3+ 评估全面 HATEOAS 覆盖。

---

## 13. 内容协商与请求限制

### 13.1 Content Negotiation

| Accept Header | 响应格式 | 适用端点 |
|---------------|----------|---------|
| `application/json`（默认） | JSON | 所有端点 |
| `text/event-stream` | SSE | AI 流式端点（§4.9） |
| `text/csv` | CSV | 导出端点（§11） |
| 其他 / 缺失 | JSON（降级） | — |

**规则**：
- 不支持的 Accept 值：返回 `406 Not Acceptable`（附带支持的 media type 列表）
- 多值 Accept：按 quality factor 优先级选择（`Accept: application/json;q=0.9, text/csv;q=1.0`）
- `Content-Type` 请求验证：非 `application/json` 的请求体返回 `415 Unsupported Media Type`

### 13.2 请求/响应大小限制

| 限制 | 值 | 说明 |
|------|-----|------|
| 请求体最大 | 1 MB | 通用端点 |
| 请求体最大（文件上传） | 10 MB | 导入端点（策略导入等） |
| 响应体最大 | 5 MB | 强制分页防止超限 |
| URL 长度 | 2048 字符 | query string 含内 |
| 单字段字符串最大 | 10,000 字符 | `notes`、`description` 类字段 |
| 数组参数最大 | 100 元素 | 逗号分隔过滤参数 |

超限返回 `413 Payload Too Large`：
```json
{ "success": false, "error": { "code": "E1030", "message": "Request body exceeds 1 MB limit" } }
```

---

## 14. OpenAPI 元数据增强

### 14.1 operationId 命名规范

每个端点在 OpenAPI spec 中必须有唯一 `operationId`：

| 命名格式 | 示例 |
|----------|------|
| `{verb}{Resource}` | `createGoal`, `getStrategy`, `listTasks` |
| `{verb}{Resource}{Qualifier}` | `generateStrategyAI`, `batchUpdateTaskStatus` |

### 14.2 Deprecated 标记

当端点进入弃用流程时，OpenAPI spec 中设置 `deprecated: true`，同时附加 `x-sunset-date` 和 `x-successor` 扩展字段：

```yaml
/api/v3/old-endpoint:
  get:
    operationId: getOldResource
    deprecated: true
    x-sunset-date: "2028-01-01"
    x-successor: "/api/v4/new-endpoint"
```

### 14.3 Tag 分组

OpenAPI tags 与模块对齐：`Identity`, `Strategy`, `Task`, `Portfolio`, `Market`, `Reporting`, `AI`, `Connector`, `Community`, `Chat`, `Audit`, `Infrastructure`。

---

## 15. 输入验证与安全规范

### 15.1 全局输入验证

所有 API 端点必须对请求参数执行以下验证层：

| 验证层 | 工具 | 执行位置 | 说明 |
|--------|------|----------|------|
| **Schema 验证** | Ajv (JSON Schema) | Fastify route schema | 类型、必填、枚举、格式自动校验 |
| **业务规则验证** | Service 层 | 业务逻辑代码 | 状态机合法性、资源所有权等 |
| **Sanitization** | 自定义 middleware | Fastify `preHandler` | HTML 实体编码、SQL 特殊字符转义 |

### 15.2 String 输入净化

| 规则 | 适用字段 | 说明 |
|------|---------|------|
| HTML 标签剥离 | `display_name`, `review`, `execution_notes`, `reason` | 使用 `sanitize-html`（零标签白名单） |
| SQL 注入防护 | 所有字段 | 参数化查询（Drizzle ORM 自动处理） |
| Unicode 规范化 | 所有 string 字段 | NFC 规范化，防止 homoglyph 攻击 |
| 首尾空格清理 | 所有 string 字段 | `trim()` 处理 |
| 控制字符过滤 | 所有 string 字段 | 移除 `\x00-\x1F`（除 `\n`, `\t`） |

### 15.3 路径参数安全

| 规则 | 说明 |
|------|------|
| UUID 格式验证 | `:id` 类参数必须匹配 UUID v7 正则 |
| 路径遍历防护 | 拒绝含 `../` 或 `..\\` 的路径参数 |
| 类型强制 | 数字参数使用 `schema: { type: 'integer' }` |

### 15.4 CSV 导出注入防护

导出 CSV 时，所有单元格值必须防止公式注入（CSV Injection / DDE Attack）：

| 规则 | 说明 |
|------|------|
| 公式字符转义 | 以 `=`, `+`, `-`, `@`, `\t`, `\r` 开头的值前缀 `'`（单引号）|
| 双引号包裹 | 所有含逗号、换行、双引号的值用双引号包裹 |
| Tab/CR 剥离 | 移除单元格值中的 `\t` 和 `\r` |
| Content-Type | `text/csv; charset=utf-8`（不使用 `application/vnd.ms-excel`） |

### 15.5 JSON Schema 示例（注册端点）

```json
{
  "type": "object",
  "required": ["email", "password", "display_name"],
  "properties": {
    "email": { "type": "string", "format": "email", "maxLength": 254 },
    "password": { "type": "string", "minLength": 8, "maxLength": 128 },
    "display_name": { "type": "string", "minLength": 1, "maxLength": 50, "pattern": "^[\\p{L}\\p{N}\\s._-]+$" }
  },
  "additionalProperties": false
}
```

**`additionalProperties: false`** 必须在所有请求 schema 中设置，防止意外字段注入。

---

## 16. API 版本弃用治理

### 16.1 弃用生命周期

```
Phase 1: Deprecation Notice（≥ 6 个月）
  ├─ Sunset header 开始出现在所有响应中
  ├─ OpenAPI spec 标记 deprecated: true
  ├─ 客户端调用日志中记录 deprecated_endpoint 指标
  └─ 发布迁移指南文档

Phase 2: Warning Period（最后 3 个月）
  ├─ 响应中增加 Warning header: 299 - "Deprecated API, migrate to v4 by 2028-01-01"
  └─ Email 通知活跃用户

Phase 3: Sunset
  ├─ 旧端点返回 410 Gone + 迁移链接
  └─ 下线旧版本代码
```

### 16.2 Breaking Change 审查流程

| 变更类型 | 是否 Breaking | 处理方式 |
|----------|--------------|---------|
| 新增可选字段 | ❌ | 直接发布 |
| 新增端点 | ❌ | 直接发布 |
| 新增枚举值 | ❌ | 直接发布（客户端需容忍未知枚举） |
| 移除字段 | ✅ | 新版本 + 弃用流程 |
| 改变字段类型 | ✅ | 新版本 + 弃用流程 |
| 改变端点路径 | ✅ | 新版本 + 弃用流程 |
| 改变语义（同结构不同行为） | ✅ | 新版本 + 弃用流程 |

---

## 17. 端点→命令类型映射（MOD-111）

> 每个端点必须明确关联到 [CC-02 Command Taxonomy](cc-command-taxonomy.md) 的命令类型，确保 API 层遵循命令语义约束。

### 17.1 映射表

| Module | 端点 | HTTP Method | Command Type | Domain Event | CC-02 约束 |
|--------|------|-------------|-------------|-------------|-----------|
| M-02 | `/auth/register` | POST | Update | `user.registered` | 幂等：email unique |
| M-02 | `/auth/login` | POST | Query | `user.logged_in` | 只读语义（token 签发不改 domain state） |
| M-02 | `/users/me/profile` | PATCH | Update | `user.profile.updated` | 乐观锁（expected_version） |
| M-03 | `/goals` | POST | Update | `goal.created` | 审计必须 |
| M-03 | `/strategies/{id}/generate` | POST | Generate | `strategy.version.created` | 新版本幂等 |
| M-03 | `/strategies/{id}/revise` | POST | Generate | `strategy.version.created` | 新版本幂等 |
| M-03 | `/strategies/{id}/activate` | POST | Update | `strategy.status.changed` | 状态机约束 |
| M-04 | `/daily-tasks/{id}/status` | PATCH | Update | `daily-task.status.changed` | 乐观锁 |
| M-04 | `/daily-tasks/{id}/execute` | POST | Update | `daily-task.status.changed` | 审计必须 |
| M-05 | `/execution/propose` | POST | Update | `execution.intent.proposed` | 审计必须 |
| M-05 | `/execution/{id}/approve` | POST | Approve | `execution.order.approved` | **用户触发，不可自动化** |
| M-05 | `/execution/{id}/reject` | POST | Approve | `execution.order.rejected` | 用户触发 |
| M-05 | `/portfolios/{id}/sync` | POST | Sync | `portfolio.synced` | last_sync_at 增量 |
| M-06 | `/market/snapshot` | GET | Query | — | 可缓存 |
| M-07 | `/reports/generate` | POST | Generate | `report.generation.started` | 异步 Job 模式 |
| M-08 | `/ai/stream` | POST | Generate | `ai.run.completed` | SSE Streaming |
| M-10 | `/community/publish` | POST | Update | `community.strategy.published` | idempotency_key 去重 |
| M-10 | `/community/{id}/review` | POST | Update | `community.strategy.reviewed` | unique(user_id, published_id) |
| M-10 | `/community/{id}/clone` | POST | Update | `community.strategy.cloned` | idempotency_key 去重 |

### Data Architecture v0.2 — 新增端点

| Module | Path | Method | 说明 |
| --- | --- | --- | --- |
| M-06 | `/market/ohlcv/:symbol` | GET | 历史 OHLCV 数据 (`?from=&to=&timeframe=`) |
| M-06 | `/market/financials/:symbol` | GET | 财务报表 (`?type=income&period=annual`) |
| M-06 | `/market/profile/:symbol` | GET | 公司概况 |
| M-06 | `/market/ratings/:symbol` | GET | 分析师评级列表 |
| M-06 | `/market/earnings` | GET | 盈利日历 (`?from=&to=&symbol=`) |
| M-06 | `/market/economic-indicators` | GET | 宏观经济指标 (`?name=CPI`) |
| M-05 | `/portfolios/:id/snapshots` | GET | 投资组合快照历史 (`?from=&to=`) |
| M-05 | `/portfolios/:id/snapshots/latest` | GET | 最新快照 |

### 17.2 合规检查规则

新增或修改端点时**必须**完成：

1. ✅ 在本表（§17.1）注册命令类型
2. ✅ 确认端点实现遵循 CC-02 对应命令类型的约束（如 Generate 不可覆盖旧版本）
3. ✅ 确认 Domain Event 已在 CC-03 §2 注册
4. ✅ 如命令类型为 Approve/Execute → 确认已在 CC-08 定义审批流程
