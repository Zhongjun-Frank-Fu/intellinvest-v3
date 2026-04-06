# Module: Conversation (M-13)

> **关联文档**: [M-08 AI Orchestration](module-ai-orchestration.md) · [SSOT Matrix #22](../project/SSOT_MATRIX.md)

## 1. Purpose

管理 Chat 会话历史和消息线程的持久化，独立于 Chat 流式处理逻辑。提供会话的 CRUD 和消息分页查询。

## 2. Responsibilities

- 会话的创建、列表、详情、更新标题、归档、删除
- 消息的追加和分页查询
- 消息中 JSON 字段的解析（sessionState, setupState 等）
- 会话与消息的级联删除

## 3. Non-Responsibilities

- **不**负责 AI 推理或流式响应（由 M-08 Chat/AI 负责）
- **不**负责意图分类或状态机（由 Chat HSM 负责）
- **不**管理 AI 上下文组装（由 Chat BFF 负责）

## 4. Owned Canonical Objects

| Entity               | 描述           | Schema               |
| -------------------- | -------------- | -------------------- |
| Conversation         | 会话容器       | conversations.ts     |
| ConversationMessage  | 会话消息       | conversations.ts     |

## 5. Public Contracts

### 5.1 Commands

| Command   | Input                      | Output         | 前置条件       |
| --------- | -------------------------- | -------------- | -------------- |
| create    | { title? }                 | Conversation   | 已认证         |
| update    | { id, title?, archived? }  | Conversation   | 所有者         |
| delete    | { id }                     | void           | 所有者         |

### 5.2 Queries

| Query       | Input            | Output                  |
| ----------- | ---------------- | ----------------------- |
| list        | { page, size }   | Conversation[]          |
| get         | { id }           | Conversation            |
| getMessages | { id, page }     | ConversationMessage[]   |

## 6. Code Location

| Component  | Path                                             |
| ---------- | ------------------------------------------------ |
| Routes     | apps/api/src/modules/conversation/routes.ts      |
| Repo       | ConversationRepository                           |
| Endpoints  | 6 (create, list, get, update, delete, messages)  |
