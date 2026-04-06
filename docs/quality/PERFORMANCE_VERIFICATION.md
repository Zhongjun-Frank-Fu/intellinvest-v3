# IntelliInvestment v3 — Performance Verification Specification

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 0.1.0 |
| 创建 | 2026-03-13 |
| 目标 | 将 QAR 性能目标转化为可执行的验证方案 |

### 关联文档

| 文档 | 关联内容 |
|------|----------|
| [QAR QA-01](QUALITY_ATTRIBUTE_REQUIREMENTS.md) | 性能目标源（15 场景 + 度量基线） |
| [TESTING_STRATEGY §10](TESTING_STRATEGY.md) | 性能测试工具选型（autocannon, k6） |
| [QAR_GAP_ANALYSIS G-01-05](QAR_GAP_ANALYSIS.md) | Load test plan 缺口 |
| [ADR-008](adr/ADR-008-token-budget.md) | Token 预算与 AI 成本 |
| [M-08 §16](modules/module-ai-orchestration.md) | Token budget per-module 分配 |
| [M-11 §13](modules/module-audit-ops.md) | OpenTelemetry 可观测性 |
| [TECH_SPEC_v3 §16](TECH_SPEC_v3.md) | 性能验证工具链集成配置 |

> **实现规格**: TECH_SPEC_v3.md §16（性能验证工具链集成配置）

> 本文档补充 TESTING_STRATEGY §10，将 QAR 的性能度量目标转化为**工具配置、CI 门禁和执行计划**。不重复定义目标值（目标值权威源为 QAR QA-01）。

---

## 1. 前端 Performance Budget

### 1.1 Bundle Size 限制

| 路由类型 | JS 预算 (gzipped) | CSS 预算 (gzipped) | 门禁类型 |
|----------|-------------------|-------------------|----------|
| SSG 页面（Landing / Education） | < 50 KB | < 15 KB | CI Error |
| SSR 页面（Dashboard / Strategy / Task） | < 100 KB | < 20 KB | CI Error |
| Total initial load | < 100 KB | — | CI Error |
| 单个 React Island | < 30 KB | — | CI Warn |

**实施工具**：[size-limit](https://github.com/ai/size-limit)

```jsonc
// apps/web/.size-limit.json
[
  { "path": "dist/_astro/*.js", "limit": "100 KB", "gzip": true },
  { "path": "dist/_astro/ChatPanel.*.js", "limit": "30 KB", "gzip": true },
  { "path": "dist/_astro/PortfolioChart.*.js", "limit": "30 KB", "gzip": true }
]
```

### 1.2 Core Web Vitals 目标

引用 QAR QA-01-S01 / QA-01-S10：

| 指标 | SSG 目标 | SSR 目标 | CI 告警 | CI 阻断 |
|------|----------|----------|---------|---------|
| LCP | < 2.5s | < 3.5s | > 3.0s / > 4.5s | > 5.0s / > 6.0s |
| FID | < 100ms | < 100ms | > 200ms | > 300ms |
| CLS | < 0.1 | < 0.15 | > 0.15 | > 0.25 |

### 1.3 Per-Page Performance 分解

| 页面 | 渲染模式 | LCP 目标 | JS Budget | 关键 Island |
|------|----------|----------|-----------|------------|
| Landing | SSG | < 2.0s | < 30 KB | 无 |
| Dashboard | SSR | < 3.5s | < 80 KB | TaskTracker, PortfolioChart |
| Strategy Workspace | SSR + Island | < 3.5s | < 100 KB | StrategyWorkspace |
| Task List | SSR + Island | < 3.0s | < 60 KB | TaskTracker |
| Portfolio | SSR + Island | < 3.5s | < 80 KB | PortfolioChart, ApprovalPanel |
| Chat | SSR + CSR Island | < 2.0s (shell) | < 100 KB | ChatPanel |
| Community | SSR | < 3.0s | < 60 KB | — |

### 1.4 Lighthouse CI 配置

```jsonc
// lighthouserc.json
{
  "ci": {
    "collect": {
      "url": [
        "http://localhost:4321/",
        "http://localhost:4321/dashboard",
        "http://localhost:4321/tasks"
      ],
      "numberOfRuns": 3
    },
    "assert": {
      "assertions": {
        "categories:performance": ["error", { "minScore": 0.8 }],
        "categories:accessibility": ["error", { "minScore": 0.9 }],
        "first-contentful-paint": ["warn", { "maxNumericValue": 2500 }],
        "largest-contentful-paint": ["error", { "maxNumericValue": 3500 }],
        "total-blocking-time": ["warn", { "maxNumericValue": 300 }],
        "cumulative-layout-shift": ["warn", { "maxNumericValue": 0.15 }]
      }
    },
    "upload": {
      "target": "temporary-public-storage"
    }
  }
}
```

---

## 2. API Benchmark Suite

### 2.1 工具

[autocannon](https://github.com/mcollina/autocannon)（Node.js 原生 HTTP benchmark）。

### 2.2 基准场景

引用 QAR QA-01-S01 ~ QA-01-S15：

| 场景 | 端点 | 方法 | Target p95 | 并发连接 | 持续时间 | QAR 引用 |
|------|------|------|-----------|----------|----------|----------|
| 持仓列表 | `/api/v3/portfolios` | GET | < 100ms | 10 | 30s | QA-01-S02 |
| 今日任务 | `/api/v3/tasks/today` | GET | < 100ms | 10 | 30s | QA-01-S03 |
| 策略列表 | `/api/v3/strategies` | GET | < 200ms | 10 | 30s | — |
| 市场快照 | `/api/v3/market/snapshot` | GET | < 50ms | 20 | 30s | QA-01-S13 |
| 单资产报价 | `/api/v3/market/quote/:symbol` | GET | < 100ms | 20 | 30s | QA-01-S14 |
| 登录 | `/api/v3/auth/login` | POST | < 300ms | 10 | 30s | QA-01-S06 |
| 审批执行 | `/api/v3/portfolios/:id/approve` | POST | < 200ms | 5 | 30s | QA-01-S07 |
| 社区浏览 | `/api/v3/community/strategies` | GET | < 200ms | 10 | 30s | QA-01-S09 |
| 排行榜 | `/api/v3/community/leaderboard` | GET | < 300ms | 10 | 30s | QA-01-S11 |

### 2.3 基线记录

每次 benchmark 运行结果保存为结构化 JSON：

```
perf/baselines/
├── 2026-03-15.json       # { scenarios: [ { name, p50, p95, p99, rps, errors } ] }
├── 2026-03-20.json
└── latest.json            # 软链接到最新基线
```

### 2.4 回归检测

比较当前运行与 `latest.json` 基线：

| 条件 | 动作 |
|------|------|
| p95 < 120% of baseline | Pass（绿色） |
| p95 ∈ [120%, 150%) of baseline | Warn（黄色，PR comment） |
| p95 ≥ 150% of baseline | Fail（红色，阻断合并） |
| 错误率 > 1% | Fail |

### 2.5 配置文件

```javascript
// perf/autocannon.config.mjs
export const scenarios = [
  {
    name: 'portfolio-list',
    url: '/api/v3/portfolios',
    method: 'GET',
    connections: 10,
    duration: 30,
    headers: { Authorization: 'Bearer ${TEST_JWT}' },
    expectedP95: 100,
  },
  // ... more scenarios
];
```

---

## 3. CI Performance Gates

### 3.1 Stage 映射

扩展 TESTING_STRATEGY §4.1 CI 管线：

| CI Stage | 性能检查 | 门禁类型 | 频率 |
|----------|----------|----------|------|
| Stage 1（Static Analysis） | Bundle size check (`size-limit`) | Error | 每次 PR |
| Stage 4（E2E + A11y） | Lighthouse CI scores | Warn / Error | 每次 PR |
| Stage 5（Build） | Build time < 2min | Warn | 每次 PR |
| **Nightly Job** | API benchmark suite (autocannon) | Alert (Slack/Email) | 每日 |
| **Pre-Milestone** | k6 load test (full suite) | Manual review | M1/M2/M3 前 |

### 3.2 Bundle Size Gate

```yaml
# .github/workflows/ci.yml (Stage 1 addition)
- name: Check bundle size
  run: |
    pnpm --filter @intellinvest/web build
    pnpm --filter @intellinvest/web size-limit
```

失败时 PR 自动 comment：

```
⚠️ Bundle Size Regression
- ChatPanel.js: 28.5 KB → 35.2 KB (+23.5%)
- Limit: 30 KB (exceeded by 5.2 KB)
```

### 3.3 Lighthouse CI 集成

在 Stage 4 中运行（PR only）：

```yaml
- name: Lighthouse CI
  run: |
    pnpm --filter @intellinvest/web build
    lhci autorun --config=lighthouserc.json
```

### 3.4 Nightly Benchmark

```yaml
# .github/workflows/nightly-benchmark.yml
on:
  schedule:
    - cron: '0 3 * * *'    # 每日 UTC 03:00

jobs:
  benchmark:
    steps:
      - run: pnpm seed && pnpm --filter api start &
      - run: node perf/run-benchmarks.mjs
      - run: node perf/compare-baseline.mjs
      # 结果 → Slack webhook / PR comment on main
```

---

## 4. Load Test Plan

### 4.1 工具

[k6](https://k6.io/)（Grafana Labs，Go 编写，支持 VU 模拟）。

### 4.2 用户画像

| 画像 | 描述 | 权重 | 典型操作 |
|------|------|------|----------|
| **Casual** | 查看 Dashboard + 任务列表 | 60% | GET dashboard → GET tasks/today → 浏览 |
| **Active** | 创建策略 + 执行任务 + 审批 | 30% | POST strategy → GET tactics → POST daily-task → POST approve |
| **Power** | AI 生成 + 报告 + 社区 | 10% | POST strategy.generate → POST report.generate → GET community |

### 4.3 场景

引用 TESTING_STRATEGY §10.3：

| 场景 | VUs | Duration | Pass Criteria | 说明 |
|------|-----|----------|---------------|------|
| Normal Load | 50 | 5 min | p95 < 200ms, err < 1% | 日常负载模拟 |
| Peak Load | 200 | 2 min | p95 < 500ms, err < 5% | 峰值负载 |
| AI Burst | 20 AI VUs | 3 min | p95 < 15s, no timeout | 并发 AI 生成 |
| Soak Test | 30 | 30 min | 无内存泄漏, p95 稳定 | 长时间稳定性 |
| Ramp-up | 0→100 VUs/5min | 10 min | 无阶梯式延迟突增 | 扩缩能力验证 |

### 4.4 脚本位置

```
perf/k6/
├── scenarios/
│   ├── normal-load.js
│   ├── peak-load.js
│   ├── ai-burst.js
│   ├── soak-test.js
│   └── ramp-up.js
├── lib/
│   ├── api-client.js      # 封装 API 调用 + auth
│   └── user-profiles.js   # 画像权重分配
└── k6.config.js
```

### 4.5 执行计划

| 时机 | 场景 | 环境 | 负责人 |
|------|------|------|--------|
| Pre-M1 | Normal + AI Burst | Staging | Backend Lead |
| Pre-M2 | Normal + Peak + Soak | Staging | Backend Lead |
| Pre-M3 | Full suite (all 5) | Staging | Backend Lead + AI Lead |
| Pre-Production | Full suite | Production-like | Backend Lead |
| Quarterly | Normal + Soak | Production (read-only) | Ops |

### 4.6 容量基线记录

```jsonc
// perf/capacity-baseline.json
{
  "date": "2026-04-01",
  "environment": "staging",
  "results": {
    "max_rps_at_200ms_p95": 450,       // 最大吞吐（p95 < 200ms 条件下）
    "max_concurrent_users": 120,        // 最大并发（err < 1% 条件下）
    "max_ai_concurrent": 15,            // 最大 AI 并发（p95 < 15s 条件下）
    "memory_after_30min_soak": "256MB"  // 30min Soak 后内存占用
  }
}
```

---

## 5. AI Latency & Cost Monitoring

### 5.1 指标

引用 ADR-008、M-08 §16：

| 指标 | 目标 | 数据源 | 采集方式 |
|------|------|--------|----------|
| 首 token 延迟 | < 2s (QA-01-S04) | AIRun.first_token_ms | 每次 AI 调用记录 |
| 总生成时间 p95 | < 15s | AIRun.latency_ms | 每次 AI 调用记录 |
| Token 吞吐（input） | 监控 | AIRun.token_input | 按 use_case 聚合 |
| Token 吞吐（output） | 监控 | AIRun.token_output | 按 use_case 聚合 |
| 日 Token 消耗率 | < monthly_budget / 30 | SUM(AIRun.token_*) | 每日聚合 |
| Provider fallback 触发率 | < 5% | AIRun.fallback_used | 每日聚合 |

### 5.2 Provider 对比

每日聚合各 Provider 的延迟和成本：

| Provider | 平均延迟 | p95 延迟 | 每 1K tokens 成本 | Fallback 触发 |
|----------|----------|----------|------------------|--------------|
| Anthropic (Claude) | 跟踪 | 跟踪 | 跟踪 | — |
| OpenAI (GPT-4o) | 跟踪 | 跟踪 | 跟踪 | — |

**Provider 降级告警**：
- 当某 provider p95 > 2× 历史基线（7 日均值）→ 告警
- 当某 provider 错误率 > 10% → 自动 fallback 到备选 provider

### 5.3 预算告警

引用 ADR-008 §5：

| 阈值 | 检测时间 | 动作 |
|------|----------|------|
| 日预算 > 80% | 实时 | Soft limit warning → 用户提示 |
| 日预算 ≥ 100% | 实时 | Hard limit → 拒绝新请求（E5810） |
| 月预算 > 80% at mid-month | 每日 03:00 UTC | Admin 告警 |
| 月预算 > 95% | 每日 03:00 UTC | 自动切换低成本模型 |
| 全局月预算 > 90% | 每日 03:00 UTC | 全局告警 + 评估扩容 |

---

## 6. 测量基础设施

### 6.1 OpenTelemetry 集成

引用 M-11 §13：

```typescript
// apps/api/plugins/trace.ts
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

const sdk = new NodeSDK({
  traceExporter: new OTLPTraceExporter({
    url: process.env.OTEL_ENDPOINT,
  }),
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-http': { enabled: true },
      '@opentelemetry/instrumentation-fastify': { enabled: true },
    }),
  ],
});
```

**自定义 Span**：
- `ai.generate` — AI 调用完整 span（含 provider、model、token 计数）
- `db.query` — 数据库查询 span（含 table、operation、duration）
- `external.api` — 外部 API 调用 span（含 provider、status）

### 6.2 性能数据导出

benchmark 和 load test 结果导出为结构化 JSON，便于趋势分析：

```
perf/
├── baselines/           # autocannon 基线 (daily)
├── k6-results/          # k6 报告 (per milestone)
├── lighthouse-reports/  # Lighthouse CI 报告 (per PR)
└── capacity-baseline.json  # 容量基线 (quarterly)
```

### 6.3 Dashboard

| 层级 | 工具 | 指标 |
|------|------|------|
| 边缘 | Cloudflare Analytics | 请求量、边缘缓存命中率、TTFB |
| 应用 | OpenTelemetry → Grafana Cloud (M3+) | API 延迟分布、错误率、Span 追踪 |
| AI | 自定义聚合 Worker | Token 消耗、Provider 延迟、预算消耗率 |
| 前端 | Lighthouse CI + Web Vitals API | LCP/FID/CLS 分布、Bundle size 趋势 |

v3 初期使用 Cloudflare Analytics + 结构化日志；M3+ 评估引入 Grafana Cloud 完整可观测性栈。
