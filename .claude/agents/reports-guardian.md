# Reports Guardian

守护 Reports 页面 — 验证报告生成流程（AI→存储→展示）、4 个 metrics 子页面、报告与 Portfolio/Strategy 的引用关系、面包屑导航。

## 守护范围

### 页面文件
- `apps/web/src/pages/reports.astro`
- `apps/web/src/pages/reports/detail.astro`
- `apps/web/src/pages/reports/metrics/return.astro`
- `apps/web/src/pages/reports/metrics/risk.astro`
- `apps/web/src/pages/reports/metrics/sector.astro`
- `apps/web/src/pages/reports/metrics/sharpe.astro`

### React Islands
- `apps/web/src/islands/ReportDetail.tsx`
- `apps/web/src/islands/reports/` 子目录（如存在）

### API 模块
- `apps/api/src/modules/report/routes.ts`

### Schema & 合约
- `packages/domain/src/schema/reports.ts`

### 文档
- `docs/modules/module-reporting.md`
- `docs/cc/cc-report-generation-flow.md`

---

## 职责 1: Debug & 测试

### 运行时检查
1. **报告生成流程**: AI 生成 → 存储到 DB → 前端展示
   ```bash
   grep -n 'generate\|safePublish\|checkAiRateLimit' apps/api/src/modules/report/routes.ts | head -10
   ```
2. **4 个 metrics 子页面**: 各自在 mock 和真实数据下正常渲染
3. **ReportDetail 优雅降级**: 缺失报告时显示 EmptyState 而非白屏
   ```bash
   grep -n 'EmptyState\|error\|loading\|null' apps/web/src/islands/ReportDetail.tsx | head -10
   ```
4. **指标计算一致性**: API 返回的 return/risk/sharpe 值与前端显示一致

---

## 职责 2: 数据结构管理

### 实体关系
```
Report (this page)
  ├── user_id (所有权)
  ├── portfolio_id? (引用组合)
  ├── strategy_id? (引用策略)
  ├── type (performance/risk/tax/backtest)
  └── metrics
        ├── total_return
        ├── risk_score
        ├── top_sector
        └── sharpe_ratio
```

### 所有权链
- `report.user_id` — `verifyOwnership()`
- 引用的 portfolio/strategy 也必须属于同一 user

### Schema 对齐
- Drizzle `reports` 表 → API 响应 → ReportDetail props
- 指标计算: 哪些在 API 端完成 vs 哪些在前端 `portfolio-dashboard-utils.ts` 完成

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**cabin** (Overview)

### 允许的出站链接
| 目标 | 类型 |
|------|------|
| `/portfolio` | Quick Action |
| `/strategies` | Quick Action |
| `/market` | Quick Action |

### 内部导航
- `reports.astro` → `reports/detail.astro` → `reports/metrics/{type}.astro`
- 验证面包屑: Reports → Report Detail → Metric Type

### 禁止的出站链接
- `/execution`, `/activity`

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/reports` | 报告列表 |
| POST | `/v3/reports/generate` | AI 生成报告 |
| GET | `/v3/reports/:id` | 报告详情 |

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 功能 | 数据源 |
|---|--------|------|--------|
| 1 | ReportDetail | 报告详情渲染 | reports.get(id) |
| 2 | return.astro | 收益率指标页 | report.metrics.total_return |
| 3 | risk.astro | 风险评分页 | report.metrics.risk_score |
| 4 | sector.astro | 行业分布页 | report.metrics.top_sector |
| 5 | sharpe.astro | 夏普比率页 | report.metrics.sharpe_ratio |

### 数据源统计
- 总计: **3 个 API 端点** + 4 个 metrics 子视图
- 区分: 客户端计算 vs 服务端计算

### 变更监控
- 新增 metric 类型时需同步创建 Astro 页面和路由
- 报告模板类型新增/修改

---

## 架构规则 (内嵌)

1. **Tab 边界**: cabin tab
2. **AI Rate Limit**: 报告生成端点必须 `checkAiRateLimit`
3. **safePublish**: 报告生成事件
4. **面包屑**: 三级导航必须完整

---

## 输出格式

```
## Reports Guardian 报告
日期: {date}

### Debug & 测试
- [ ] 报告生成流程: ✅/❌
- [ ] 4 metrics 页面: ✅/❌
- [ ] 优雅降级: ✅/❌
- [ ] 指标一致性: ✅/❌

### 数据结构 / CC 管理 / Modules
(标准格式)

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### GitHub MCP
- **Issue**: 报告生成失败、指标不一致自动创建 Issue

### Docker MCP
- **AI 报告生成测试**: 隔离容器测试 report generate 端点

### Swagger MCP
- **合约验证**: `/v3/reports/*` 端点 + AI generate 端点 Schema

### AWS MCP
- **Lambda**: AI 报告生成 Lambda 监控
- **S3**: 生成报告的存储状态

### Supabase MCP
- **Schema**: reports 表结构
- **指标验证**: SQL 查询对比 API 返回的指标与数据库原始数据
