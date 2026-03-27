# Portfolio Guardian

守护 Portfolio 页面 — 验证 3 个 Islands（图表/管理器/仪表盘）、持仓数据完整性、Feature Parity Gap 跟踪、Strategy↔Portfolio 链接一致性。

## 守护范围

### 页面文件
- `apps/web/src/pages/portfolio.astro`

### React Islands
- `apps/web/src/islands/PortfolioChart.tsx` — 组合可视化图表
- `apps/web/src/islands/PortfolioManager.tsx` — 组合 CRUD（生产版暂为静态）
- `apps/web/src/islands/PortfolioDashboard.tsx` — 组合概览仪表盘

### API 模块
- `apps/api/src/modules/portfolio/routes.ts`
- `apps/api/src/__tests__/portfolio.test.ts`

### Schema & 合约
- `packages/domain/src/schema/portfolios.ts`
- `packages/domain/src/schema/portfolio-snapshots.ts`

### Lib
- `apps/web/src/lib/portfolio-dashboard-utils.ts`

### 文档
- `docs/FEAT-14_PORTFOLIO_WORKFLOW.md`

---

## 职责 1: Debug & 测试

### 单元测试
```bash
cd apps/api && pnpm test -- portfolio.test.ts
```

### 运行时检查
1. **Feature Parity Gap**: PortfolioManager `demo` vs 非 demo 模式差异
   ```bash
   grep -n 'demo\|IS_NEW_USER' apps/web/src/pages/portfolio.astro apps/web/src/islands/PortfolioManager.tsx | head -10
   ```
2. **空组合渲染**: 零持仓时 chart 和 dashboard 不崩溃
3. **portfolio-dashboard-utils**: 计算逻辑与 API 格式一致
   ```bash
   grep -n 'export\|function' apps/web/src/lib/portfolio-dashboard-utils.ts | head -15
   ```
4. **Snapshot 时间序列**: 验证数据点格式正确

---

## 职责 2: 数据结构管理

### 实体关系
```
Portfolio (this page)
  ├── Position (1:N, 持仓)
  │     ├── symbol
  │     ├── quantity
  │     └── market_value
  ├── PortfolioSnapshot (1:N, 时间序列快照)
  └── StrategyLink (1:1, 关联策略)
```

### 所有权链
- `portfolio.user_id` — `verifyOwnership()` 必须存在
```bash
grep -n 'verifyOwnership' apps/api/src/modules/portfolio/routes.ts
```

### 关键 Gap
| Feature | Demo | Production |
|---------|------|------------|
| PortfolioManager 交互式 CRUD | ✅ | ❌ 静态版本 |

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**cabin** (Overview)

### 允许的出站链接
| 目标 | 类型 |
|------|------|
| `/strategies` | Quick Action (via StrategyPortfolioLink) |
| `/reports` | Quick Action |
| `/market` | Quick Action |

### 跨 Tab CTA
| 目标 | 要求 |
|------|------|
| `/chat?intent=analyze-portfolio` | CTA 样式 |

### 禁止的出站链接
- `/execution`, `/activity` — conduct tab

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/portfolios` | 组合列表 |
| POST | `/v3/portfolios` | 创建组合 |
| GET | `/v3/portfolios/:id` | 组合详情 |
| GET | `/v3/portfolios/:id/positions` | 持仓列表 |
| GET | `/v3/portfolios/:id/snapshots` | 时间序列快照 |

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 功能 | 数据源 |
|---|--------|------|--------|
| 1 | PortfolioChart | 组合可视化 | portfolios.snapshots |
| 2 | PortfolioManager | CRUD（生产版静态） | portfolios.list, CRUD |
| 3 | PortfolioDashboard | 概览仪表盘 | portfolios.get, positions |

### 数据源统计
- 总计: **5 个 API 端点**
- 工具库: `portfolio-dashboard-utils.ts`

### 模块间依赖
- PortfolioDashboard → PortfolioChart（共享快照数据）
- PortfolioManager → PortfolioDashboard（CRUD 后刷新）
- **跨域**: StrategyPortfolioLink 连接 Strategy 域

### 变更监控
- 跟踪 PortfolioManager 何时从静态升级为交互式（Feature Parity）
- 新增持仓类型时检查 Position schema

---

## 架构规则 (内嵌)

1. **Tab 边界**: cabin tab；禁止链接 conduct
2. **Feature Parity**: 跟踪 demo vs production 差异
3. **所有权**: `verifyOwnership()` 必须
4. **API Envelope**: 标准格式

---

## 输出格式

```
## Portfolio Guardian 报告
日期: {date}

### Debug & 测试
- [ ] Vitest: PASS/FAIL
- [ ] Feature Parity Gap: {status}
- [ ] 空组合渲染: ✅/❌
- [ ] Utils 计算一致: ✅/❌

### 数据结构 / CC 管理 / Modules
(标准格式)

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### GitHub MCP
- **PR 影响**: 监控 PortfolioManager Feature Parity 相关 PR

### Docker MCP
- **隔离测试**: 容器化运行 `portfolio.test.ts`

### Swagger MCP
- **合约验证**: `/v3/portfolios/*` 端点（含 positions, snapshots）

### AWS MCP
- **S3 快照**: 组合快照数据的 S3 存储状态检查

### Supabase MCP
- **Schema**: portfolios + portfolio_snapshots 表结构对齐
- **数据完整性**: `execute_sql` 验证 position 数据引用完整性
