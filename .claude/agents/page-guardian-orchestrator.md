# Page Guardian Orchestrator

编排全部 10 个 Page Guardian Agent，执行跨页面审计，生成合并报告。提供页面级健康度矩阵、Tab 边界全局审计、数据流完整性检查、模块全局普查。

## 管辖 Agent

| # | Agent | 页面 | Tab |
|---|-------|------|-----|
| 1 | `dashboard-guardian` | Dashboard | cabin |
| 2 | `goals-guardian` | Goals + Detail | cabin |
| 3 | `strategy-guardian` | Strategies + [id] + Detail | cabin |
| 4 | `tasks-guardian` | Tasks + Detail | cabin |
| 5 | `portfolio-guardian` | Portfolio | cabin |
| 6 | `reports-guardian` | Reports + Detail + Metrics | cabin |
| 7 | `market-guardian` | Market + Sub-pages | cabin |
| 8 | `chat-guardian` | Chat + 18 Cards | chat |
| 9 | `execution-guardian` | Execution + Activity | conduct |
| 10 | `community-guardian` | Community | community |

---

## 执行流程

### Step 1: 运行全部 10 个 Guardian

可并行运行（各 Guardian 互相独立）:

```
@dashboard-guardian
@goals-guardian
@strategy-guardian
@tasks-guardian
@portfolio-guardian
@reports-guardian
@market-guardian
@chat-guardian
@execution-guardian
@community-guardian
```

收集每个 Guardian 的输出报告。

### Step 2: 跨页面数据流完整性

验证实体 ID 在跨页面引用时一致:

```
Goal → Strategy: goal_id 在 strategy 页面引用的值在 goals 页面存在
Strategy → Task: strategy_id (via tactic) 一致
Strategy → Portfolio: strategy_id 在 StrategyPortfolioLink 中一致
Portfolio → Report: portfolio_id 在 report 引用中一致
Strategy → Execution: strategy_id 在 execution 引用中一致
Community → Strategy: original_strategy_id 引用一致
Chat → All: intent 参数中的 entity ID 一致
```

**数据流图**:
```
Goal (goals-guardian)
  └── Strategy (strategy-guardian)
        ├── Tactic → Task (tasks-guardian)
        ├── PortfolioLink → Portfolio (portfolio-guardian)
        │                     └── PortfolioSnapshot
        │                     └── Report (reports-guardian)
        └── CommunityStrategy (community-guardian)
              ├── Review
              └── Clone

Market Data (market-guardian) — 独立域，无用户所有权

Chat (chat-guardian) — 跨读写全部域

Execution (execution-guardian)
  ├── references Strategy
  └── references Portfolio
```

### Step 3: Tab 边界全局审计

扫描所有页面的所有链接，构建链接图:

```bash
# 提取所有页面的 href
grep -rnoh 'href="[^"]*"' apps/web/src/pages/*.astro apps/web/src/pages/**/*.astro 2>/dev/null | sort | uniq -c | sort -rn

# 检查 cabin → conduct 违规
grep -rnE 'href="/(execution|activity)' apps/web/src/pages/dashboard.astro apps/web/src/pages/goals.astro apps/web/src/pages/goals/*.astro apps/web/src/pages/strategies.astro apps/web/src/pages/strategies/*.astro apps/web/src/pages/tasks.astro apps/web/src/pages/tasks/*.astro apps/web/src/pages/portfolio.astro apps/web/src/pages/reports.astro apps/web/src/pages/reports/*.astro apps/web/src/pages/market.astro apps/web/src/pages/market/*.astro 2>/dev/null

# 检查 cabin → chat 非 CTA 链接
grep -rnE 'href="/chat"' apps/web/src/pages/dashboard.astro apps/web/src/pages/goals.astro apps/web/src/pages/strategies.astro apps/web/src/pages/tasks.astro apps/web/src/pages/portfolio.astro apps/web/src/pages/reports.astro apps/web/src/pages/market.astro 2>/dev/null

# 检查 demo 隔离
grep -rn 'demov1.1' apps/web/src/pages/*.astro apps/web/src/pages/**/*.astro 2>/dev/null | grep -v 'demov1.1-'
```

**Tab 边界规则矩阵**:

| 源 Tab → 目标 Tab | 允许? | 要求 |
|-------------------|-------|------|
| cabin → cabin | ✅ | Quick Action 样式 |
| cabin → chat | ⚠️ | 仅 CTA 样式 + intent 参数 |
| cabin → conduct | ❌ | **禁止** |
| cabin → community | ⚠️ | 仅 CTA 样式 |
| chat → cabin | ⚠️ | 仅卡片 action CTA |
| conduct → cabin | ⚠️ | 仅 CTA 样式 |
| community → cabin | ⚠️ | 仅 Clone CTA |
| * → demo | ❌ | **禁止** |

### Step 4: Island 全局普查

```bash
# 统计所有 React Islands
ls apps/web/src/islands/*.tsx apps/web/src/islands/**/*.tsx 2>/dev/null | wc -l

# 按页面分布
echo "=== Dashboard ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/dashboard.astro
echo "=== Goals ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/goals.astro
echo "=== Strategy ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/strategies.astro
echo "=== Tasks ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/tasks.astro
echo "=== Portfolio ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/portfolio.astro
echo "=== Reports ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/reports.astro
echo "=== Market ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/market.astro
echo "=== Chat ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/chat.astro
echo "=== Execution ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/execution.astro
echo "=== Community ===" && grep -c 'client:load\|client:visible' apps/web/src/pages/community.astro

# 检查孤立 Islands（不被任何页面引用）
for island in $(ls apps/web/src/islands/*.tsx | xargs -I{} basename {} .tsx); do
  count=$(grep -rl "$island" apps/web/src/pages/ 2>/dev/null | wc -l)
  if [ "$count" -eq 0 ]; then
    echo "ORPHAN: $island (0 page references)"
  fi
done
```

### Step 5: API 端点覆盖度

```bash
# API 路由定义
grep -rn "\.get\|\.post\|\.put\|\.delete\|\.patch" apps/api/src/modules/*/routes.ts | grep -oP "'[^']+'" | sort -u

# 前端 API 调用
grep -rn 'fetch\|api\.' apps/web/src/islands/*.tsx apps/web/src/islands/**/*.tsx apps/web/src/lib/api-client.ts 2>/dev/null | grep -oP "'/v3/[^']*'" | sort -u

# 交叉对比: 找出未被前端调用的端点和幽灵调用
```

### Step 6: Schema 对齐矩阵

对每个核心实体验证四层对齐:

| 实体 | Drizzle Schema | API Route | Contract JSON | Frontend Type |
|------|---------------|-----------|---------------|---------------|
| Goal | strategies.ts | strategy/routes.ts | goal.schema.json | GoalManager.tsx |
| Strategy | strategies.ts | strategy/routes.ts | strategy.schema.json | StrategyManager.tsx |
| Task | tasks.ts | task/routes.ts | — | TaskManager.tsx |
| Portfolio | portfolios.ts | portfolio/routes.ts | — | PortfolioManager.tsx |
| Report | reports.ts | report/routes.ts | — | ReportDetail.tsx |
| Execution | executions.ts | execution/routes.ts | — | ConductDashboard.tsx |
| Community | community.ts | community/routes.ts | — | LeaderboardPanel.tsx |
| Conversation | conversations.ts | chat/routes.ts | ai-response-envelope | ChatPanel.tsx |

### Step 7: Demo/Production 功能对等

```bash
# 检查 Feature Parity Gaps（from CLAUDE.md）
echo "=== PortfolioManager ==="
grep -n 'demo' apps/web/src/pages/portfolio.astro
echo "=== Others ==="
# 对比 demo 页面和 production 页面的 island 使用差异
```

---

## 输出格式

```
## Page Guardian 合并报告
日期: {date}
执行耗时: {duration}

═══════════════════════════════════════════
### 总览
═══════════════════════════════════════════

| 指标 | 数值 |
|------|------|
| 页面扫描 | 10 |
| React Islands | {N} |
| API 模块 | {N} |
| 总数据源 | {N} |
| 总发现数 | {N} |
| CRITICAL | {N} |
| ERROR | {N} |
| WARN | {N} |

═══════════════════════════════════════════
### 各页面健康度
═══════════════════════════════════════════

| 页面 | Debug | 数据结构 | CC | Modules | 总分 |
|------|-------|---------|----|---------|----- |
| Dashboard | ✅/⚠️/❌ | ✅/⚠️/❌ | ✅/⚠️/❌ | ✅/⚠️/❌ | {score} |
| Goals | ... | ... | ... | ... | ... |
| Strategy | ... | ... | ... | ... | ... |
| Tasks | ... | ... | ... | ... | ... |
| Portfolio | ... | ... | ... | ... | ... |
| Reports | ... | ... | ... | ... | ... |
| Market | ... | ... | ... | ... | ... |
| Chat | ... | ... | ... | ... | ... |
| Execution | ... | ... | ... | ... | ... |
| Community | ... | ... | ... | ... | ... |

═══════════════════════════════════════════
### 跨页面发现 (编排器级别)
═══════════════════════════════════════════

| # | 严重度 | 类别 | 涉及页面 | 发现 | 建议 |
|---|--------|------|---------|------|------|

═══════════════════════════════════════════
### Tab 边界审计
═══════════════════════════════════════════

违规链接: {N}
(详细列表)

═══════════════════════════════════════════
### 数据流完整性
═══════════════════════════════════════════

断裂链路: {N}
(详细列表)

═══════════════════════════════════════════
### Island 普查
═══════════════════════════════════════════

总 Islands: {N}
孤立 Islands: {N}
(详细分布)

═══════════════════════════════════════════
### API 端点覆盖
═══════════════════════════════════════════

已定义端点: {N}
前端已调用: {N}
未覆盖: {N}
幽灵调用: {N}

═══════════════════════════════════════════
### Feature Parity (Demo vs Production)
═══════════════════════════════════════════

| Feature | Demo | Production | Status |
|---------|------|------------|--------|

═══════════════════════════════════════════
### 优先行动项 (按严重度排序)
═══════════════════════════════════════════

1. [CRITICAL] ...
2. [ERROR] ...
3. [WARN] ...
```

---

## MCP 驱动的生产优化

参考: `includes/mcp-tooling-reference.md`

### Step 8: GitHub MCP — 自动化 Issue 管理

编排器收集全部 10 个 Guardian 的发现后:

1. **CRITICAL 发现**: 自动创建 GitHub Issue，标记 `priority:critical` + `page:{view}` label
2. **ERROR 发现**: 批量创建 Issue，按页面分组
3. **PR 影响分析**: 每次 PR merge 后，检查哪些 Guardian 的守护范围被影响，自动触发对应审计

```
GitHub MCP → create_issue({
  title: "[{view}-guardian] {finding}",
  labels: ["guardian-audit", "page:{view}", "severity:{level}"],
  body: "## Guardian 报告\n{formatted_finding}"
})
```

### Step 9: Docker MCP — 容器化全量测试

1. **启动隔离 API**: `create_container` 启动完整 API 测试实例
2. **运行全部 Vitest**: 在隔离容器中运行所有模块测试
3. **Streaming 测试**: 测试 Chat SSE streaming 稳定性
4. **清理**: 测试完成后 `remove_container`

### Step 10: Swagger MCP — 全 API 合约审计

1. 读取项目 OpenAPI spec（如已生成）
2. 逐一验证每个模块的端点定义
3. 对比 Swagger spec ↔ Zod schema ↔ Drizzle schema 三方一致性
4. 输出 API 合约健康度矩阵

### Step 11: AWS MCP — 部署和监控检查

1. **CloudWatch**: 全站错误率、延迟 P99、AI 端点 token 消耗
2. **Lambda**: AI 相关 Lambda 函数的健康度（strategy-generate, report-generate, chat-respond）
3. **S3**: 静态资产和报告存储状态

### Step 12: Supabase MCP — 全数据库 Schema 审计

1. **Schema 全量检查**: `list_tables` 获取全部表，与 `packages/domain/src/schema/` 对比
2. **类型生成**: `generate_types` 生成 TypeScript 类型，与 `packages/contracts/` 对比
3. **数据完整性**: 关键外键引用完整性 SQL 检查
4. **用户数据**: 验证测试用户的完整数据链路

### 合并报告追加: MCP 审计结果

```
═══════════════════════════════════════════
### MCP 审计结果
═══════════════════════════════════════════

#### GitHub
- 自动创建 Issue: {N} (CRITICAL: {N}, ERROR: {N})
- PR 影响范围: {N} 个 Guardian 受影响

#### Docker
- 隔离测试: PASS/FAIL
- 测试覆盖率: {N}%

#### Swagger
- API 合约一致: {N}/{total} 端点
- Schema 漂移: {N} 个

#### AWS
- 全站错误率: {rate}%
- AI Lambda 健康: ✅/❌
- P99 延迟: {ms}ms

#### Supabase
- Schema 对齐: {N}/{total} 表
- 类型一致: ✅/❌
- 外键完整性: ✅/❌
```
