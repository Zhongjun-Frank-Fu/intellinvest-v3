# Module: Identity & Access (M-02)

> **关联文档**: [Charter §12.2](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-05 AI Orchestration Flow](../cc/cc-ai-orchestration-flow.md) · [M-11 Audit](module-audit-ops.md)

## 1. Purpose

管理用户身份生命周期、认证、授权与会话边界，确保所有业务操作都在已认证的用户上下文中进行。

## 2. Responsibilities

- 用户注册与账户创建
- 密码管理（hash、验证、重置）
- JWT token 签发与刷新
- 会话管理（创建、续期、销毁）
- 用户 profile 管理（风险偏好、经验、预算）
- 用户状态管理（active / suspended / deleted）
- Onboarding 状态跟踪
- 请求级别的用户身份解析（middleware）
- 用户隔离（确保用户只能访问自己的数据）

## 3. Non-Responsibilities

- **不**负责业务授权逻辑（如"用户是否能执行此策略操作"由 Strategy Module 自行判断）
- **不**负责外部 OAuth 连接管理（由 Connector Hub 负责）
- **不**负责用户行为审计（写入 AuditEvent 由 Audit Module 负责，本模块只触发事件）
- **不**存储任何业务数据（策略、持仓、任务等）

## 4. Owned Canonical Objects

| Entity       | 描述                     | Schema                      |
| ------------ | ------------------------ | --------------------------- |
| User         | 用户账户与凭证           | domain/user.schema.json     |
| UserProfile  | 用户偏好与静态属性       | domain/user-profile.schema.json |

### 4.1 UserProfile Schema

```typescript
interface UserProfile {
  user_id: string;                // FK → User.id

  // 基本信息
  display_name: string;           // 显示名称
  avatar_url?: string;            // 头像 URL（可选）

  // 投资属性（Onboarding Step 2-4 收集）
  experience_level: 'beginner' | 'intermediate' | 'expert';
  risk_tolerance: 'conservative' | 'moderate' | 'aggressive';
  investment_horizon: 'short' | 'medium' | 'long';  // <1y / 1-5y / 5y+
  monthly_budget: string;         // decimal string, USD

  // 偏好设置
  preferred_sectors?: string[];   // e.g. ["technology", "healthcare"]
  notification_preferences: {
    email_reports: boolean;       // 报告邮件通知
    email_approvals: boolean;     // 审批邮件通知
    browser_push: boolean;        // 浏览器推送
  };

  // 时区与语言
  timezone: string;               // IANA timezone, e.g. "America/New_York"
  locale: 'en' | 'zh';           // UI 语言

  // 元数据
  updated_at: string;             // ISO8601
}
```

> Onboarding 完成后，`experience_level`、`risk_tolerance`、`investment_horizon`、`monthly_budget` 为必填。其余字段有默认值。

## 5. Read Models / Projections

| Projection     | 数据来源         | 消费方                     |
| -------------- | ---------------- | -------------------------- |
| UserContext     | User + UserProfile | 所有业务 Module（通过 middleware 注入）|
| OnboardingState | User.onboarding_status | Web App（引导流程）   |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command               | Input Schema                | Output Schema              | 前置条件           |
| --------------------- | --------------------------- | -------------------------- | ------------------ |
| register              | { email, password, name }   | { user_id, token }         | email 未注册       |
| login                 | { email, password }         | { user_id, token, refresh_token } | 账户 active   |
| logout                | { } (from token)            | { success }                | 已认证             |
| refreshToken          | { refresh_token }           | { token, refresh_token }   | refresh_token 有效 |
| updateProfile         | { ...UserProfile fields }   | UserProfile                | 已认证             |
| changePassword        | { old_password, new_password } | { success }             | 已认证             |
| requestPasswordReset  | { email }                   | { success }                | email 已注册       |
| resetPassword         | { reset_token, new_password } | { success }              | reset_token 有效   |
| completeOnboarding    | { }                         | { onboarding_status }      | 已认证             |

#### Admin Commands（需 admin 角色）

| Command             | Input Schema               | Output Schema        | 前置条件           |
| ------------------- | -------------------------- | -------------------- | ------------------ |
| suspendUser         | { user_id, reason }        | User                 | admin 角色；目标 active |
| reactivateUser      | { user_id }                | User                 | admin 角色；目标 suspended |
| deleteUser          | { user_id, confirm: true } | { success }          | admin 角色；目标 suspended |

> `deleteUser` 为软删除（status → deleted），关联数据保留 90 天后由清理任务物理删除。操作需 `confirm: true` 双重确认。

### 6.2 Queries (读操作)

| Query              | Input          | Output Schema    | 缓存策略           |
| ------------------ | -------------- | ---------------- | ------------------ |
| getCurrentUser     | (from token)   | User + Profile   | 无缓存（实时）     |
| getProfile         | (from token)   | UserProfile      | 短 TTL             |

### 6.3 Events (发出的事件)

| Event                       | Payload Schema              | 触发条件             |
| --------------------------- | --------------------------- | -------------------- |
| user.registered             | { user_id, email }          | 新用户注册           |
| user.logged_in              | { user_id }                 | 用户登录             |
| user.logged_out             | { user_id }                 | 用户登出             |
| user.profile.updated        | { user_id, changed_fields } | Profile 更新         |
| user.password.changed       | { user_id }                 | 密码修改（含重置）   |
| user.password_reset.requested | { user_id, email }        | 请求密码重置         |
| user.onboarding.completed   | { user_id }                 | Onboarding 完成      |
| user.status.changed         | { user_id, old, new }       | 账户状态变更         |

## 7. Inbound Dependencies

| 依赖模块     | 依赖内容               | 通信方式           |
| ------------ | ---------------------- | ------------------ |
| (无)         | 本模块无 inbound 依赖  | —                  |

## 8. Outbound Dependencies

| 目标模块          | 提供内容               | 通信方式           |
| ----------------- | ---------------------- | ------------------ |
| Audit & Ops       | AuditEvent（登录、注册等）| 事件写入         |
| 所有业务模块      | UserContext（通过 middleware）| 请求注入       |

## 9. State Machine

### User.status

```
                 register
    (none) ──────────────> active
                              │
                   suspend    │    reactivate
              ┌───────────────▼────────────────┐
              │         suspended              │
              └───────────────┬────────────────┘
                              │ delete
                              ▼
                           deleted
```

### User.onboarding_status

```
    pending ──> in_progress ──> completed
```

## 10. Error Modes

> 错误码与 CC-10 全局注册表对齐。E1001-E1006 含义以 CC-10 §1.3 为权威来源。

| 错误场景               | 错误码   | HTTP | 处理策略                     |
| ---------------------- | -------- | ---- | ---------------------------- |
| JWT 无效或过期         | E1001    | 401  | 尝试 refresh token           |
| 权限不足               | E1002    | 403  | 返回所需权限信息             |
| 用户已被停用           | E1003    | 403  | 提示联系管理员               |
| Refresh token 过期     | E1004    | 401  | 要求重新登录                 |
| 账户不存在             | E1005    | 404  | 提示注册                     |
| 密码错误               | E1006    | 401  | 返回通用错误（不泄露详情），计入失败次数 |
| Email 已注册           | E1007    | 409  | 返回 conflict                |
| 密码不符合策略         | E1008    | 422  | 返回密码要求说明             |
| Onboarding 状态非法转换 | E1009   | 409  | 返回当前状态与合法转换       |
| 密码重置 token 无效/过期 | E1013  | 401  | 提示重新请求重置             |

## 11. Quality Constraints

- **性能**：login / register < 300ms p95
- **安全**：密码使用 Argon2id hash；JWT 含过期时间；refresh token 单次使用
- **可用性**：认证服务不可用时，整个系统不可用（critical path）
- **隔离**：每个请求必须解析并注入 user_id，后续查询必须 filter by user_id
- **可测试性**：
  - 单元测试：JWT 签发/验证、Argon2id hash/verify、refresh token 轮换逻辑
  - 集成测试：完整 login → JWT → 受保护端点 → refresh → logout 流程（使用真实 DB）
  - 安全测试：伪造 JWT、过期 token、重放 refresh token 等负面场景
  - Mock 策略：提供 `TestAuthMiddleware` 注入固定 user_id，供其他模块测试使用
  - Fixture：`packages/testing/fixtures/users.ts` 提供预设用户（普通用户 + admin）

## 12. Authorization Model

> **覆盖 QAR Gap**: G-03-01 (RBAC/权限模型), 补充 §2 中"授权"职责的具体实现。

### 12.1 Role 定义

| Role | 描述 | 分配方式 |
|------|------|----------|
| `user` | 普通用户 — 只能访问自己的数据 | 注册时自动分配 |
| `admin` | 管理员 — 可访问系统管理功能 | 手动分配（DB seed 或 admin 操作） |

> **v3 初期只需 2 个角色**。若未来需要更细粒度（如 `viewer`, `editor`, `premium`），可扩展为基于 permission 的模型。

### 12.2 Permission 矩阵

> **职责边界声明（MOD-009）**：M-02 **定义**权限规则（本矩阵），但**执行**权限检查分布在各模块的 service 层。具体职责分工：
> - **M-02 负责**：认证（JWT 签发/验证）、会话管理、用户状态管理、角色定义
> - **各业务模块负责**：在自身 service 层执行 `assertOwnership()`，确保 `WHERE user_id = :current_user_id`
> - **共享 middleware 负责**：Layer 1 认证 + Layer 2 角色检查（§12.4），由 `packages/auth` 提供
> - **不属于 M-02**：细粒度业务权限（如"策略是否可修改"由 M-03 根据状态机判断，非 RBAC 问题）

| 资源域 | 操作 | user | admin | 说明 |
|--------|------|------|-------|------|
| **Own Data** (strategy, task, portfolio, report) | CRUD | ✅ 仅 own | ✅ 所有用户 | user 只能操作 user_id = self 的数据 |
| **Profile** | read / update | ✅ 仅 own | ✅ 所有用户 | |
| **Execution Intent** | create / approve | ✅ 仅 own | ❌ 不可代审批 | Human-in-Loop 不可绕过 |
| **Community** (公开策略) | read | ✅ | ✅ | 公开数据 |
| **Community** (发布/撤回) | write | ✅ 仅 own | ✅ 可撤回任何 | admin 可处理违规内容 |
| **Prompt Registry** | read | ❌ | ✅ | 仅 admin 管理 |
| **Prompt Registry** | register / deactivate | ❌ | ✅ | |
| **User Management** | suspend / reactivate | ❌ | ✅ | |
| **System Config** | read / update | ❌ | ✅ | |
| **Audit Logs** | read (all users) | ❌ | ✅ | user 只能看自己的 |

### 12.3 数据隔离规则 — 100% 覆盖清单

**原则**：所有数据库查询必须包含 `WHERE user_id = :current_user_id` 条件（admin 除外）。

| 模块 | 表 | 隔离字段 | 强制方式 |
|------|-----|----------|----------|
| Strategy | strategy, strategy_version | user_id | service 层 filter |
| Tactic & Task | tactic, task, daily_task | user_id | service 层 filter |
| Portfolio | portfolio, position, execution_intent, order_request, order_result | user_id | service 层 filter |
| Market Intelligence | market_snapshot, news_item, sentiment_snapshot | 全局（无 user_id） | 公共数据，无需隔离 |
| Reporting | report, report_version | user_id | service 层 filter |
| AI Orchestration | ai_run | actor_id (= user_id) | service 层 filter |
| Audit & Ops | audit_event | user_id | user 只看自己；admin 看所有 |
| Connector Hub | connector_account, connector_action | user_id | service 层 filter |
| Community | community_strategy (published) | 作者 user_id | 读取公开；写/删限作者或 admin |

### 12.4 授权 Middleware 实现

```typescript
// 三层授权检查
// Layer 1: 认证 (auth middleware — 已有)
//   → 解析 JWT → 注入 UserContext { user_id, role }

// Layer 2: 角色检查 (route-level)
function requireRole(...roles: Role[]) {
  return (req: Request, reply: Reply) => {
    if (!roles.includes(req.userContext.role)) {
      throw new ForbiddenError('E1010', 'Insufficient role');
    }
  };
}

// Layer 3: 数据所有权检查 (service-level)
function assertOwnership(resourceUserId: string, currentUserId: string, role: Role) {
  if (role !== 'admin' && resourceUserId !== currentUserId) {
    throw new ForbiddenError('E1011', 'Access denied: not resource owner');
  }
}
```

**路由注册示例：**

```typescript
// 普通用户路由 — 隐式 user_id 过滤
app.get('/api/strategies', { preHandler: [authMiddleware] }, getStrategies);

// Admin 路由 — 显式角色检查
app.post('/api/prompts', { preHandler: [authMiddleware, requireRole('admin')] }, registerPrompt);
app.put('/api/users/:id/status', { preHandler: [authMiddleware, requireRole('admin')] }, updateUserStatus);
```

### 12.5 新增错误码

| 错误场景 | 错误码 | HTTP | 处理策略 |
|----------|--------|------|----------|
| 角色不足 | E1010 | 403 | 返回 forbidden |
| 非资源所有者 | E1011 | 403 | 返回 forbidden |
| Admin 尝试代审批 | E1012 | 403 | Human-in-Loop 不可代理 |

---

## 13. JWT Lifecycle

> **覆盖 QAR Gap**: G-03-03 (JWT 刷新与轮换策略)

### 13.1 Token 结构

#### Access Token (JWT)

```json
{
  "header": { "alg": "HS256", "typ": "JWT" },
  "payload": {
    "sub": "user_id",
    "role": "user",
    "iat": 1710200000,
    "exp": 1710200900
  }
}
```

| 字段 | 值 | 说明 |
|------|-----|------|
| 算法 | HS256 | HMAC-SHA256，密钥存储在 Cloudflare Secrets |
| 算法强制 | **验证时显式指定 `algorithms: ['HS256']`** | 防止 `alg: none` 和 RS/HS 混淆攻击 |
| TTL | **15 分钟** | 短寿命，减少泄露窗口 |
| 存储 | httpOnly cookie | 防 XSS 读取 |

#### JWT 安全加固

| 安全措施 | 规则 | 说明 |
|----------|------|------|
| 算法锁定 | 验证时 **必须** 显式传入 `algorithms: ['HS256']` | 拒绝 header 中的任何其他 alg（含 `none`） |
| 密钥轮换 | 支持双密钥验证（新旧 key 并行 24h）| 通过 `JWT_SECRET` + `JWT_SECRET_PREVIOUS` 环境变量 |
| 轮换流程 | 1. 设置新 `JWT_SECRET`，旧值写入 `JWT_SECRET_PREVIOUS`<br>2. 签发使用新 key，验证两个 key 都尝试<br>3. 24h 后清除 `JWT_SECRET_PREVIOUS` | 确保在途 token 不因轮换失效 |
| 签发者绑定 | JWT payload 包含 `iss: "intellinvest"` | 验证时检查 `iss` 匹配 |
| 受众绑定 | JWT payload 包含 `aud: "intellinvest-api"` | 验证时检查 `aud` 匹配 |
| JTI 可选 | M6+ 引入 `jti`（JWT ID）用于精确撤销 | 初期依赖短 TTL 策略 |

#### Refresh Token

| 字段 | 值 | 说明 |
|------|-----|------|
| 格式 | 不透明随机字符串 (64 bytes, hex) | 非 JWT，不含 payload |
| TTL | **7 天** | 长期凭证 |
| 存储 | httpOnly cookie (单独 path: `/api/auth/refresh`) | 缩小暴露面 |
| 使用次数 | **单次使用** | 使用后签发新 refresh token（rotation） |

### 13.2 Token 生命周期

```
                        ┌─────────────────────────┐
                        │        Login            │
                        │  email + password       │
                        └───────────┬─────────────┘
                                    │
                                    ▼
                        ┌─────────────────────────┐
                        │  签发 access_token (15m) │
                        │  签发 refresh_token (7d) │
                        │  存储 refresh_token hash │
                        │  到 DB                   │
                        └───────────┬─────────────┘
                                    │
                                    ▼
                        ┌─────────────────────────┐
                        │  正常请求               │
                        │  → access_token 校验    │
                        └───────────┬─────────────┘
                                    │ access_token 过期
                                    ▼
                        ┌─────────────────────────┐
                        │  POST /api/auth/refresh  │
                        │  → 验证 refresh_token    │
                        │  → 签发新 access_token   │
                        │  → 签发新 refresh_token  │  ← Rotation
                        │  → 废弃旧 refresh_token  │
                        └───────────┬─────────────┘
                                    │ refresh_token 过期 or 失效
                                    ▼
                        ┌─────────────────────────┐
                        │  强制重新登录           │
                        └─────────────────────────┘
```

### 13.3 Refresh Token Rotation

| 步骤 | 操作 | 说明 |
|------|------|------|
| 1 | 客户端发送 refresh_token | Cookie 自动携带 |
| 2 | 服务端查找 token hash 在 DB 中的记录 | 未找到 → 401 |
| 3 | 验证 token 未过期 | 过期 → 401 |
| 4 | **删除旧 refresh_token 记录** | 单次使用 |
| 5 | 签发新 access_token + 新 refresh_token | Rotation |
| 6 | **新 refresh_token hash 写入 DB** | 原子操作 |
| 7 | 返回新 token（Set-Cookie） | |

### 13.4 Token 撤销

| 场景 | 撤销方式 |
|------|----------|
| 用户主动登出 | 删除 DB 中该用户所有 refresh_token 记录 |
| 管理员封禁用户 | 删除 DB 中该用户所有 refresh_token 记录 |
| 密码修改 | 删除 DB 中该用户所有 refresh_token 记录 |
| Access token 泄露 | 等待 15min 自然过期（短 TTL 策略） |
| Refresh token 泄露 | Rotation 确保旧 token 已失效；如怀疑泄露，强制 revoke all |

> **决策**：不使用 token blacklist（JTI revocation list）。理由：access token TTL 仅 15 分钟，风险窗口小。如需更严格的即时撤销，M6 阶段可引入 Redis-based blacklist。

### 13.5 Logout 流程

```
POST /api/auth/logout
    │
    ├─ 从 cookie 获取 access_token → 解析 user_id
    ├─ 删除 DB 中该用户所有 refresh_token 记录
    ├─ 清除 access_token cookie (Set-Cookie: max-age=0)
    ├─ 清除 refresh_token cookie (Set-Cookie: max-age=0)
    ├─ emit: user.logged_out { user_id }
    └─ 返回 { success: true }
```

### 13.6 Password Reset 流程

```
1. 请求重置
   POST /api/auth/forgot-password { email }
       │
       ├─ 查找用户（不存在也返回 success，防枚举）
       ├─ 生成 reset_token (64 bytes, hex) + 存储 hash + 30min TTL
       ├─ 发送重置邮件（通过 Connector Hub → Gmail API）
       ├─ emit: user.password_reset.requested
       └─ 返回 { success: true }

2. 执行重置
   POST /api/auth/reset-password { reset_token, new_password }
       │
       ├─ 验证 reset_token hash + TTL
       │   ├─ 无效 → E1013 (invalid reset token)
       │   └─ 有效 → 继续
       ├─ 校验密码策略 → 不合规 → E1008
       ├─ 更新 password hash (Argon2id)
       ├─ 删除该用户所有 refresh_token（强制所有设备重新登录）
       ├─ 删除 reset_token 记录
       ├─ emit: user.password.changed
       └─ 返回 { success: true }
```

### 13.5 Cookie 安全属性

```typescript
// access token cookie
{
  name: 'access_token',
  httpOnly: true,
  secure: true,         // HTTPS only
  sameSite: 'Lax',      // 允许顶级导航携带
  path: '/',            // 所有 API 路径
  maxAge: 15 * 60,      // 15 minutes
}

// refresh token cookie
{
  name: 'refresh_token',
  httpOnly: true,
  secure: true,
  sameSite: 'Strict',   // 仅同源请求携带
  path: '/api/auth/refresh',  // 仅刷新端点可读
  maxAge: 7 * 24 * 60 * 60,   // 7 days
}
```

### 13.6 Refresh Token 数据模型

```sql
CREATE TABLE refresh_token (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,   -- SHA-256 hash
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_agent TEXT,                    -- 可选：设备识别
  ip_address TEXT                     -- 可选：安全审计
);

CREATE INDEX idx_refresh_token_user ON refresh_token(user_id);
CREATE INDEX idx_refresh_token_expires ON refresh_token(expires_at);
```

### 13.7 定时清理

- Cron job（每日）清理 `expires_at < now()` 的 refresh_token 记录
- 每用户最多保留 10 个活跃 refresh_token（多设备支持）
- 超过 10 个时，淘汰最早创建的

---

## 14. 安全加固规范

### 14.1 注册与登录防护

| 防护措施 | 规则 | 说明 |
|----------|------|------|
| 注册速率限制 | per-IP: 3 次/小时 | 防止批量注册攻击 |
| 登录速率限制 | per-IP(auth): 5 次/分钟 | 已在 CC-04 §10 定义 |
| 账户锁定 | 连续 10 次失败 → 锁定 30 分钟 | 锁定期内任何密码均返回 E1006 |
| 账户枚举防护 | 注册/重置时不暴露 email 是否已存在 | 注册：返回通用 "请检查邮箱验证"；重置：已在 §13.6 实现 |
| 时序攻击防护 | email 不存在时仍执行 Argon2 空哈希比较 | 确保响应时间一致 |
| 密码策略 | ≥ 8 字符 + 大小写 + 数字 + 不在常见泄露密码库中 | 使用 `zxcvbn` 或 HaveIBeenPwned API (k-anonymity) |

### 14.2 Email 安全

| 措施 | 规则 | 说明 |
|------|------|------|
| 邮件传输 | 通过 Connector Hub → Gmail API（TLS 加密传输） | 不使用 SMTP 明文 |
| 邮件内容 | 密码重置链接使用 HTTPS；链接 30min TTL + 单次使用 | 已在 §13.6 定义 |
| 邮件验证 | M3 引入可选 Email 验证；发送验证链接（同 HTTPS + TTL） | 验证前可登录，验证后解锁高级功能 |
| SPF/DKIM/DMARC | 由域名 DNS 配置确保邮件不可伪造 | 运维配置，非代码层 |

### 14.3 Cookie SameSite 一致性

> CC-04 §8.4.2 定义 OAuth token 使用 `SameSite=Strict`，与 §13.5 access_token 的 `SameSite=Lax` 不同。统一规则如下：

| Cookie | SameSite | 原因 |
|--------|----------|------|
| `access_token` | `Lax` | 允许顶级导航（从外部链接进入时携带） |
| `refresh_token` | `Strict` | 仅同源请求携带，缩小暴露面 |
| OAuth `state` | `Lax` | IdP 回调是跨站顶级导航，需 Lax |

**规则**：所有 cookie 的 SameSite 值以本节为权威；CC-04 §8.4.2 的 Strict 仅适用于 refresh_token。

### 14.4 Admin 操作审计

| 操作 | 审计要求 | 说明 |
|------|----------|------|
| `suspendUser` | AuditEvent + admin_id + reason（必填） | 必须记录封禁原因 |
| `reactivateUser` | AuditEvent + admin_id | — |
| `deleteUser` | AuditEvent + admin_id + confirm:true | 二次确认 + 审计 |
| 查看其他用户数据 | AuditEvent（data_access 类型） | 记录 admin 访问了谁的数据 |
| Prompt Registry 操作 | AuditEvent + 变更前后快照 | before/after_snapshot |

**约束**：所有 admin 操作产生的 AuditEvent 额外标记 `is_admin_action: true`，便于合规审查筛选。

### 14.5 账户删除安全约束

| 约束 | 规则 | 说明 |
|------|------|------|
| 冷静期 | 30 天（已在 CC-18 §4.1 定义） | 期间可取消 |
| 活跃订单检查 | 删除请求前检查是否有 pending ExecutionIntent | 有则拒绝，提示先处理 |
| Connector 断开 | 删除前自动断开所有 Broker 连接 | 防止幽灵账户持有活跃连接 |
| 数据匿名化 | `user_id` → 哈希值；`email`/`display_name` → 清除 | 保留聚合审计数据结构 |
| 外部数据 | 通知 Connector Hub 向 Broker 发送 revoke 请求 | 撤销 API 授权 |
| 社区内容 | 已发布策略标记 `author_deleted: true`，不自动删除 | 保留社区公共内容完整性 |

### 14.6 凭证泄露检测

| 检测场景 | 检测方式 | 响应动作 |
|----------|---------|---------|
| 同一用户异地同时登录 | 比较登录 IP 地理位置差异 | 记录 warning AuditEvent；M6+ 引入邮件通知 |
| 短时间大量 token refresh | 同一 user_id 5 分钟内 > 10 次 refresh | 强制 revoke all tokens + 账户标记可疑 |
| refresh_token 重用检测 | 已使用的 token 再次出现 | **立即 revoke 该用户所有 token**（已在 §13.3 隐含） |

---

## 15. Open Questions

- [ ] 是否需要 OAuth2 社交登录（Google / GitHub）？— 初期不需要，Connector Hub 负责外部 OAuth
- [ ] 是否需要 MFA？— v3 初期不需要，可在 M6 hardening 阶段添加
- [ ] 是否需要 Email 验证？— v3 初期不强制验证（注册即可用），M3 阶段添加可选 email 验证流程
- [ ] Rate limiting 策略？— 登录接口建议 5次/分钟/IP，详见 CC-04 §10
- [x] RBAC 权限模型？— 已在 §12 定义（user + admin 二级模型）
- [x] JWT 刷新与轮换？— 已在 §13 定义（15min access + 7d refresh + rotation）
- [x] JWT 安全加固？— 已在 §13.1 定义（算法锁定 + 密钥轮换 + iss/aud 绑定）
- [x] 注册/登录安全？— 已在 §14.1 定义（枚举防护 + 时序防护 + 账户锁定）
