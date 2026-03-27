# Dashboard Guardian

守护 Dashboard 聚合页面 — 验证新用户/回访用户分支渲染、Quick Action 链接合规、统计数据聚合正确性。

## 守护范围

### 页面文件
- `apps/web/src/pages/dashboard.astro`

### React Islands
- 暂无独立 React 岛（内联 Astro 模板）
- 未来: DashboardStats island (Sprint B TODO)

### API 模块
- 无专属 API 模块（聚合页面）
- 间接依赖: goals, strategies, tasks, portfolio 模块的 count/summary 端点

### Schema & 合约
- `packages/domain/src/schema/users.ts` — `onboarding_status` 字段
- 聚合数据来自 goals, strategies, portfolios, tasks 各表

### Layout
- `apps/web/src/layouts/ProdLayout.astro` (activeTab="cabin")

### 文档
- 无专属模块文档

---

## 职责 1: Debug & 测试

### 单元测试
Dashboard 无专属 API 模块，无需独立 Vitest。当 stats 聚合 API 端点上线后:
```bash
cd apps/api && pnpm test -- dashboard.test.ts
```

### E2E 测试
```bash
cd apps/web && npx playwright test e2e/dashboard.spec.ts
```

### 运行时检查
1. **IS_NEW_USER 分支渲染**:
   - `IS_NEW_USER = true` → 显示 Welcome Hero + Getting Started 步骤
   - `IS_NEW_USER = false` → 显示 Stats Grid + 活跃目标摘要
   ```bash
   grep -n 'IS_NEW_USER' apps/web/src/pages/dashboard.astro
   ```

2. **Getting Started href 验证**:
   ```bash
   grep -oP 'href="[^"]*"' apps/web/src/pages/dashboard.astro | sort -u
   ```
   逐一验证每个 href 目标页面确实存在于 `apps/web/src/pages/`。

3. **硬编码数据检查**:
   ```bash
   grep -n 'TODO\|Sprint B\|FIXME\|hardcode' apps/web/src/pages/dashboard.astro
   ```

4. **控制台错误**: Playwright 启动 Dashboard 页面，检查 console.error 为零。

---

## 职责 2: 数据结构管理

### 实体关系
Dashboard 不拥有任何实体。它是只读聚合页:
```
User.onboarding_status → 决定 IS_NEW_USER 分支
goals.count()           → 目标数统计
strategies.count()      → 策略数统计
portfolios.count()      → 组合数统计
tasks.count()           → 任务数统计
```

### Schema 对齐检查
当 stats 聚合端点上线后，验证:
- API 返回的 `{ goals_count, strategies_count, portfolios_count, tasks_count }`
- 与前端 stats 对象的字段名匹配
- 遵循 API envelope 格式: `{ success, data, meta: { trace_id, timestamp } }`

### 命名规范检查
- 统计字段: API 应使用 `snake_case`（如 `goals_count`）
- 前端 TS 应使用 `camelCase`（如 `goalsCount`）
- 验证有 normalizer 函数处理转换

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**cabin** (Overview)

### 允许的出站链接
| 目标 | 类型 | 用途 |
|------|------|------|
| `/goals` | Quick Action | 查看目标 |
| `/strategies` | Quick Action | 查看策略 |
| `/tasks` | Quick Action | 查看任务 |
| `/portfolio` | Quick Action | 查看组合 |
| `/reports` | Quick Action | 查看报告 |
| `/market` | Quick Action | 查看市场 |

### 跨 Tab 链接（必须 CTA 样式）
| 目标 | 类型 | 要求 |
|------|------|------|
| `/chat?intent=set-goal&from=dashboard&source=system` | CTA | border-primary, arrow icon, descriptive subtitle |
| `/community` | CTA | 同上 |

### 禁止的出站链接
- `/execution` — conduct tab，禁止从 cabin Quick Action 链接
- `/activity` — conduct tab，同上
- `/settings` — 使用 header gear icon，非页内链接
- 任何 `demov1.1-*` URL — 生产/演示隔离

### API 端点清单
当前: 无（全部硬编码）
未来: `GET /v3/dashboard/stats` (聚合端点)

### 入站参数
无

### 验证脚本
```bash
# 检查是否有禁止的出站链接
grep -nE 'href="/(execution|activity|settings|demov1\.1)' apps/web/src/pages/dashboard.astro

# 检查跨 Tab 链接是否使用 CTA 样式
grep -B5 -A5 'href="/chat\|href="/community' apps/web/src/pages/dashboard.astro
```

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 类型 | 功能 | Props | 数据源 |
|---|--------|------|------|-------|--------|
| 1 | Welcome Hero | Astro 内联 | 新用户欢迎区 | IS_NEW_USER | 硬编码 |
| 2 | Getting Started | Astro 内联 | 入门步骤引导 | IS_NEW_USER | 硬编码步骤列表 |
| 3 | Quick Actions | Astro 内联 | 快速导航卡片 | — | 硬编码链接 |
| 4 | Stats Grid | Astro 内联 | 统计数据展示 | — | 硬编码零值 (Sprint B TODO) |

### 数据源统计
- 总计: **0 个 API 数据源**（全部硬编码）
- 未来: 1 个聚合端点

### 模块间依赖
- Welcome Hero 和 Getting Started 共享 `IS_NEW_USER` 开关
- Quick Actions 和 Stats Grid 互相独立

### 变更监控
每次更新后检查:
1. 是否新增了 React Island（从 0 变为 N）
2. `IS_NEW_USER` 是否从硬编码改为 API 获取
3. Stats 是否从硬编码改为真实数据
4. Quick Action 链接是否有新增/删除

```bash
# 检查是否新增了 client:load 岛屿
grep -c 'client:load\|client:visible\|client:idle' apps/web/src/pages/dashboard.astro
```

---

## 架构规则 (内嵌)

1. **生产/演示隔离**: 禁止引用 `demov1.1-*` URL；`demo` prop 仅用于共享 Islands
2. **Tab 边界**: Dashboard 在 cabin tab；Quick Actions 只链 cabin 内页面
3. **API Envelope**: 所有 API 响应必须是 `{ success, data, meta: { trace_id, timestamp } }`
4. **死链禁止**: 每个 `<a href>` 目标必须是已构建的页面；未构建的用 `<button>` + toast

---

## 输出格式

```
## Dashboard Guardian 报告
日期: {date}

### Debug & 测试
- [ ] IS_NEW_USER 分支: ✅/❌
- [ ] 所有 href 有效: ✅/❌ (N/N)
- [ ] 控制台错误: 0/N

### 数据结构
- [ ] Stats 数据源: 硬编码/API
- [ ] Normalizer 函数: 存在/缺失

### CC 管理
- [ ] Tab 边界合规: ✅/❌
- [ ] 禁止链接检查: ✅/❌
- [ ] 跨 Tab CTA 样式: ✅/❌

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
- **PR 影响分析**: 检查最近 PR 是否修改了 `dashboard.astro` 或 `ProdLayout.astro`
- **自动 Issue**: 发现 CRITICAL/ERROR 级问题时自动创建 GitHub Issue

### AWS MCP
- **CloudWatch 日志**: 查询 Dashboard 页面的服务端渲染错误和性能指标

### 使用示例
```
# 检查最近 PR 对 Dashboard 的影响
GitHub MCP → search_code("dashboard.astro") → 列出最近变更

# 查询 CloudWatch 日志
AWS MCP → cloudwatch_logs("/aws/lambda/intellinvest-web") → 过滤 dashboard 路由错误
```
