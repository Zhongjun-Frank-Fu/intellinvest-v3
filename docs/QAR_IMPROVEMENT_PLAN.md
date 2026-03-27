# IntelliInvestment v3 — QAR Improvement Plan

> 基于 QAR_GAP_ANALYSIS.md 的评估结果，本文档定义分阶段改进计划，确保所有质量属性缺口在对应 Milestone 前闭合。

| 字段     | 值           |
| -------- | ------------ |
| 创建日期 | 2026-03-12   |
| 基线     | QAR v0.1.0 + Gap Analysis v0.1.0 |
| 状态     | Active       |

---

## 1. 改进目标

将 Gap Analysis 中的评级提升至目标水平：

| # | Quality Attribute | 当前评级 | 目标评级 | 目标 Milestone |
|---|-------------------|----------|----------|----------------|
| QA-01 | Performance | 🟡 Partial | 🟢 Covered | M1 (数据库+缓存) / M2 (SSR优化) |
| QA-02 | Reliability | 🟢 Covered | 🟢 维持 | — |
| QA-03 | Security | 🟡 Partial | 🟢 Covered | M1 (RBAC) / M2 (Headers+JWT) |
| QA-04 | Auditability | 🟢 Covered | 🟢 维持 | — |
| QA-05 | Modifiability | 🟢 Covered | 🟢 维持 | — |
| QA-06 | Testability | 🟡 Partial | 🟢 Covered | M1 (测试策略) |
| QA-07 | Usability | 🟡 Partial | 🟡→🟢 | M2 (UI States) |
| QA-08 | Observability | 🟡 Partial | 🟢 Covered | M2 (Logging Standard) |
| QA-09 | Scalability | 🟡 Partial | 🟡→🟢 | M1 (DB+Queue) |
| QA-10 | Deployability | 🟡 Partial | 🟢 Covered | M2 (CI/CD) |
| QA-11 | Cost Efficiency | 🟡 Partial | 🟢 Covered | M2 (Token Budget) |
| QA-12 | Accessibility | 🔴 Gap | 🟡 Partial | M2 (基础覆盖) |

---

## 2. Phase 1 — M1 前必须完成（🔴 高风险闭合）

> 目标：闭合所有 4 个 🔴 高风险 Gap，为编码阶段建立完整的技术决策基础。

### 2.1 ADR-004: Database Selection & Performance Strategy

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-01-01, G-02-01, G-03-05, G-09-01, G-10-03 |
| 产出物 | `docs/adr/ADR-004-database-strategy.md` |
| 优先级 | P0 |

**内容要求：**
- 数据库选型决策（PostgreSQL vs D1 vs Turso）及理由
- 连接池策略（pool size, 超时, idle 回收）
- 索引策略（按查询模式定义必需索引）
- 读写分离方案（read replica 预留点）
- ORM / Query Builder 选型（Drizzle vs Kysely vs raw）
- Schema Migration 工具与流程
- 数据加密策略（at-rest, 敏感字段）
- 备份与恢复策略（频率, RTO, RPO）
- 本地开发 vs 生产环境一致性保证

### 2.2 ADR-005: Caching, Queue & Async Job Strategy

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-01-02, G-09-02 |
| 产出物 | `docs/adr/ADR-005-cache-queue-strategy.md` |
| 优先级 | P0 |

**内容要求：**
- 缓存层选型（Cloudflare KV vs Workers Cache API vs 内存 LRU vs Redis）
- 缓存 key 命名规范与 TTL 策略
- 缓存失效与一致性机制
- 异步任务队列选型（Cloudflare Queues vs BullMQ vs custom）
- 调度任务定义（dailyTask 生成、report 定时触发、市场数据刷新）
- 消息格式与 dead letter queue
- 本地开发替代方案

### 2.3 M-02 Spec Update: Authorization Model + JWT Lifecycle

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-03-01, G-03-03 |
| 产出物 | `docs/modules/module-identity-access.md` (更新) |
| 优先级 | P0 |

**新增内容：**
- §13 Authorization Model:
  - Role 定义（user, admin）
  - Permission 矩阵（module × action × role）
  - 授权 middleware 实现模式
  - 数据隔离规则强化（user_id filter 100% 覆盖清单）
- §14 JWT Lifecycle:
  - Access token TTL (15min)
  - Refresh token TTL (7d) + 单次使用 + rotation
  - Token 撤销机制（revocation list 或 short TTL 策略）
  - Cookie 安全属性清单（httpOnly, secure, sameSite, path）

### 2.4 TESTING_STRATEGY.md

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-06-01, G-06-02, G-06-03, G-12-02 |
| 产出物 | `docs/TESTING_STRATEGY.md` |
| 优先级 | P0 |

**内容要求：**
- 测试金字塔定义（unit / integration / e2e 比例）
- 每层的工具选型（Vitest + Testing Library + Playwright）
- 覆盖率目标（per-package 和 global）
- CI 测试 pipeline 阶段定义
- AI 输出质量测试框架（schema validation + snapshot + evaluation dataset）
- Contract Testing 流程（schema CI 校验）
- 无障碍测试集成（axe-core + Lighthouse CI）
- Mock 策略（packages/testing 的 mock factory 规范）
- 性能测试 / 负载测试方案（覆盖 G-01-05）

---

## 3. Phase 2 — M2 前完成（🟡 中风险闭合）

### 3.1 CC-04 Update: Security Headers + Logging Standard + Rate Limiting

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-03-02, G-01-03, G-08-01 |
| 产出物 | `docs/cc/cc-sync-protocols.md` (更新) |
| 优先级 | P1 |

**新增内容：**
- §8 Security Headers: CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy
- §9 Structured Logging Standard: 字段规范 (timestamp, level, module, trace_id, message, context), 格式 (JSON), 级别定义
- §10 Rate Limiting: per-IP, per-user, per-endpoint 策略, 429 响应格式, Retry-After header

### 3.2 M-08 Spec Update: Token Budget + AI Evaluation

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-11-01, G-06-02 |
| 产出物 | `docs/modules/module-ai-orchestration.md` (更新) |
| 优先级 | P1 |

**新增内容：**
- §13 Token Budget Model:
  - per-user daily/monthly 限额
  - per-use_case 基准消耗估算
  - 超限处理流程（soft limit → warning → hard limit → 429）
  - 成本追踪 dashboard 数据源
- §14 AI Output Evaluation:
  - Evaluation dataset 结构（input + expected_output + rubric）
  - 评估指标（schema_compliance, factual_accuracy, actionability）
  - CI 集成策略（定期回归 vs per-prompt-change）

### 3.3 M-01 Spec Update: SSR Performance + Error States + Loading States

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-01-04, G-07-02, G-07-03 |
| 产出物 | `docs/modules/module-web-experience.md` (更新) |
| 优先级 | P1 |

**新增内容：**
- §13 SSR Data Prefetch Pattern: 并行数据加载, streaming SSR, stale-while-revalidate
- §14 Error State UI Patterns: 全局 error boundary, 降级 UI, 重试 UI, offline indicator
- §15 Loading & Skeleton States: AI 生成等待 (streaming progress), 数据加载 (skeleton), 操作提交 (optimistic UI)

### 3.4 CC-14: Notification Strategy (新文档)

| 字段 | 值 |
|------|-----|
| 覆盖 Gap | G-07-04 |
| 产出物 | `docs/cc/cc-notification-strategy.md` |
| 优先级 | P1 |

**内容要求：**
- 通知渠道（in-app, email, push）
- 通知类型矩阵（事件 × 渠道 × 频率）
- 用户偏好控制
- 静默时段与批量合并规则

---

## 4. Phase 3 — M3+ 延后（🟢 低风险）

| Gap ID | 描述 | 计划阶段 | 产出物 |
|--------|------|----------|--------|
| G-02-02 | 灾难恢复计划 | M6 | DR Plan |
| G-04-01 | 审计数据冷归档 | M6 | 归档 SOP |
| G-08-03 | 告警通道配置 | M3 | 运维文档 |
| G-11-02 | 成本估算 | M3 | Cost Model |
| G-12-01 | WCAG 实施细节 | M3 | UI Guidelines |

---

## 5. Gap 覆盖追踪矩阵

| Gap ID | 描述 | 覆盖产出物 | Phase | 状态 |
|--------|------|-----------|-------|------|
| G-01-01 | 数据库性能策略 | ADR-004 | 1 | ✅ |
| G-01-02 | 缓存层定义 | ADR-005 | 1 | ✅ |
| G-01-03 | API Rate Limiting | CC-04 更新 | 2 | ✅ |
| G-01-04 | SSR 数据预取 | M-01 更新 | 2 | ✅ |
| G-01-05 | 负载测试计划 | TESTING_STRATEGY | 1 | ✅ |
| G-02-01 | 数据备份恢复 | ADR-004 | 1 | ✅ |
| G-02-02 | 灾难恢复 | DR Plan | 3 | ⬜ |
| G-03-01 | RBAC 权限模型 | M-02 更新 | 1 | ✅ |
| G-03-02 | Security Headers | CC-04 更新 | 2 | ✅ |
| G-03-03 | JWT 刷新轮换 | M-02 更新 | 1 | ✅ |
| G-03-04 | Secrets 管理 | ADR-004 | 1 | ✅ |
| G-03-05 | 数据加密 | ADR-004 | 1 | ✅ |
| G-04-01 | 审计冷归档 | 归档 SOP | 3 | ⬜ |
| G-06-01 | 测试策略 | TESTING_STRATEGY | 1 | ✅ |
| G-06-02 | AI 质量测试 | M-08 更新 + TESTING_STRATEGY | 1+2 | ✅ |
| G-06-03 | Contract Testing | TESTING_STRATEGY | 1 | ✅ |
| G-06-04 | packages/testing | TESTING_STRATEGY §8 | 1 | ✅ |
| G-07-01 | UX 流程设计 | Figma 原型 | 2 | ⬜ |
| G-07-02 | 错误状态 UI | M-01 更新 | 2 | ✅ |
| G-07-03 | Loading 状态 | M-01 更新 | 2 | ✅ |
| G-07-04 | 通知策略 | CC-14 | 2 | ⬜ |
| G-08-01 | Logging 规范 | CC-04 更新 | 2 | ✅ |
| G-08-02 | 监控基础设施 | ADR-004/005 | 1 | ✅ |
| G-08-03 | 告警通道 | 运维文档 | 3 | ⬜ |
| G-09-01 | DB 伸缩 | ADR-004 | 1 | ✅ |
| G-09-02 | 消息队列 | ADR-005 | 1 | ✅ |
| G-10-01 | CI/CD pipeline | TESTING_STRATEGY §4 | 1 | ✅ |
| G-10-02 | 环境策略 | ADR-004/005 | 1 | ✅ |
| G-10-03 | DB 迁移工具 | ADR-004 | 1 | ✅ |
| G-11-01 | Token 预算 | M-08 更新 | 2 | ✅ |
| G-11-02 | 成本估算 | Cost Model | 3 | ⬜ |
| G-12-01 | WCAG 细节 | UI Guidelines | 3 | ⬜ |
| G-12-02 | 无障碍测试 | TESTING_STRATEGY | 1 | ✅ |

---

## 6. 执行顺序

Phase 1 内部的执行顺序（有依赖关系）：

```
1. ADR-004 (Database)        ← 最基础，多个文档依赖数据库决策
     ↓
2. ADR-005 (Cache & Queue)   ← 依赖 DB 选型确定缓存配合策略
     ↓
3. M-02 Update (Auth + JWT)  ← 需要知道 token 存储位置 (DB)
     ↓
4. TESTING_STRATEGY.md       ← 需要知道所有技术选型来定义测试方案
```

Phase 2 可并行推进（无强依赖）：

```
5. CC-04 Update (Security + Logging + Rate Limit)  ─┐
6. M-08 Update (Token Budget + AI Eval)             ─┤ 并行
7. M-01 Update (SSR + Error/Loading States)         ─┤
8. CC-14 (Notification Strategy)                    ─┘
```
