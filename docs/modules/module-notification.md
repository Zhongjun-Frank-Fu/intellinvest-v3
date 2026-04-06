# Module: Notification (M-14)

> **关联文档**: [SSOT Matrix S9](../project/SSOT_MATRIX.md) · [M-02 Identity](module-identity-access.md)

## 1. Purpose

管理用户通知的生成、发送、状态追踪和实时推送，支持站内通知和 SSE 流。

## 2. Responsibilities

- 通知列表查询（分页）
- 未读计数
- 单条/全部标记已读
- SSE 实时推送流
- 通知由其他模块的 domain event 触发生成

## 3. Non-Responsibilities

- **不**负责邮件/短信/推送通知（未来扩展）
- **不**负责事件的产生（由各业务模块通过 EventBus 产生）

## 4. Owned Canonical Objects

| Entity       | 描述         | Schema            |
| ------------ | ------------ | ----------------- |
| Notification | 用户通知     | notifications.ts  |

## 5. Public Contracts

### 5.1 Commands

| Command     | Input     | Output         |
| ----------- | --------- | -------------- |
| markRead    | { id }    | Notification   |
| markAllRead | —         | { count }      |

### 5.2 Queries

| Query       | Input          | Output            |
| ----------- | -------------- | ----------------- |
| list        | { page, size } | Notification[]    |
| unreadCount | —              | { count }         |
| stream      | —              | SSE EventSource   |

## 6. Code Location

| Component  | Path                                            |
| ---------- | ----------------------------------------------- |
| Routes     | apps/api/src/modules/notification/routes.ts     |
| Repo       | NotificationRepository                          |
| Endpoints  | 5 (list, unreadCount, markRead, markAllRead, stream) |
