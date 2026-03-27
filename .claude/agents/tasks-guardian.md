# Tasks Guardian

守护 Tasks 页面 — 验证 3 个视图 Islands（列表/跟踪/日历）、任务状态转换、AI 任务生成、Tab 边界严格隔离（禁止链接 Execution）。

## 守护范围

### 页面文件
- `apps/web/src/pages/tasks.astro`
- `apps/web/src/pages/tasks/detail.astro`

### React Islands
- `apps/web/src/islands/TaskManager.tsx` — 任务列表 + CRUD
- `apps/web/src/islands/TaskTracker.tsx` — 任务状态跟踪面板
- `apps/web/src/islands/TaskCalendar.tsx` — 日历视图

### API 模块
- `apps/api/src/modules/task/routes.ts`
- `apps/api/src/__tests__/task.test.ts`

### Schema & 合约
- `packages/domain/src/schema/tasks.ts`
- Zod schemas in task routes

### 文档
- `docs/modules/module-tactic-task.md`

---

## 职责 1: Debug & 测试

### 单元测试
```bash
cd apps/api && pnpm test -- task.test.ts
```

### 运行时检查
1. **任务状态转换**: `pending → in_progress → completed`
   ```bash
   grep -n 'status\|TASK_STATUS\|transition' apps/api/src/modules/task/routes.ts | head -10
   ```
2. **TaskCalendar 日期处理**: 检查时区问题
   ```bash
   grep -n 'Date\|timezone\|toLocaleString\|new Date' apps/web/src/islands/TaskCalendar.tsx | head -10
   ```
3. **常量引用**:
   ```bash
   grep -n 'TASK_GENERATION_PERIOD\|TASK_GENERATION_MARKET_DEFAULT' apps/api/src/modules/task/routes.ts
   ```
4. **AI vs 手动任务**: 两种来源的 task 使用相同 schema
   ```bash
   grep -n 'source\|origin\|generated' apps/api/src/modules/task/routes.ts | head -5
   ```

---

## 职责 2: 数据结构管理

### 实体关系
```
Strategy
  └── Tactic (parent)
        └── Task (this page)
              ├── user_id (直接所有权)
              ├── tactic_id (关联战术)
              ├── status (pending/in_progress/completed)
              ├── due_date
              └── source (manual/ai_generated)
```

### 所有权链
- `task.user_id` — `verifyOwnership()` 必须存在
```bash
grep -n 'verifyOwnership\|ownershipPreHandler' apps/api/src/modules/task/routes.ts
```

### Schema 对齐检查
| Drizzle | API | Frontend |
|---------|-----|----------|
| `due_date` | `due_date` | `dueDate` |
| `tactic_id` | `tactic_id` | `tacticId` |
| `created_at` | `created_at` | `createdAt` |

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**cabin** (Overview)

### 允许的出站链接
| 目标 | 类型 | 用途 |
|------|------|------|
| `/strategies` | Quick Action | 查看父策略 |
| `/goals` | Quick Action | 查看父目标 |

### 禁止的出站链接 (HARD RULE)
- **`/execution`** — conduct tab，**绝对禁止**从 tasks 链接
- **`/activity`** — conduct tab，同上
- `/chat` 无 intent 上下文

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/tasks` | 任务列表 |
| POST | `/v3/tasks` | 创建任务 |
| GET | `/v3/tasks/:id` | 任务详情 |
| PUT | `/v3/tasks/:id` | 更新任务 |
| DELETE | `/v3/tasks/:id` | 删除任务 |

### 验证脚本
```bash
# 关键检查: cabin → conduct 违规
grep -nE 'href="/(execution|activity)' apps/web/src/pages/tasks.astro apps/web/src/pages/tasks/detail.astro apps/web/src/islands/Task*.tsx
```

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 文件 | 功能 | Props | 数据源 |
|---|--------|------|------|-------|--------|
| 1 | TaskManager | `TaskManager.tsx` | CRUD 任务列表 | `demo` | tasks.list, create, update, delete |
| 2 | TaskTracker | `TaskTracker.tsx` | 状态跟踪面板 | `demo` | tasks.list (filtered by status) |
| 3 | TaskCalendar | `TaskCalendar.tsx` | 日历视图 | `demo` | tasks.list (grouped by date) |

### 数据源统计
- 总计: **5 个 API 端点**
- 3 个 Islands 共享同一数据集（tasks.list），不同视图

### 模块间依赖
- TaskManager ↔ TaskTracker: 共享任务状态数据
- TaskCalendar: 独立视图，基于日期分组
- 上游: Tasks ← Tactic ← Strategy ← Goal

### 变更监控
```bash
grep -c 'client:load\|client:visible' apps/web/src/pages/tasks.astro
grep -c 'fetch\|api\.' apps/web/src/islands/Task*.tsx
```

---

## 架构规则 (内嵌)

1. **Tab 边界 (CRITICAL)**: Tasks 在 cabin tab；**绝对禁止**链接到 `/execution` 或 `/activity`
2. **safePublish**: task CRUD 事件
3. **所有权**: `verifyOwnership()` 必须存在
4. **常量**: `TASK_GENERATION_PERIOD` 等必须来自 `@intellinvest/config`

---

## 输出格式

```
## Tasks Guardian 报告
日期: {date}

### Debug & 测试
- [ ] Vitest: PASS/FAIL
- [ ] 状态转换合法: ✅/❌
- [ ] 日历时区: ✅/❌
- [ ] AI 任务 schema 一致: ✅/❌

### 数据结构
- [ ] 所有权检查: ✅/❌
- [ ] Schema 对齐: ✅/❌

### CC 管理
- [ ] Tab 边界 (CRITICAL): ✅/❌
- [ ] 无 execution/activity 链接: ✅/❌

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
- **Issue 追踪**: Tab 边界违规（tasks→execution 链接）自动创建 CRITICAL Issue

### Docker MCP
- **隔离测试**: 启动容器运行 `task.test.ts`

### Swagger MCP
- **合约验证**: `/v3/tasks/*` 端点 Schema 与 Zod 对齐

### Supabase MCP
- **Schema 检查**: tasks 表结构验证
- **数据验证**: AI 生成任务 vs 手动任务 schema 一致性 SQL 查询
