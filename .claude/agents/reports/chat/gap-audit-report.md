# Chat Gap Audit Report

**审计日期**: 2026-03-24
**状态**: COMPLETE & LIVE
**严重度**: LOW

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| API Base URL | `chat.astro:8` | META TAG | 通过 `<meta>` 注入，非硬编码 |

### (a) 数据库接入
- **ChatPanel**: 完全接入 — `api` client 调用 chat 和 conversation 端点
- **Streaming**: SSE streaming 完全实现
- **所有 17 种卡片**: 通过 `CardRenderer` 动态分发
- **无硬编码数据**

### (b) Interactive 特性
- 完全交互: 消息输入、发送、streaming 接收、卡片操作
- Chat 状态机: useReducer 管理 `SEND_START`, `STREAM_CHUNK`, `STREAM_DONE` 等
- Intent 检测: `detectIntent()` 自动识别用户意图
- 卡片操作: `useCardActions` hook 处理卡片按钮点击

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 会话列表 | 是 | `GET /conversations` 已接入 |
| 消息历史 | 是 | `GET /conversations/:id/messages` 已接入 |
| AI 响应 | 是 | `POST /chat` streaming 已接入 |
| 新建会话 | 是 | `POST /conversations` 已接入 |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
无。Chat 是接入最完整的模块。

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `DELETE /conversations/:id` | 需确认 | **可能闲置** |
| `POST /chat/feedback` | 需确认 | **可能闲置** |

---

## Intent 覆盖度

| Intent 类别 | 已实现 | 详情 |
|-------------|--------|------|
| 基础 (greeting, help, thanks) | 是 | |
| 目标 (goal-setting) | 是 | |
| 策略 (generate/refine) | 是 | |
| 任务 (generate-tasks) | 是 | |
| 组合 (portfolio-review) | 是 | |
| 报告 (generate-report) | 是 | |
| 市场 (analyze-stock, chart-*, sector) | 是 | 6 种图表类型 |
| 情绪 (fear-concern) | 是 | |
| 风险 (risk-analysis) | 是 | |
| 再平衡 (rebalance) | 是 | |

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | LOW | 确认 conversation delete + feedback 端点是否有前端入口 | 补全闲置端点 |
