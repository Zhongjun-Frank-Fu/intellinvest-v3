# ALLOC-02: Implementation Allocation — 实现分配视图

> **关联文档**: [MODULE_SPEC_INDEX §3](../modules/MODULE_SPEC_INDEX.md) · [PROJECT_CHARTER §9](../project/PROJECT_CHARTER_v3.md) · [ADR-001](../adr/ADR-001-deployment-topology.md) · [ALLOCATION_SPEC_INDEX](ALLOCATION_SPEC_INDEX.md)

> 本文档定义 IntelliInvestment v3 各模块到代码包的实现映射。权威模块→Package 映射见 MODULE_SPEC_INDEX §3，本文档扩展至共享包职责、依赖方向和构建产物。

---

## 1. Monorepo 结构概览

```
intellinvest-v3/
├── apps/
│   ├── web/                    # M-01 Web Experience (Astro + React, 32 pages, 84 islands)
│   └── api/                    # Fastify API Server (115+ endpoints)
│       └── src/modules/
│           ├── identity/       # M-02 Identity & Access (11 endpoints)
│           ├── strategy/       # M-03 Strategy (25 endpoints, incl. tactics)
│           ├── task/           # M-04 Tactic & Task (10 endpoints)
│           ├── portfolio/      # M-05a Portfolio (14 endpoints)
│           ├── execution/      # M-05b Execution (7 endpoints)
│           ├── market/         # M-06 Market Intelligence (12 endpoints)
│           ├── report/         # M-07 Reporting (3 endpoints) ← 注意: 目录名为 report/ 非 reporting/
│           ├── chat/           # M-08 AI Bridge (25 endpoints, domain handlers)
│           ├── connector/      # M-09 Connector Hub (6 endpoints)
│           ├── community/      # M-10 Community (7 endpoints)
│           ├── audit/          # M-11 Audit & Ops (5 endpoints)
│           ├── admin/          # M-12 Admin / Control Plane (8 endpoints)
│           ├── conversation/   # M-13 Conversation (6 endpoints)
│           ├── notification/   # M-14 Notification (5 endpoints)
│           ├── eval/           # M-15 Eval (framework only)
│           └── health/         # M-16 Health (liveness/readiness)
├── packages/
│   ├── domain/                 # 领域对象、Drizzle schema、repositories、events
│   ├── ai/                     # M-08 AI Orchestration lib (Prompt Registry, Providers)
│   ├── contracts/              # JSON Schema + TypeScript 类型
│   ├── connectors/             # M-09 外部适配器 (Broker, Market, Messaging)
│   ├── config/                 # 环境变量、业务常量、SSOT 枚举
│   ├── streaming/              # EventBus + StreamBus (InMemory / Kafka)
│   ├── testing/                # 测试工具 (dev only)
│   └── ui/                     # 共享 UI 组件 (dev only)
├── evals/                      # Python 评估框架 (DeepEval)
├── docs/                       # 架构文档（本目录）
├── docker-compose.yml          # Docker 部署 (ADR-001 fallback)
├── pnpm-workspace.yaml
└── turbo.json
```

---

## 2. 模块 → Package 详细映射

| 模块 | 主代码路径 | 共享包依赖 |
|------|-----------|-----------|
| M-01 Web Experience | `apps/web/` | contracts, config |
| M-02 Identity & Access | `apps/api/src/modules/identity/` | domain, contracts, config |
| M-03 Strategy | `apps/api/src/modules/strategy/` | domain, contracts, config, ai |
| M-04 Tactic & Task | `apps/api/src/modules/task/` | domain, contracts, config, ai |
| M-05a Portfolio | `apps/api/src/modules/portfolio/` | domain, contracts, config, connectors |
| M-05b Execution | `apps/api/src/modules/execution/` | domain, contracts, config, connectors |
| M-06 Market Intelligence | `apps/api/src/modules/market/` | domain, contracts, config, connectors |
| M-07 Reporting | `apps/api/src/modules/report/` | domain, contracts, config, ai |
| M-08 AI Orchestration | `packages/ai/` + `apps/api/src/modules/chat/` | contracts, config |
| M-09 Connector Hub | `packages/connectors/` + `apps/api/src/modules/connector/` | domain, contracts |
| M-10 Community | `apps/api/src/modules/community/` | domain, contracts |
| M-11 Audit & Ops | `apps/api/src/modules/audit/` | domain, contracts |
| M-12 Admin | `apps/api/src/modules/admin/` | domain, config |
| M-13 Conversation | `apps/api/src/modules/conversation/` | domain |
| M-14 Notification | `apps/api/src/modules/notification/` | domain, streaming |
| M-15 Eval | `apps/api/src/modules/eval/` | domain |
| M-16 Health | `apps/api/src/modules/health/` | — |

---

## 3. 共享包职责

| 包名 | 路径 | 职责 | 消费者 |
|------|------|------|--------|
| **domain** | `packages/domain/` | Drizzle schema (40+ 表)、repositories (26+)、events (EventBus, DomainEvent) | M-02~M-16 全部后端模块 |
| **ai** | `packages/ai/` | AIOrchestrator、Provider Adapter (Anthropic/OpenAI)、PromptRegistry (版本化)、TokenTracker、BudgetChecker | M-03, M-04, M-07, M-08 (chat bridge) |
| **contracts** | `packages/contracts/` | JSON Schema 定义、TypeScript 类型导出、API 请求/响应类型 | 全部模块 |
| **connectors** | `packages/connectors/` | 外部服务适配器（BrokerAdapter、MarketAdapterManager — 7+ data sources） | M-05, M-06, M-09 |
| **config** | `packages/config/` | 环境变量 (Zod validated)、业务常量 (300+ constants)、SSOT 枚举 (22 enum types) | 全部后端模块 |
| **streaming** | `packages/streaming/` | StreamBus (InMemory/Kafka)、EventBus integration | M-08 (chat), M-14 (notification) |

---

## 4. 包依赖图

```
apps/web ──────────────► packages/contracts
         │               packages/config
         │
apps/api/modules/* ──────────► packages/contracts
         │                         ▲
         ├──► packages/domain ─────┘
         │         ▲
         ├──► packages/config
         │
         ├──► packages/ai ──────► packages/contracts
         │
         ├──► packages/streaming
         │
         └──► packages/connectors ──► packages/contracts
                    │
                    └──► packages/domain
```

**依赖规则**：

| 规则 | 说明 |
|------|------|
| `contracts` 不依赖任何其他包 | 纯类型定义，零运行时依赖 |
| `domain` 仅依赖 `contracts` | 领域逻辑引用类型定义 |
| `ai` 仅依赖 `contracts` | AI 层不直接依赖业务领域 |
| `connectors` 依赖 `contracts` + `domain` | 适配器需要领域类型和合约类型 |
| `apps/*` 可依赖任意 `packages/*` | 应用层是消费者 |
| **禁止**：`packages/*` → `apps/*` | 共享包不依赖应用层 |
| **禁止**：`ai` ↔ `domain` 互相依赖 | 保持 AI 层与业务层解耦 |
| **禁止**：`ai` ↔ `connectors` 互相依赖 | AI 调用通过业务模块中转 |

---

## 5. 构建产物映射

| 源码 | 构建工具 | 产物 | 部署目标 |
|------|---------|------|---------|
| `apps/web/` | Astro build (`@astrojs/cloudflare`) | `dist/` (static + _worker.js) | Cloudflare Pages |
| `apps/api/` | TypeScript → ESM (esbuild/tsup) | `dist/` (Node.js bundle) | Cloudflare Containers |
| `packages/domain/` | TypeScript → ESM | `dist/` (被 apps/ 打包引用) | 不独立部署 |
| `packages/ai/` | TypeScript → ESM | `dist/` | 不独立部署 |
| `packages/contracts/` | TypeScript → .d.ts + ESM | `dist/` (类型 + JS) | 不独立部署 |
| `packages/connectors/` | TypeScript → ESM | `dist/` | 不独立部署 |

**构建顺序**（依赖拓扑序）：

```
1. packages/contracts    (无依赖)
2. packages/domain       (← contracts)
3. packages/ai           (← contracts)     } 可并行
4. packages/connectors   (← contracts, domain) } 等 domain 完成
5. apps/api              (← 全部 packages)
6. apps/web              (← contracts)      } 可与 api 并行
```

---

## 6. 构建管线与增量编译

### 6.1 构建工具选型

| 工具 | 用途 | 选型理由 |
|------|------|----------|
| **Turborepo** | Monorepo 任务编排 | 增量构建、远程缓存、依赖拓扑感知 |
| **esbuild** (via tsup) | TypeScript → ESM 编译 | 极速编译（< 1s per package） |
| **Astro build** | Web App 构建 | SSG/SSR + Islands 架构原生支持 |

### 6.2 增量构建策略

```jsonc
// turbo.json
{
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],      // 先构建依赖包
      "outputs": ["dist/**"],
      "cache": true                  // 启用缓存（内容 hash 不变则跳过）
    },
    "test": {
      "dependsOn": ["build"],
      "cache": true
    },
    "lint": {
      "cache": true
    }
  }
}
```

**缓存策略**：

| 缓存层 | 范围 | 说明 |
|--------|------|------|
| 本地文件缓存 | 开发者机器 | `node_modules/.cache/turbo`，默认启用 |
| 远程缓存 (M3+) | CI/CD + 团队共享 | Turborepo Remote Cache / Vercel，减少 CI 构建时间 |

### 6.3 CI/CD 管线

```
git push → CI trigger
  ├── lint (全量，cached)
  ├── typecheck (全量，cached)
  ├── build (增量，依赖拓扑序)
  ├── test (增量，仅受影响 packages)
  └── deploy (仅 apps/web + apps/api 变更时触发)
```

**构建性能目标**：

| 指标 | 目标 | 说明 |
|------|------|------|
| 冷构建 (全量) | < 60s | 所有 packages + apps |
| 热构建 (增量) | < 10s | 仅变更 package |
| CI 全流程 | < 3min | lint + build + test + deploy |

---

## 7. 进程内模块契约与 Import 卫生（MOD-208/213）

### 7.1 进程内模块间调用契约

v3 所有 API 模块在同一进程内运行，模块间调用是函数调用而非 RPC。但仍需通过 `packages/contracts/` 定义的接口进行：

| 规则 | 说明 |
|------|------|
| 接口定义 | 模块间调用通过 `packages/contracts/src/{consumer}-{provider}-contract.ts` 定义 |
| 实现注入 | 运行时通过依赖注入（DI container）将实现注入消费方 |
| 不直接 import 实现 | 消费方 import 接口类型，不 import 提供方的内部实现 |
| 未来兼容 | 当模块拆分为独立服务时，只需将 DI 绑定从本地实现改为 RPC client |

```typescript
// packages/contracts/src/strategy-task-contract.ts
export interface StrategyTaskContract {
  getStrategyVersionForTaskGeneration(versionId: string): Promise<StrategyVersionView>;
}

// apps/api/modules/strategy/strategy-task-contract.impl.ts
export class StrategyTaskContractImpl implements StrategyTaskContract { ... }

// apps/api/bootstrap.ts (DI 注册)
container.bind<StrategyTaskContract>(TOKENS.StrategyTaskContract)
  .to(StrategyTaskContractImpl);
```

### 7.2 Import 卫生规则（CI 强制）

```jsonc
// .eslintrc.js — import/no-restricted-paths 规则
{
  "rules": {
    "import/no-restricted-paths": ["error", {
      "zones": [
        // 禁止模块间直接 import
        {
          "target": "apps/api/modules/task/**",
          "from": "apps/api/modules/strategy/**",
          "message": "Use StrategyTaskContract from packages/contracts/"
        },
        // 禁止 packages/ → apps/
        {
          "target": "packages/**",
          "from": "apps/**",
          "message": "Shared packages must not depend on app layer"
        },
        // 禁止业务模块直接 import provider SDK
        {
          "target": "apps/api/modules/**",
          "from": ["openai", "@anthropic-ai/sdk", "@cloudflare/*"],
          "message": "Use M-08 AI Orchestrator or packages/infra/ adapter"
        }
      ]
    }]
  }
}
```

**CI 验证**：`pnpm run lint` 在 CI 中运行，违反 import 规则则构建失败。
