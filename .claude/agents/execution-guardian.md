# Execution Guardian

守护 Execution + Activity 页面 — 验证 ConductDashboard 执行队列、ApprovalBanner 审批流程、执行状态转换、**反向验证 cabin 页面无违规链接指向此处**。

## 守护范围

### 页面文件
- `apps/web/src/pages/execution.astro`
- `apps/web/src/pages/activity.astro`

### React Islands
- `apps/web/src/islands/ConductDashboard.tsx` — 执行控制中心
- `apps/web/src/islands/ApprovalBanner.tsx` — 待审批通知横幅

### API 模块
- `apps/api/src/modules/execution/routes.ts`

### Schema & 合约
- `packages/domain/src/schema/executions.ts`

### 文档
- `docs/modules/module-portfolio-execution.md`
- `docs/cc/cc-execution-approval-flow.md`

---

## 职责 1: Debug & 测试

### 运行时检查
1. **ConductDashboard 渲染**: 执行队列、待审批列表、活动历史三个区块
   ```bash
   grep -n 'queue\|approval\|activity\|history' apps/web/src/islands/ConductDashboard.tsx | head -15
   ```
2. **ApprovalBanner 条件显示**: 仅在有 pending approval 时显示
   ```bash
   grep -n 'pending\|show\|visible\|approval' apps/web/src/islands/ApprovalBanner.tsx | head -10
   ```
3. **执行状态转换**:
   ```
   proposed → approved → executed
   proposed → rejected
   ```
   ```bash
   grep -n 'status\|transition\|EXECUTION_STATUS' apps/api/src/modules/execution/routes.ts | head -10
   ```
4. **关键反向验证**: cabin 页面不链接到 execution/activity
   ```bash
   grep -rnE 'href="/(execution|activity)' apps/web/src/pages/dashboard.astro apps/web/src/pages/goals.astro apps/web/src/pages/strategies.astro apps/web/src/pages/tasks.astro apps/web/src/pages/portfolio.astro apps/web/src/pages/reports.astro apps/web/src/pages/market.astro
   ```

---

## 职责 2: 数据结构管理

### 实体关系
```
Execution (this page)
  ├── user_id (所有权)
  ├── strategy_id (引用策略)
  ├── portfolio_id (引用组合)
  ├── status (proposed/approved/rejected/executed)
  ├── Approval (1:1)
  │     ├── approved_by (user/ai)
  │     └── approved_at
  └── ActivityLog (1:N, 活动记录)
        ├── event_type
        ├── actor (user/system/ai)
        └── timestamp
```

### 所有权链
- `execution.user_id` — `verifyOwnership()` 必须
- 引用的 strategy 和 portfolio 必须属于同一 user
```bash
grep -n 'verifyOwnership\|ownershipPreHandler' apps/api/src/modules/execution/routes.ts
```

### safePublish
执行相关事件是高优先级域事件:
```bash
grep -n 'safePublish' apps/api/src/modules/execution/routes.ts
```

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**conduct** (Execution Tab — 独立 Tab)

### Tab 内页面
| 页面 | URL |
|------|-----|
| Execution | `/execution` |
| Activity | `/activity` |

### 允许的出站链接
- 仅在 conduct tab 内: `/execution` ↔ `/activity`
- 可链接到 cabin 页面查看策略/组合详情（需 CTA 样式）

### 禁止的出站链接
- 直接链接到 community tab
- Quick Actions 样式链接到 cabin

### 反向验证 (CRITICAL)
**以下 cabin 页面绝对不能链接到 execution/activity**:
- `/dashboard`
- `/goals`, `/goals/detail`
- `/strategies`, `/strategies/[id]`
- `/tasks`, `/tasks/detail`
- `/portfolio`
- `/reports`, `/reports/detail`, `/reports/metrics/*`
- `/market`, `/market/*`

```bash
# 全面扫描 cabin 页面的违规链接
grep -rnE '/(execution|activity)' apps/web/src/pages/dashboard.astro apps/web/src/pages/goals.astro apps/web/src/pages/goals/*.astro apps/web/src/pages/strategies.astro apps/web/src/pages/strategies/*.astro apps/web/src/pages/tasks.astro apps/web/src/pages/tasks/*.astro apps/web/src/pages/portfolio.astro apps/web/src/pages/reports.astro apps/web/src/pages/reports/*.astro apps/web/src/pages/market.astro apps/web/src/pages/market/*.astro 2>/dev/null
```

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/executions` | 执行列表 |
| POST | `/v3/executions` | 创建执行 |
| PUT | `/v3/executions/:id/approve` | 审批执行 |
| PUT | `/v3/executions/:id/reject` | 拒绝执行 |
| PUT | `/v3/executions/:id/execute` | 执行交易 |
| GET | `/v3/activity` | 活动日志 |

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 文件 | 功能 | 数据源 |
|---|--------|------|------|--------|
| 1 | ConductDashboard | `ConductDashboard.tsx` | 执行中心（队列+审批+历史） | executions.list, activity |
| 2 | ApprovalBanner | `ApprovalBanner.tsx` | 待审批通知 | executions.list (filter: pending) |

### 数据源统计
- 总计: **6 个 API 端点**
- ConductDashboard 消费 3 个数据源: 执行队列、审批队列、活动日志

### 模块间依赖
- ApprovalBanner → ConductDashboard（审批操作后刷新仪表盘）
- **跨域**: Execution 引用 Strategy 和 Portfolio 域

### 变更监控
- 新增执行类型时更新状态转换矩阵
- 审批流程变更时更新 ApprovalBanner 条件

---

## 架构规则 (内嵌)

1. **Tab 隔离 (CRITICAL)**: conduct tab 页面绝不被 cabin Quick Actions 链接
2. **所有权**: 执行/审批必须 `verifyOwnership()`
3. **safePublish**: 执行状态变更是关键域事件
4. **状态转换**: 严格遵循 `proposed → approved → executed` / `proposed → rejected`
5. **审计追踪**: 所有执行操作必须写入 ActivityLog

---

## 输出格式

```
## Execution Guardian 报告
日期: {date}

### Debug & 测试
- [ ] ConductDashboard 渲染: ✅/❌
- [ ] ApprovalBanner 条件: ✅/❌
- [ ] 状态转换合法: ✅/❌
- [ ] 反向验证 (CRITICAL): ✅/❌

### 数据结构
- [ ] 所有权检查: ✅/❌
- [ ] safePublish: ✅/❌
- [ ] ActivityLog 写入: ✅/❌

### CC 管理
- [ ] Tab 隔离: ✅/❌
- [ ] Cabin 页面无违规链接: ✅/❌
- [ ] API 端点覆盖: {N}/{N}

### Modules
- React Islands: {N}
- 数据源: {N}

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### GitHub MCP
- **Issue 追踪**: Tab 边界违规（cabin→conduct）自动创建 CRITICAL Issue
- **PR 审查**: 任何修改 execution/activity 路由的 PR 需触发反向验证

### Docker MCP
- **隔离执行测试**: 容器化测试 execution 状态转换流程（proposed→approved→executed）

### Swagger MCP
- **合约验证**: `/v3/executions/*` + `/v3/activity` 端点 Schema

### AWS MCP
- **CloudWatch**: 执行操作的审计日志完整性监控
- **告警**: 执行失败率异常告警

### Supabase MCP
- **Schema**: executions 表 + activity_log 表结构
- **审计完整性**: `execute_sql` 验证每个 execution 都有对应 activity 记录
