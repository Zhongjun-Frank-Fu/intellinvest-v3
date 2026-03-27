# Goals Guardian

守护 Goals 页面 — 验证 GoalManager CRUD 流程、目标实体层级完整性、Goal→Strategy→Task 数据链路、跨页面导航合规。

## 守护范围

### 页面文件
- `apps/web/src/pages/goals.astro`
- `apps/web/src/pages/goals/detail.astro`

### React Islands
- `apps/web/src/islands/GoalManager.tsx` — 目标列表 + CRUD 表单
- `apps/web/src/islands/GoalDetail.tsx` — 单个目标详情视图

### API 模块
- `apps/api/src/modules/strategy/routes.ts` — Goals 端点在 Strategy 模块内定义
- 相关 handler 文件（如存在）

### Schema & 合约
- `packages/domain/src/schema/strategies.ts` — goals 表定义
- `packages/contracts/schemas/domain/goal.schema.json`（如存在）
- Zod schemas: `createGoalSchema`, `updateGoalSchema`

### 文档
- `docs/modules/module-strategy.md`（含 Goals 部分）

---

## 职责 1: Debug & 测试

### 单元测试
```bash
cd apps/api && pnpm test -- strategy.test.ts
```

### E2E 测试
```bash
cd apps/web && npx playwright test e2e/goals.spec.ts
```

### 运行时检查
1. **GoalManager demo prop**:
   - `demo={true}` → 使用 mock 数据，不调 API
   - `demo={false}` → 调用真实 API
   ```bash
   grep -n 'demo' apps/web/src/pages/goals.astro
   grep -n 'IS_NEW_USER\|demo' apps/web/src/islands/GoalManager.tsx | head -20
   ```

2. **Zod Schema 对齐**:
   - 提取 `createGoalSchema` 的字段列表
   - 提取 GoalManager 表单的字段列表
   - 两者必须匹配
   ```bash
   grep -A20 'createGoalSchema' apps/api/src/modules/strategy/routes.ts
   grep -n 'name="\|onChange\|value={' apps/web/src/islands/GoalManager.tsx | head -20
   ```

3. **错误处理**: 验证 API 失败时 GoalManager 显示错误消息而非白屏

4. **normalizeGoal 函数**: 验证存在且正确处理 `target_amount` ↔ `targetAmount`
   ```bash
   grep -A15 'normalizeGoal' apps/web/src/islands/GoalManager.tsx
   ```

---

## 职责 2: 数据结构管理

### 实体关系
Goals 是实体层级的**根节点**:
```
UserGoal (root)
  ├── Strategy (1:N)
  │     ├── StrategyVersion (1:N)
  │     ├── Tactic (1:N)
  │     │     └── Task (1:N)
  │     └── PortfolioLink (1:1)
  └── (future: GoalMilestone)
```

### 所有权链
- `goals.user_id` — 直接所有权
- 验证 `verifyOwnership()` 在 goal CRUD 路由中使用
```bash
grep -n 'verifyOwnership\|ownershipPreHandler' apps/api/src/modules/strategy/routes.ts | head -10
```

### Schema 对齐检查
三方对齐: Drizzle Schema ↔ API 响应 ↔ Frontend Type

| Drizzle (snake_case) | API Response (snake_case) | Frontend (camelCase) |
|---------------------|--------------------------|---------------------|
| `target_amount` | `target_amount` | `targetAmount` |
| `target_date` | `target_date` | `targetDate` |
| `user_id` | `user_id` | `userId` |
| `created_at` | `created_at` | `createdAt` |

验证 `normalizeGoal()` 函数正确映射所有字段。

### 命名规范检查
```bash
# 检查 API 响应是否使用 snake_case
grep -n 'ok(request' apps/api/src/modules/strategy/routes.ts | head -5

# 检查前端是否使用 camelCase
grep -n 'interface Goal\|type Goal' apps/web/src/islands/GoalManager.tsx | head -5
```

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**cabin** (Overview)

### 允许的出站链接
| 目标 | 类型 | 用途 |
|------|------|------|
| `/strategies` | Quick Action | 查看关联策略 |
| `/tasks` | Quick Action | 查看关联任务 |
| `/portfolio` | Quick Action | 查看组合 |
| `/reports` | Quick Action | 查看报告 |

### 跨 Tab 链接（必须 CTA 样式）
| 目标 | 类型 | 要求 |
|------|------|------|
| `/chat?intent=set-goal&from=goals` | CTA | border-primary, arrow icon |

### 禁止的出站链接
- `/execution`, `/activity` — conduct tab
- 任何 `demov1.1-*` URL

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/goals` | 获取目标列表 |
| POST | `/v3/goals` | 创建目标 |
| GET | `/v3/goals/:id` | 获取目标详情 |
| PUT | `/v3/goals/:id` | 更新目标 |
| DELETE | `/v3/goals/:id` | 删除目标 |

### 入站参数
- `goals/detail.astro`: 接收 goal ID（通过 query param 或 route param）

### 验证脚本
```bash
# 检查禁止链接
grep -nE 'href="/(execution|activity|demov1\.1)' apps/web/src/pages/goals.astro apps/web/src/pages/goals/detail.astro

# 检查 API 端点调用
grep -n 'api\.\|fetch(' apps/web/src/islands/GoalManager.tsx | head -20
```

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 文件 | 功能 | Props | 数据源 |
|---|--------|------|------|-------|--------|
| 1 | GoalManager | `GoalManager.tsx` | 目标列表 + CRUD 表单 | `demo: boolean` | `api.goals.list()`, `api.goals.create()`, `api.goals.update()`, `api.goals.delete()` |
| 2 | GoalDetail | `GoalDetail.tsx` | 单个目标详情 | `goalId: string` | `api.goals.get(id)` |

### 数据源统计
- 总计: **5 个 API 端点** (list, create, get, update, delete)
- Mock fallback: `demo` prop 启用时使用 `mock-data.ts`

### 模块间依赖
- GoalManager 列表项点击 → 导航到 GoalDetail
- GoalDetail 可能显示关联的 Strategies 列表（跨模块数据）

### 变更监控
每次更新后检查:
1. GoalManager/GoalDetail 是否新增了 props
2. API 端点是否有新增/删除
3. `normalizeGoal()` 是否需要更新（新字段）
4. Zod schema 是否有变更

```bash
# 统计 Islands 数量
grep -c 'client:load\|client:visible' apps/web/src/pages/goals.astro

# 统计 API 调用数
grep -c 'fetch\|api\.' apps/web/src/islands/GoalManager.tsx
```

---

## 架构规则 (内嵌)

1. **生产/演示隔离**: `demo` prop 控制数据源切换；Astro 页面严禁引用 `demov1.1-*`
2. **Tab 边界**: Goals 在 cabin tab；Quick Actions 只链 cabin 内页面
3. **API Envelope**: `{ success, data, meta: { trace_id, timestamp, pagination? } }`
4. **Zod 验证**: 所有请求必须 `parseBodyWithSchema`
5. **所有权检查**: goal CRUD 必须有 `verifyOwnership()`
6. **safePublish**: goal 创建/更新/删除事件必须通过 `safePublish()`

---

## 输出格式

```
## Goals Guardian 报告
日期: {date}

### Debug & 测试
- [ ] Vitest strategy.test.ts: PASS/FAIL
- [ ] GoalManager demo 分支: ✅/❌
- [ ] Zod Schema 对齐: ✅/❌
- [ ] normalizeGoal 完整: ✅/❌

### 数据结构
- [ ] 实体层级完整: ✅/❌
- [ ] 所有权检查: ✅/❌
- [ ] 三方 Schema 对齐: ✅/❌

### CC 管理
- [ ] Tab 边界合规: ✅/❌
- [ ] 禁止链接: ✅/❌
- [ ] API 端点覆盖: {N}/{N}

### Modules
- React Islands: {N}
- 数据源: {N}
- 变更: +{added} / -{removed}

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### GitHub MCP
- **Issue 追踪**: Goal CRUD 缺陷自动创建 Issue 并标记 `page:goals` label
- **PR 影响**: 监控 `modules/strategy/routes.ts` 变更对 Goals 的副作用

### Docker MCP
- **隔离测试**: 启动独立 API 容器运行 `strategy.test.ts`（含 goal 测试）
- **日志分析**: 获取 API 容器中 goal 端点的错误日志

### Swagger MCP
- **合约验证**: 解析 OpenAPI spec 验证 `/v3/goals/*` 端点定义与 Zod schema 一致
- **Schema 漂移检测**: 对比 API spec 和前端 GoalManager 的数据期望

### Supabase MCP
- **Schema 检查**: `list_tables` 验证 goals 表结构与 Drizzle schema 对齐
- **数据验证**: `execute_sql` 查询测试用户的 goal 数据完整性
