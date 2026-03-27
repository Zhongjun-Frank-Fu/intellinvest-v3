# Community Gap Audit Report

**审计日期**: 2026-03-24
**状态**: NON-FUNCTIONAL
**严重度**: CRITICAL

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `mockCommunityStrategies` | `community.astro:5` | HARDCODED | 空数组 `[]` |
| `mockLeaderboard` | `community.astro:6` | HARDCODED | 空数组 `[]` |
| `mockDiscussions` | `community.astro:7` | HARDCODED | 空数组 `[]` |
| LeaderboardPanel data | `LeaderboardPanel.tsx:12-18` | HARDCODED | 5 个假用户 (+24.3%, 78% win rate 等) |

### (a) 数据库接入
- **community.astro**: 未接入任何 API — 全部空数组
- **LeaderboardPanel**: 未接入 — 硬编码 5 条假数据
- **CloneDialog**: 无 API 调用 — `handleClone` 仅关闭对话框 + dummy timeout
- **PublishDialog**: 无 API 调用 — `handlePublish` 仅 dummy timeout
- **ReviewForm**: 无 API 调用 — TODO 注释 "API call" (line 22)

### (b) Interactive 特性
- CloneDialog: 有表单（名称、风险偏好）但 **不调用后端**
- PublishDialog: 有表单（描述、标签、可见性）但 **不调用后端**
- ReviewForm: 有表单（评分、评论）但 **不调用后端**
- LeaderboardPanel: 纯展示
- Tab 过滤/排序: 仅前端本地状态

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 社区策略列表 | 后端 `GET /community` 已存在 | **未调用** |
| 发布策略 | 后端 `POST /community/publish` 已存在 | **未调用** |
| 克隆策略 | 后端 `POST /community/:id/clone` 已存在 | **未调用** |
| 提交评价 | 后端 `POST /community/:id/reviews` 已存在 | **未调用** |
| 排行榜 | **无后端端点** | **硬编码 + 无后端** |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps (CRITICAL — 全部断裂)
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 社区策略列表 | `GET /community` (routes.ts:28) | **已存在但完全未调用** |
| 策略详情 | `GET /community/:id` (routes.ts:46) | **已存在但未调用** |
| 发布策略 | `POST /community/publish` (routes.ts:57) | **已存在但 PublishDialog 不调用** |
| 下架策略 | `DELETE /community/:id` (routes.ts:82) | **已存在但无 UI** |
| 评价列表 | `GET /community/:id/reviews` (routes.ts:106) | **已存在但未调用** |
| 提交评价 | `POST /community/:id/reviews` (routes.ts:118) | **已存在但 ReviewForm 不调用** |
| 克隆策略 | `POST /community/:id/clone` (routes.ts:147) | **已存在但 CloneDialog 不调用** |
| **排行榜** | **不存在** | **前端硬编码 + 无后端端点** |

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `GET /community` | 无 | **闲置** |
| `GET /community/:id` | 无 | **闲置** |
| `POST /community/publish` | 无 | **闲置** |
| `DELETE /community/:id` | 无 | **闲置** |
| `GET /community/:id/reviews` | 无 | **闲置** |
| `POST /community/:id/reviews` | 无 | **闲置** |
| `POST /community/:id/clone` | 无 | **闲置** |

**全部 7 个后端端点均已实现但前端 0 个调用**。

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | CRITICAL | community.astro 接入 `GET /community` 替换空数组 | 社区策略列表可见 |
| 2 | CRITICAL | PublishDialog 接入 `POST /community/publish` | 发布功能生效 |
| 3 | CRITICAL | CloneDialog 接入 `POST /community/:id/clone` | 克隆功能生效 |
| 4 | CRITICAL | ReviewForm 接入 `POST /community/:id/reviews` | 评价功能生效 |
| 5 | HIGH | LeaderboardPanel 改为从 API 获取或新建排行榜端点 | 排行榜真实化 |
| 6 | HIGH | 新建 `GET /community/leaderboard` 后端端点 | 支持排行榜 API |
| 7 | MEDIUM | 增加下架功能 UI 调用 `DELETE /community/:id` | 完整社区管理 |
