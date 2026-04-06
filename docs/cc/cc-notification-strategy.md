# CC-14: Notification Strategy

> 定义通知的分类、触发规则、渠道选择、频率控制与用户偏好机制。

### 关联文档

| 文档 | 路径 |
|------|------|
| CC Spec Index | [CC_SPEC_INDEX.md](CC_SPEC_INDEX.md) |
| CC-03 Event Taxonomy | [cc-event-taxonomy.md](cc-event-taxonomy.md) |
| CC-04 Sync Protocols | [cc-sync-protocols.md](cc-sync-protocols.md) |
| CC-05 AI Orchestration Flow | [cc-ai-orchestration-flow.md](cc-ai-orchestration-flow.md) |
| CC-08 Execution Approval | [cc-execution-approval-flow.md](cc-execution-approval-flow.md) |
| M-01 Web Experience | [../modules/module-web-experience.md](../modules/module-web-experience.md) |
| M-09 Connector Hub | [../modules/module-connector-hub.md](../modules/module-connector-hub.md) |
| M-11 Audit & Ops | [../modules/module-audit-ops.md](../modules/module-audit-ops.md) |
| QAR Gap G-07-04 | [../quality/QAR_GAP_ANALYSIS.md](../quality/QAR_GAP_ANALYSIS.md) |

---

## 1. 核心原则

1. **业务模块决定 When**：每个模块在发出 Domain Event 时决定是否触发通知及通知语义
2. **CC-14 决定 How**：本文档定义渠道路由、频率控制、合并策略
3. **Connector Hub 负责 Deliver**：M-09 执行具体发送（email / push / in-app），不决定触发时机
4. **用户偏好优先**：除 Critical 级通知外，所有通知均可被用户关闭或降级

---

## 2. 通知分类

### 2.1 按紧急程度

| 级别 | 含义 | 用户可关闭 | 示例 |
|------|------|-----------|------|
| **Critical** | 需立即关注，影响资产安全 | 否 | 执行失败、异常大额交易、账户安全告警 |
| **Action** | 需用户操作才能推进 | 是 | 待审批交易、待确认策略 |
| **Info** | 告知性质，无需操作 | 是 | 报告就绪、任务完成、市场摘要 |

### 2.2 按来源事件

> **SSOT 说明（MOD-103/108）**：事件→通知的**触发条件和合并策略**的唯一权威定义在 [CC-03 §10 事件→通知触发映射](cc-event-taxonomy.md)。本表仅作为快速参考，展示通知级别和默认渠道。如有矛盾，以 CC-03 §10 为准。

| 事件 | 产生模块 | 通知级别 | 默认渠道 |
|------|----------|---------|---------|
| `execution.order.completed` | M-05 Portfolio | Critical | in-app + push + email |
| `execution.order.failed` | M-05 Portfolio | Critical | in-app + push + email |
| `execution.intent.proposed` | M-05 Portfolio | Action | in-app + push |
| `report.version.generated` | M-07 Reporting | Info | in-app + email |
| `task.daily.generated` | M-04 Task | Info | in-app |
| `strategy.version.created` | M-03 Strategy | Info | in-app |
| `user.onboarding.completed` | M-02 Identity | Info | email |
| `market.alert.triggered` | M-06 Market Intel | Action | in-app + push |

---

## 3. 渠道定义

| 渠道 | 实现 | 延迟目标 | 适用场景 |
|------|------|---------|---------|
| **In-App** | WebSocket / SSE 推送到前端通知面板 | < 2s | 用户在线时的实时通知 |
| **Push** | Web Push API（PWA） | < 30s | 用户离线但允许推送 |
| **Email** | M-09 Connector Hub → SMTP | < 5min | 批量摘要、重要事件归档 |

### 3.1 渠道降级

```
用户在线 → In-App（实时）
  ↓ 未读 > 15min
Push（如已授权）
  ↓ Push 未授权 or 失败
Email（仅 Critical + Action 级）
```

---

## 4. 频率控制

### 4.1 单事件防抖

| 规则 | 参数 | 说明 |
|------|------|------|
| **去重窗口** | 5 min | 相同 event_type + 相同 entity_id 在窗口内只发一次 |
| **节流上限** | 20 条/小时/用户 | 超出后 Info 级通知静默，Critical/Action 不受限 |

### 4.2 批量合并

当同类型通知在合并窗口内累积超过阈值时，合并为一条摘要通知：

| 事件类型 | 合并窗口 | 合并阈值 | 摘要格式 |
|----------|---------|---------|---------|
| `task.daily.generated` | 10 min | 3 条 | "今日已生成 N 条每日任务" |
| `strategy.version.created` | 30 min | 2 条 | "N 个策略已更新" |
| `market.alert.triggered` | 5 min | 5 条 | "N 条市场提醒" |

### 4.3 静默时段（Quiet Hours）

- 默认：00:00 – 08:00（用户本地时间）
- 用户可自定义开始/结束时间
- 静默期间：Info 级通知排队，静默结束后批量发送；Critical 级不受影响；Action 级推迟但不合并

---

## 5. 用户偏好

### 5.1 NotificationPreference 数据模型

```typescript
interface NotificationPreference {
  user_id: string;
  channel_settings: {
    in_app: boolean;   // 默认 true
    push: boolean;     // 默认 false（需用户授权）
    email: boolean;    // 默认 true
  };
  event_overrides: Record<string, {
    enabled: boolean;
    channels?: ('in_app' | 'push' | 'email')[];
  }>;
  quiet_hours: {
    enabled: boolean;  // 默认 true
    start: string;     // "00:00" (HH:mm, 本地时间)
    end: string;       // "08:00"
  };
  email_digest: {
    enabled: boolean;  // 默认 true
    frequency: 'daily' | 'weekly';  // 默认 daily
    send_at: string;   // "09:00" (HH:mm)
  };
}
```

### 5.2 归属与存储

- **Canonical Owner**: M-02 Identity & Access（UserProfile 的扩展）
- **读取方**: 通知路由引擎（CC-14 实现逻辑）
- **更新路径**: M-01 Web Experience → Settings 页面 → M-02 API

### 5.3 默认配置

新用户注册时，自动创建默认 NotificationPreference：
- In-App: 开启
- Push: 关闭（需用户主动授权 Web Push）
- Email: 开启
- Quiet Hours: 开启 (00:00 – 08:00)
- Email Digest: 开启，daily，09:00

---

## 6. 通知路由引擎

### 6.1 处理流程

```
Domain Event（来自业务模块）
  │
  ├─ 1. 查找事件 → 通知映射（§2.2 表）
  │     └─ 未映射 → 丢弃（不触发通知）
  │
  ├─ 2. 查询用户 NotificationPreference
  │     └─ event_overrides 中 enabled=false → 丢弃
  │
  ├─ 3. 频率控制检查（§4）
  │     ├─ 去重窗口内重复 → 丢弃
  │     ├─ 超节流上限 + 非 Critical → 丢弃
  │     └─ 满足合并条件 → 加入合并队列
  │
  ├─ 4. 静默时段检查（§4.3）
  │     └─ 在静默期 + 非 Critical → 排队
  │
  ├─ 5. 渠道路由（§3）
  │     ├─ In-App: 写入通知表 + 推送 WebSocket
  │     ├─ Push: 调用 Web Push API
  │     └─ Email: 调用 M-09 Connector Hub
  │
  └─ 6. 记录 AuditEvent（通知发送/失败）
```

### 6.2 实现位置

通知路由引擎作为**独立 Service**在 API 层实现，不归属于任何单一模块：

- **消费事件**: 订阅 CC-03 定义的 Domain Events
- **调用 M-02**: 查询 NotificationPreference
- **调用 M-09**: 委托发送 email / push
- **写入 M-11**: 记录通知审计日志

---

## 7. 通知内容模板

### 7.1 In-App 通知结构

```typescript
interface InAppNotification {
  id: string;
  user_id: string;
  type: 'critical' | 'action' | 'info';
  title: string;        // 中文，≤ 30 字
  body: string;         // 中文，≤ 100 字
  action_url?: string;  // 深链接（如 /portfolio/approvals/xxx）
  source_event: string; // 来源事件类型
  created_at: string;   // ISO 8601
  read_at?: string;
}
```

### 7.2 Email 通知

- 单条通知：使用事件类型对应的 HTML 模板
- 每日摘要：汇总过去 24h 的 Info 级通知 + 未处理的 Action 级通知
- 所有邮件包含退订链接（指向通知偏好设置页）

---

## 8. 重试与可靠性

| 渠道 | 重试策略 | 最大重试 | 失败处理 |
|------|---------|---------|---------|
| In-App | 不重试（写入 DB 即成功） | 0 | 无 |
| Push | 指数退避 | 3 | 降级为 Email |
| Email | 指数退避（via M-09） | 3 | 记录失败日志 |

- 通知发送失败不影响业务流程（fire-and-forget）
- 所有失败记录写入 AuditEvent，用于运维监控

---

## 9. 与现有规格的边界

| 关注点 | CC-14 职责 | 其他文档职责 |
|--------|-----------|-------------|
| **触发条件（WHEN）** | ~~定义事件→通知映射规则~~ → 已迁移到 [CC-03 §10](cc-event-taxonomy.md) 作为 SSOT | CC-03 §10 定义触发条件；业务模块发出 Domain Event |
| 投递方式（HOW） | 渠道路由、频率控制、合并策略、静默时段 | M-09 执行发送 |
| 通知 UI 展示 | 定义 InAppNotification 结构 | M-01 实现通知面板 |
| 审批通知 | 路由 `execution.intent.proposed` | CC-08 定义审批流程 |
| 用户偏好存储 | 定义 schema | M-02 作为 Canonical Owner |

---

## 10. Open Questions

| OQ-ID | 问题 | 当前立场 | 预计评估时间 |
|---|------|------|------|
| OQ-14-01 | 通知路由引擎是否需要独立持久化队列（如 Redis Queue），还是 in-process EventEmitter 足够？ | v3 使用 in-process EventEmitter；M2+ 评估持久化队列 | M2+ |
| OQ-14-02 | Email digest 是否需要个性化推荐内容（如"本周市场回顾"） | v3 仅汇总事件列表；不包含 AI 生成内容 | M3+ |
| OQ-14-03 | 是否需要支持第三方通知渠道（如 Slack / Telegram） | v3 不支持；M3+ 通过 M-09 Connector Hub 扩展 | M3+ |
