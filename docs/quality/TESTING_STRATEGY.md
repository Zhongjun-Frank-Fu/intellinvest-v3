# IntelliInvestment v3 — Testing Strategy

> 本文档定义 v3 的测试分层策略、工具选型、覆盖率目标、CI 集成、AI 质量评估框架与无障碍测试方案。
>
> **覆盖 QAR Gap**: G-06-01, G-06-02, G-06-03, G-06-04, G-01-05, G-12-02

> **关联文档**: [Charter §17](PROJECT_CHARTER_v3.md) · [GLOSSARY](GLOSSARY.md) · [QAR](QUALITY_ATTRIBUTE_REQUIREMENTS.md) · [Module Spec Index](modules/MODULE_SPEC_INDEX.md) · [CC Spec Index](cc/CC_SPEC_INDEX.md)

| 字段     | 值           |
| -------- | ------------ |
| 状态     | Proposed     |
| 版本     | 0.1.0        |
| 创建日期 | 2026-03-12   |
| 关联     | QAR QA-06, QA-12, QAR_IMPROVEMENT_PLAN Phase 1 |

---

## 1. 测试金字塔

```
                    ┌─────────┐
                    │  E2E    │  ≈ 10%
                    │ (Smoke) │
                  ┌─┴─────────┴─┐
                  │ Integration  │  ≈ 25%
                  │ (API + DB)   │
                ┌─┴─────────────┴─┐
                │   Unit Tests     │  ≈ 55%
                │ (Logic + Schema) │
              ┌─┴─────────────────┴─┐
              │  Static Analysis     │  ≈ 10%
              │ (TypeCheck + Lint)   │
              └──────────────────────┘
```

| 层级 | 占比 | 目标 | 运行时间 |
|------|------|------|----------|
| Static Analysis | ~10% | TypeScript 编译 + ESLint + Schema validation | < 30s |
| Unit Tests | ~55% | 纯逻辑、schema 校验、状态机、工具函数 | < 60s |
| Integration Tests | ~25% | API 路由 + DB 操作 + 模块协作 | < 3min |
| E2E Tests | ~10% | 关键用户路径 smoke test | < 5min |

---

## 2. 工具选型

| 用途 | 工具 | 理由 |
|------|------|------|
| Unit + Integration Test Runner | **Vitest** | Vite 原生、ESM 支持、快速、pnpm workspace 友好 |
| API Integration Test | **Vitest + light-my-request** | Fastify 官方推荐的无网络测试方式 |
| Component Testing | **Vitest + @testing-library/react** | React 组件行为测试 |
| E2E | **Playwright** | 跨浏览器、可靠、支持 CI headless |
| Schema Validation | **Ajv** (from @intellinvest/contracts) | 已有 schema + validator 基础设施 |
| Coverage | **Vitest (c8/istanbul)** | 内置覆盖率报告 |
| Accessibility | **@axe-core/playwright** + **Lighthouse CI** | 自动化无障碍检测 |
| AI Output Quality | **Custom eval framework** | schema + snapshot + rubric 评估 |
| Visual Regression | 不做（v3 初期） | 成本高，Astro islands 变化少 |

---

## 3. 覆盖率目标

### 3.1 全局目标

| 度量 | 目标 | 说明 |
|------|------|------|
| 语句覆盖率 (Statement) | **≥ 80%** | CI 红线 |
| 分支覆盖率 (Branch) | **≥ 70%** | CI 红线 |
| 函数覆盖率 (Function) | **≥ 85%** | CI 红线 |

### 3.2 Per-Package 目标

| Package | Statement | Branch | 理由 |
|---------|-----------|--------|------|
| `@intellinvest/contracts` | ≥ 95% | ≥ 90% | Schema + validator 是系统根基 |
| `@intellinvest/database` | ≥ 85% | ≥ 75% | 数据层关键性高 |
| `@intellinvest/api` (业务模块) | ≥ 80% | ≥ 70% | 核心业务逻辑 |
| `@intellinvest/web` (Astro/React) | ≥ 60% | ≥ 50% | UI 层覆盖率通常较低 |
| `@intellinvest/testing` | N/A | N/A | 测试工具不算覆盖率 |

### 3.3 覆盖率 Gate

```yaml
# vitest.config.ts (workspace root)
coverage:
  provider: istanbul
  thresholds:
    statements: 80
    branches: 70
    functions: 85
  # 低于阈值则 CI fail
```

---

## 4. CI 测试 Pipeline

### 4.1 Pipeline 阶段

```
git push / PR
    │
    ▼
┌───────────────────────────────────────────────────────┐
│ Stage 1: Static Analysis (< 30s)                       │
│  ├── pnpm run typecheck       (tsc --noEmit)          │
│  ├── pnpm run lint            (eslint)                │
│  └── pnpm run validate:schemas (contracts CI check)   │
└───────────────────────┬───────────────────────────────┘
                        │ pass
                        ▼
┌───────────────────────────────────────────────────────┐
│ Stage 2: Unit Tests (< 60s)                            │
│  └── pnpm run test --filter='!**/e2e/**'              │
│      └── 覆盖率报告 → coverage gate check              │
└───────────────────────┬───────────────────────────────┘
                        │ pass
                        ▼
┌───────────────────────────────────────────────────────┐
│ Stage 3: Integration Tests (< 3min)                    │
│  ├── pnpm run test:integration                        │
│  │   └── SQLite in-memory + Fastify inject            │
│  └── Contract test: schema 一致性验证                  │
└───────────────────────┬───────────────────────────────┘
                        │ pass
                        ▼
┌───────────────────────────────────────────────────────┐
│ Stage 4: E2E + Accessibility (< 5min, on PR only)      │
│  ├── pnpm run test:e2e                                │
│  │   └── Playwright headless                          │
│  └── pnpm run test:a11y                               │
│      └── axe-core + Lighthouse CI                     │
└───────────────────────┬───────────────────────────────┘
                        │ pass
                        ▼
┌───────────────────────────────────────────────────────┐
│ Stage 5: Build (< 2min)                                │
│  └── pnpm run build                                   │
└───────────────────────────────────────────────────────┘

Total: < 10 min (匹配 QA-10-S01)
```

### 4.2 GitHub Actions 配置概要

```yaml
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      # Stage 1
      - run: pnpm run typecheck
      - run: pnpm run lint
      - run: pnpm --filter @intellinvest/contracts run validate:schemas
      # Stage 2
      - run: pnpm run test --coverage
      # Stage 3
      - run: pnpm run test:integration
      # Stage 4 (PR only)
      - if: github.event_name == 'pull_request'
        run: pnpm run test:e2e
      - if: github.event_name == 'pull_request'
        run: pnpm run test:a11y
      # Stage 5
      - run: pnpm run build
```

---

## 5. 测试分类详细定义

### 5.1 Unit Tests

**范围**：纯函数、service 逻辑（mock 依赖）、state machine、schema validators、utility functions

**原则**：
- 无 I/O（不访问 DB、不发 HTTP）
- 使用 mock/stub 隔离外部依赖
- 每个测试 < 100ms

**示例**：

```typescript
// packages/api/src/modules/strategy/__tests__/strategy.service.test.ts
import { describe, it, expect, vi } from 'vitest';
import { StrategyService } from '../strategy.service';

describe('StrategyService', () => {
  it('should reject generation if user has no goal', async () => {
    const mockRepo = { findGoalByUser: vi.fn().mockResolvedValue(null) };
    const service = new StrategyService(mockRepo, mockAI);

    await expect(service.generate('user-1')).rejects.toThrow('E3001');
  });
});
```

### 5.2 Integration Tests

**范围**：API 路由 + DB 操作 + 模块间协作（真实 DB，mock 外部 API）

**环境**：SQLite in-memory (via Drizzle)

**原则**：
- 使用 `light-my-request` (Fastify inject) 发送 HTTP 请求
- 每个测试用例独立数据（setup/teardown）
- Mock 外部 API（LLM、Broker、Market）使用 Mock Adapter

**示例**：

```typescript
// packages/api/src/modules/portfolio/__tests__/portfolio.integration.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { createTestApp } from '@intellinvest/testing';

describe('Portfolio API', () => {
  let app: TestApp;

  beforeEach(async () => {
    app = await createTestApp(); // SQLite in-memory + seed data
  });

  it('GET /api/portfolios should return only user-owned data', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/portfolios',
      headers: { cookie: app.authCookie('user-1') },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.data.every(p => p.user_id === 'user-1')).toBe(true);
  });
});
```

### 5.3 E2E Tests

**范围**：关键用户路径的 smoke test（浏览器级别）

**工具**：Playwright

**关键路径（≤ 10 个 E2E case）**：

| # | 路径 | 验证点 |
|---|------|--------|
| 1 | 注册 → 登录 → 看到 Dashboard | 认证 + 首屏渲染 |
| 2 | Onboarding → 设置 Goal → 生成 Strategy | 核心业务流 |
| 3 | 查看今日任务 → 完成一个任务 | 任务模块 |
| 4 | 查看持仓 → 看到资产列表 | 持仓模块 |
| 5 | 审批执行意图 → 确认 | Human-in-Loop |
| 6 | 查看报告 | 报告模块 |
| 7 | Chat → 发送消息 → 收到回复 | Chat 功能 |
| 8 | 登出 → 访问受保护页面 → 重定向到登录 | 认证保护 |

### 5.4 Static Analysis

| 检查 | 工具 | 配置 |
|------|------|------|
| 类型安全 | tsc --noEmit | 全量 strict mode |
| 代码风格 | ESLint + Prettier | monorepo 共享配置 |
| Schema 完整性 | validate-schemas.mjs | 48 schema 元数据检查 |
| 依赖方向 | eslint-plugin-boundaries | 禁止反向引用 |
| Import 检查 | eslint-plugin-import | 禁止循环依赖 |

---

## 6. Contract Testing

> **覆盖 QAR Gap**: G-06-03

### 6.1 Contract Test = Schema 一致性

v3 采用 **JSON Schema 作为 single source of truth**，Contract Testing 通过以下机制保证：

```
JSON Schema (packages/contracts/schemas/)
    │
    ├── 编译时 → TypeScript types (packages/contracts/types/)
    │   └── tsc 编译失败 = 类型不一致 = CI 红
    │
    ├── 运行时 → Ajv validators (packages/contracts/validators/)
    │   └── API 入口校验 + AI 输出校验
    │
    └── 测试时 → validator 单元测试
        └── 确保 schema 正确拒绝无效数据
```

### 6.2 Schema Validator 测试

每个 schema 必须有对应的 validator 测试（positive + negative cases）：

```typescript
// packages/contracts/__tests__/validators/strategy-version.test.ts
import { describe, it, expect } from 'vitest';
import { validateDomainStrategyVersion } from '../validators';

describe('StrategyVersion schema', () => {
  it('accepts valid data', () => {
    expect(validateDomainStrategyVersion(validFixture)).toBe(true);
  });

  it('rejects missing required fields', () => {
    expect(validateDomainStrategyVersion({})).toBe(false);
  });

  it('rejects invalid enum value', () => {
    expect(validateDomainStrategyVersion({
      ...validFixture,
      status: 'invalid',
    })).toBe(false);
  });

  it('rejects additional properties', () => {
    expect(validateDomainStrategyVersion({
      ...validFixture,
      extra_field: 'hacker',
    })).toBe(false);
  });
});
```

### 6.3 CI Contract Check

```
Stage 3 (Integration) 中执行：
1. pnpm --filter @intellinvest/contracts run validate:schemas  → 元数据完整
2. pnpm --filter @intellinvest/contracts run build             → types + validators 重新生成
3. pnpm run typecheck                                          → 消费方类型仍兼容
4. pnpm --filter @intellinvest/contracts run test              → validator 测试通过
```

---

## 7. AI Output Quality Testing

> **覆盖 QAR Gap**: G-06-02

### 7.1 三层 AI 测试策略

| 层级 | 测试类型 | 运行频率 | 说明 |
|------|----------|----------|------|
| L1 | **Schema Compliance** | 每次 CI | AI 输出必须通过 Ajv 校验 |
| L2 | **Snapshot Test** | 每次 CI | 对固定输入，输出结构稳定性检查 |
| L3 | **Evaluation Dataset** | 每周 / per-prompt-change | 人工评估 + 自动评分 |

### 7.2 L1: Schema Compliance Test

```typescript
// 已有机制 — AI Orchestrator 自动校验每次 AIResponse
// 测试确保 mock provider 的输出也通过 schema
it('strategy.generate mock output passes schema', () => {
  const mockOutput = createMockStrategyResponse();
  expect(validateAiStrategyGenerateResponse(mockOutput)).toBe(true);
});
```

### 7.3 L2: Snapshot Test

录制真实 AI 调用的 input/output（AIRun），用于回归测试：

```typescript
// 不调用真实 LLM，而是回放录制的响应
import { replayAIRun } from '@intellinvest/testing';

it('strategy.generate output structure is stable', async () => {
  const { input, expectedOutput } = replayAIRun('strategy-generate-001');
  const result = await orchestrator.generate(input, { provider: 'mock' });

  // 结构一致性（不比较具体内容值）
  expect(Object.keys(result)).toEqual(Object.keys(expectedOutput));
  expect(result.asset_allocation.allocations.length).toBeGreaterThan(0);
});
```

### 7.4 L3: Evaluation Dataset

```yaml
# eval/datasets/strategy-generate.eval.yaml
- id: eval-001
  description: "Conservative retiree with low risk"
  input:
    goal: "Retirement income"
    profile:
      risk_tolerance: conservative
      investment_horizon: short
      monthly_budget: "1000.00"
  rubric:
    schema_valid: true
    has_bond_allocation: true     # 保守型应包含债券
    max_equity_pct: 40            # 股票比例不应超过 40%
    has_rationale: true           # 必须包含逻辑说明
  expected_score: 0.8             # 最低通过分
```

**评估执行（CI 外，手动或定时）：**

```bash
pnpm run eval:ai --dataset strategy-generate --provider claude
# 输出：
# strategy-generate: 15/20 passed (75%), avg score: 0.82
# ❌ eval-007: equity_pct=55% exceeds max_equity_pct=40%
# ❌ eval-012: missing rationale for cash allocation
```

---

## 8. packages/testing 设计

> **覆盖 QAR Gap**: G-06-04

### 8.1 Package 结构

```
packages/
  testing/
    src/
      app.ts           # createTestApp() — Fastify + SQLite in-memory
      auth.ts           # createAuthCookie() — 测试用 JWT
      fixtures/         # 种子数据 fixtures
        users.ts
        strategies.ts
        portfolios.ts
        tasks.ts
        market.ts
      mocks/            # Mock adapters
        ai-provider.mock.ts
        broker-adapter.mock.ts
        market-adapter.mock.ts
      factories/        # Entity factory functions
        user.factory.ts
        strategy.factory.ts
        portfolio.factory.ts
        task.factory.ts
      replay/           # AI run replay data
        strategy-generate-001.json
        report-generate-001.json
      index.ts          # 统一导出
    package.json
```

### 8.2 Factory Pattern

```typescript
// packages/testing/src/factories/user.factory.ts
import { faker } from '@faker-js/faker';

export function createUser(overrides: Partial<User> = {}): User {
  return {
    id: faker.string.uuid(),
    email: faker.internet.email(),
    display_name: faker.person.fullName(),
    role: 'user',
    status: 'active',
    onboarding_status: 'completed',
    created_at: faker.date.past().toISOString(),
    updated_at: faker.date.recent().toISOString(),
    ...overrides,
  };
}
```

### 8.3 Mock AI Provider

```typescript
// packages/testing/src/mocks/ai-provider.mock.ts
export class MockAIProvider implements IAIProvider {
  private responses = new Map<string, unknown>();

  setResponse(useCase: string, response: unknown) {
    this.responses.set(useCase, response);
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    const mockOutput = this.responses.get(request.use_case);
    if (!mockOutput) throw new Error(`No mock for use_case: ${request.use_case}`);
    return {
      output: mockOutput,
      ai_run_id: 'mock-run-' + crypto.randomUUID(),
      usage: { input_tokens: 100, output_tokens: 200, total_tokens: 300 },
      latency_ms: 50,
      provider_id: 'mock',
      model_id: 'mock-model',
      fallback_used: false,
      degraded: false,
    };
  }
}
```

---

## 9. Accessibility Testing

> **覆盖 QAR Gap**: G-12-02

### 9.1 工具集成

| 工具 | 用途 | 运行方式 |
|------|------|----------|
| **@axe-core/playwright** | E2E 中检测 WCAG 违规 | Playwright test hook |
| **Lighthouse CI** | Performance + A11y 综合评分 | CI Stage 4 |
| **eslint-plugin-jsx-a11y** | JSX 静态检查 | CI Stage 1 (lint) |

### 9.2 axe-core 集成

```typescript
// e2e/a11y.spec.ts
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PAGES = [
  '/',
  '/dashboard',
  '/strategies',
  '/tasks',
  '/portfolio',
  '/reports',
  '/settings',
];

for (const page of PAGES) {
  test(`${page} should have no WCAG violations`, async ({ page: p }) => {
    await p.goto(page);
    const results = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();

    expect(results.violations).toEqual([]);
  });
}
```

### 9.3 Lighthouse CI 阈值

```json
{
  "ci": {
    "assert": {
      "assertions": {
        "categories:accessibility": ["error", { "minScore": 0.9 }],
        "categories:performance": ["warn", { "minScore": 0.8 }]
      }
    }
  }
}
```

### 9.4 A11y 开发规范

| 规范 | 检查方式 |
|------|----------|
| 所有交互元素有 ARIA label | eslint-plugin-jsx-a11y |
| 所有图片有 alt 属性 | eslint-plugin-jsx-a11y |
| 色彩对比度 ≥ 4.5:1 | axe-core |
| 所有功能可键盘完成 | Playwright keyboard test |
| focus 顺序合理 | Manual review + axe-core |

### 9.5 手动 Accessibility 审计计划

> **覆盖 QAR**: QA-12（自动化测试之外的手动审计补充）

自动化工具（axe-core、Lighthouse）可覆盖约 30-40% 的 WCAG 2.1 AA 标准。以下手动审计补充覆盖自动化无法检测的场景。

**审计频率**：每个 Milestone 结束时执行一次（M1/M2/M3）

**手动审计检查清单**：

| # | 检查项 | WCAG 准则 | 验证方式 |
|---|--------|-----------|----------|
| 1 | 屏幕阅读器完整旅程 | 1.3.1, 4.1.2 | VoiceOver (macOS) / NVDA (Windows) 完成核心流程 |
| 2 | 键盘-only 导航 | 2.1.1 | Tab/Shift+Tab/Enter/Escape 完成所有操作 |
| 3 | 认知负荷评估 | 3.1.5 | 核心流程步骤数 ≤ 5；无需记忆前序信息 |
| 4 | 动画/闪烁安全 | 2.3.1 | 所有动画 < 3 次/秒；提供 `prefers-reduced-motion` 支持 |
| 5 | 错误恢复 | 3.3.1, 3.3.3 | 表单错误有文字描述 + 建议修正；可撤销关键操作 |
| 6 | 触控目标大小 | 2.5.5 | 触控目标 ≥ 44x44px (mobile) |
| 7 | 文本缩放 | 1.4.4 | 浏览器 200% 缩放后布局不破坏 |
| 8 | 高对比度模式 | 1.4.11 | Windows 高对比度模式下界面可用 |

**核心旅程清单**（屏幕阅读器 + 键盘测试覆盖）：

| 旅程 | 页面 | 关键操作 |
|------|------|----------|
| 注册/登录 | /auth | 表单填写 → 提交 → 错误提示 |
| Onboarding | /onboarding | Goal 创建 → Strategy 生成 → 确认 |
| Dashboard | /dashboard | 查看任务 → 标记完成 → 查看持仓 |
| 交易审批 | /portfolio | 查看建议 → 审批/拒绝 → 确认 |
| 社区浏览 | /community | 搜索 → 查看详情 → 克隆策略 |
| Chat | /chat | 输入问题 → 查看流式回复 → 执行建议操作 |

**审计结果记录模板**：
```markdown
## A11y 审计报告 — M{N}
- 日期：YYYY-MM-DD
- 测试设备：{OS} + {浏览器} + {辅助工具}
- 发现问题：{数量}
- 各项通过/失败状态
- 修复建议与优先级
```

---

## 10. 性能测试 / 负载测试

> **覆盖 QAR Gap**: G-01-05
>
> **详细验证方案**: 见 [PERFORMANCE_VERIFICATION.md](PERFORMANCE_VERIFICATION.md)（前端 Performance Budget、API Benchmark Suite、CI Performance Gates、Load Test Plan、AI Latency & Cost Monitoring）

### 10.1 方案

| 阶段 | 工具 | 频率 |
|------|------|------|
| API Benchmark | **autocannon** (Node.js) | 每个 Milestone 前 |
| 负载测试 | **k6** | M3 前首次执行 |
| 前端性能 | **Lighthouse CI** | 每次 CI |

### 10.2 API Benchmark 场景

```javascript
// perf/api-benchmark.mjs
import autocannon from 'autocannon';

const scenarios = [
  { name: 'GET /api/portfolios', url: '/api/portfolios', method: 'GET' },
  { name: 'GET /api/tasks/today', url: '/api/tasks/today', method: 'GET' },
  { name: 'GET /api/strategies', url: '/api/strategies', method: 'GET' },
];

// 目标：p95 < 200ms, throughput > 100 rps per scenario
```

### 10.3 负载测试场景（M3+）

| 场景 | 并发用户 | 持续时间 | 通过标准 |
|------|----------|----------|----------|
| 正常负载 | 50 | 5min | p95 < 200ms, error rate < 1% |
| 峰值负载 | 200 | 2min | p95 < 500ms, error rate < 5% |
| AI 并发 | 20 (AI 请求) | 3min | p95 < 15s, 无超时 |

---

## 11. 测试命名与组织规范

### 11.1 文件命名

```
{module-name}.test.ts           # Unit tests
{module-name}.integration.test.ts  # Integration tests
{page-name}.e2e.ts              # E2E tests
{page-name}.a11y.ts             # Accessibility tests
```

### 11.2 测试组织

```
packages/api/src/modules/strategy/
  strategy.service.ts
  strategy.controller.ts
  __tests__/
    strategy.service.test.ts           # Unit
    strategy.controller.integration.test.ts  # Integration
```

### 11.3 Describe 命名规范

```typescript
describe('StrategyService', () => {
  describe('generate()', () => {
    it('should create strategy version with valid allocation', ...);
    it('should reject if no active goal exists', ...);
    it('should handle AI fallback gracefully', ...);
  });
});
```

---

## 12. 合约测试（Contract Testing）

### 12.1 目的

验证模块间 API 合约的向后兼容性，防止 Provider（API 提供方）的变更破坏 Consumer（调用方）。

### 12.2 测试层级

| 层级 | 工具 | 验证内容 | 运行时机 |
|------|------|---------|---------|
| Schema 合约 | JSON Schema + `ajv` | request/response 结构符合 packages/contracts/ 定义 | 每次 PR |
| API 集成合约 | Vitest + Fastify inject | 端点返回符合 OpenAPI spec 的响应 | 每次 PR |
| Provider 适配合约 | Vitest + Mock Server | 外部 API 响应格式未变（Broker/AI Provider） | 每日 CI |

### 12.3 Schema 合约测试

```typescript
// packages/contracts/__tests__/schema-compat.test.ts
import Ajv from 'ajv';
import { strategyVersionSchema } from '../schemas/strategy-version.schema.json';

describe('Schema backward compatibility', () => {
  it('should accept response from previous version', () => {
    const ajv = new Ajv({ allErrors: true });
    const validate = ajv.compile(strategyVersionSchema);
    // 使用 v3.0.0 时录制的真实响应快照
    const result = validate(previousVersionSnapshot);
    expect(result).toBe(true);
  });
});
```

### 12.4 Breaking Change 检测

CI 管线中增加合约检查步骤：

```yaml
# .github/workflows/ci.yml (概念)
contract-test:
  steps:
    - name: Schema compatibility check
      run: pnpm run test:contracts
    - name: OpenAPI diff check
      run: |
        # 比较当前 OpenAPI spec 与 main 分支
        # 检测 breaking changes（移除字段、类型变更等）
        npx oasdiff breaking main...HEAD --format json
```

### 12.5 外部 Provider 合约验证

对外部 API（Alpaca Broker、Alpha Vantage、AI Provider）维护响应快照：

| Provider | 快照路径 | 更新频率 | 验证方式 |
|----------|---------|---------|---------|
| Alpaca | `__fixtures__/alpaca/*.json` | 每月 | JSON Schema 匹配 |
| Alpha Vantage | `__fixtures__/alpha-vantage/*.json` | 每月 | JSON Schema 匹配 |
| AI Provider | `__fixtures__/ai-provider/*.json` | 每次 prompt 变更 | 结构匹配（内容不校验） |

当外部 API 响应格式变更导致快照不匹配时，CI 告警并生成 issue。

---

## 13. 测试运行命令汇总

| 命令 | 说明 |
|------|------|
| `pnpm run test` | 全量 unit + integration |
| `pnpm run test --filter @intellinvest/api` | 单包测试 |
| `pnpm run test:watch` | 开发模式 watch |
| `pnpm run test:integration` | 仅 integration |
| `pnpm run test:e2e` | Playwright E2E |
| `pnpm run test:a11y` | 无障碍测试 |
| `pnpm run test:coverage` | 含覆盖率报告 |
| `pnpm run eval:ai` | AI 质量评估 |
| `pnpm run perf:api` | API benchmark |
