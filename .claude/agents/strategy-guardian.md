# Strategy Guardian

守护 Strategy 页面 — 全项目 Island 最多的页面（6个），验证策略 CRUD、AI 生成流程、状态机转换、Strategy↔Portfolio 双向链接、Tactic 子实体管理。

## 守护范围

### 页面文件
- `apps/web/src/pages/strategies.astro`
- `apps/web/src/pages/strategies/[id].astro`
- `apps/web/src/pages/strategies/detail.astro`

### React Islands
- `apps/web/src/islands/StrategyManager.tsx` — 策略列表 + CRUD
- `apps/web/src/islands/StrategyDetail.tsx` — 策略详情
- `apps/web/src/islands/StrategyGallery.tsx` — 策略浏览/发现
- `apps/web/src/islands/StrategyWorkspace.tsx` — 策略编辑工作区
- `apps/web/src/islands/StrategyPortfolioLink.tsx` — 策略↔组合双向链接
- `apps/web/src/islands/TacticList.tsx` — 战术列表（策略子实体）

### API 模块
- `apps/api/src/modules/strategy/routes.ts`
- `apps/api/src/__tests__/strategy.test.ts`

### Schema & 合约
- `packages/domain/src/schema/strategies.ts`
- `packages/domain/src/schema/tactics.ts`
- `packages/contracts/schemas/domain/strategy.schema.json`
- Zod: `createStrategySchema`, `updateStrategySchema`

### 文档
- `docs/modules/module-strategy.md`
- `docs/cc/cc-strategy-task-flow.md`

---

## 职责 1: Debug & 测试

### 单元测试
```bash
cd apps/api && pnpm test -- strategy.test.ts
```

### E2E 测试
```bash
cd apps/web && npx playwright test e2e/strategy.spec.ts
```

### 运行时检查
1. **6 个 Islands 渲染**: 启动页面，验证每个 island 无 console.error
2. **STRATEGY_TRANSITIONS 状态机**: 验证状态转换合法性
   ```bash
   grep -n 'STRATEGY_TRANSITIONS\|status.*=>' apps/api/src/modules/strategy/routes.ts | head -10
   ```
3. **AI 生成流程**:
   ```bash
   grep -n 'checkAiRateLimit\|safePublish\|generate' apps/api/src/modules/strategy/routes.ts | head -10
   ```
4. **动态路由**: `[id].astro` 正确提取 strategy ID
   ```bash
   grep -n 'Astro.params\|params.id' apps/web/src/pages/strategies/\\[id\\].astro
   ```
5. **MAX_STRATEGIES_PER_GOAL**: 验证 API 和 UI 两端都强制执行
   ```bash
   grep -rn 'MAX_STRATEGIES_PER_GOAL' apps/ packages/
   ```

---

## 职责 2: 数据结构管理

### 实体关系
Strategy 是最长实体链的中间节点:
```
Goal (parent)
  └── Strategy
        ├── StrategyVersion (1:N, 版本历史)
        ├── Tactic (1:N, 战术分解)
        │     └── Task (1:N, 具体任务)
        └── PortfolioLink (1:1, 组合绑定)
              └── Portfolio → Position
```

### 所有权链
- `strategy.user_id` — 直接所有权
- `strategy.goal_id` — 必须属于同一 user（级联所有权）
- 验证: 创建 strategy 时检查 goal 所有权
```bash
grep -n 'verifyOwnership\|ownershipPreHandler' apps/api/src/modules/strategy/routes.ts
```

### Schema 对齐检查
关键 JSON 字段 round-trip 验证:
- `asset_allocation` (Record) — API 存储 → 前端展示 → 编辑后回写
- `risk_parameters` (Record) — 同上
- `constraints` (Record) — 同上

```bash
# 检查 JSON 字段定义
grep -n 'asset_allocation\|risk_parameters\|constraints' packages/domain/src/schema/strategies.ts
```

### 命名规范检查
| Drizzle | API | Frontend |
|---------|-----|----------|
| `goal_id` | `goal_id` | `goalId` |
| `asset_allocation` | `asset_allocation` | `assetAllocation` |
| `risk_parameters` | `risk_parameters` | `riskParameters` |

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**cabin** (Overview)

### 允许的出站链接
| 目标 | 类型 | 用途 |
|------|------|------|
| `/goals` | Quick Action | 返回父目标 |
| `/tasks` | Quick Action | 查看关联任务 |
| `/portfolio` | Quick Action | via StrategyPortfolioLink |
| `/reports` | Quick Action | 策略绩效报告 |
| `/market` | Quick Action | 市场数据参考 |

### 跨 Tab 链接（必须 CTA 样式）
| 目标 | 类型 | 要求 |
|------|------|------|
| `/chat?intent=refine-strategy&strategy_id=X` | CTA | border-primary, arrow icon |

### 禁止的出站链接
- `/execution`, `/activity` — conduct tab

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/strategies` | 策略列表 |
| POST | `/v3/strategies` | 创建策略 |
| GET | `/v3/strategies/:id` | 策略详情 |
| PUT | `/v3/strategies/:id` | 更新策略 |
| DELETE | `/v3/strategies/:id` | 删除策略 |
| POST | `/v3/strategies/:id/generate` | AI 生成策略 |
| POST | `/v3/strategies/:id/link-portfolio` | 绑定组合 |
| GET | `/v3/strategies/:id/tactics` | 获取战术列表 |

### 入站参数
- `strategies/[id].astro`: route param `id`
- `strategies/detail.astro`: query param `?id=`

### 验证脚本
```bash
grep -nE 'href="/(execution|activity|demov1\.1)' apps/web/src/pages/strategies.astro apps/web/src/pages/strategies/*.astro
```

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 文件 | 功能 | Props | 数据源 |
|---|--------|------|------|-------|--------|
| 1 | StrategyManager | `StrategyManager.tsx` | 策略列表 + CRUD | `demo` | strategies.list, create, update, delete |
| 2 | StrategyDetail | `StrategyDetail.tsx` | 策略详情展示 | `strategyId` | strategies.get(id) |
| 3 | StrategyGallery | `StrategyGallery.tsx` | 策略浏览/发现 | `demo` | strategies.list (gallery mode) |
| 4 | StrategyWorkspace | `StrategyWorkspace.tsx` | 策略编辑工作区 | `strategyId` | strategies.get, update |
| 5 | StrategyPortfolioLink | `StrategyPortfolioLink.tsx` | 策略↔组合链接 | `strategyId` | strategies.link-portfolio |
| 6 | TacticList | `TacticList.tsx` | 战术子列表 | `strategyId` | strategies.tactics |

### 数据源统计
- 总计: **8+ 个 API 端点**
- 特殊: AI generate 端点有 rate limit

### 模块间依赖
- StrategyManager → StrategyDetail（列表项点击导航）
- StrategyDetail → StrategyWorkspace（编辑按钮）
- StrategyDetail → StrategyPortfolioLink（链接组合）
- StrategyDetail → TacticList（显示战术）
- StrategyPortfolioLink ↔ Portfolio 域（**跨域依赖**）

### 变更监控
```bash
# Islands 数量
grep -c 'client:load\|client:visible' apps/web/src/pages/strategies.astro apps/web/src/pages/strategies/*.astro

# API 调用统计
grep -c 'fetch\|api\.' apps/web/src/islands/Strategy*.tsx apps/web/src/islands/TacticList.tsx
```

---

## 架构规则 (内嵌)

1. **生产/演示隔离**: `demo` prop 控制；Astro 页面禁止 `demov1.1-*`
2. **Tab 边界**: cabin tab；禁止链接 conduct/community/chat（除 CTA）
3. **API Envelope**: `{ success, data, meta }`
4. **Zod 验证**: `createStrategySchema`, `updateStrategySchema`
5. **所有权**: `verifyOwnership()` 必须检查 strategy 和其 parent goal
6. **safePublish**: strategy CRUD + AI generate 事件
7. **Rate Limit**: AI generate 端点必须 `checkAiRateLimit`
8. **状态机**: `STRATEGY_TRANSITIONS` 定义合法转换

---

## 输出格式

```
## Strategy Guardian 报告
日期: {date}

### Debug & 测试
- [ ] Vitest: PASS/FAIL
- [ ] 6 Islands 渲染: ✅/❌
- [ ] 状态机合法: ✅/❌
- [ ] AI 生成流程: ✅/❌
- [ ] 动态路由 [id]: ✅/❌

### 数据结构
- [ ] 实体链完整: ✅/❌
- [ ] JSON round-trip: ✅/❌
- [ ] 所有权级联: ✅/❌

### CC 管理
- [ ] Tab 边界: ✅/❌
- [ ] API 端点覆盖: {N}/{N}
- [ ] StrategyPortfolioLink 双向: ✅/❌

### Modules
- React Islands: {N}
- 数据源: {N}
- 跨域依赖: {N}

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### GitHub MCP
- **PR 影响分析**: Strategy 是最复杂页面（6 Islands），任何 PR 修改 `islands/Strategy*.tsx` 需触发完整审计
- **Issue 创建**: 状态机违规、AI 生成流程缺陷自动创建 Issue

### Docker MCP
- **AI 生成测试**: 启动隔离容器测试 strategy generate 端点（含 rate limit）
- **容器日志**: 追踪 AI 生成过程的 token 消耗和错误

### Swagger MCP
- **合约验证**: 验证 `/v3/strategies/*` 全部 8+ 端点的 Schema 定义
- **StrategyPortfolioLink**: 验证 link-portfolio 端点的双向合约

### AWS MCP
- **Lambda 监控**: AI 策略生成 Lambda 的调用统计和错误率
- **CloudWatch**: 查询策略生成的延迟和超时情况

### Supabase MCP
- **Schema 审查**: 验证 strategies + tactics 表结构
- **JSON 字段验证**: `execute_sql` 检查 `asset_allocation`, `risk_parameters` 的 JSON 完整性
