# FEAT-15: Card Pipeline V2 — Architecture Compatibility Audit

| Field | Value |
|-------|-------|
| Status | Complete |
| Date | 2026-04-05 |
| Scope | FEAT-15 Tech Spec 与现有 v0.14 代码的交叉验证 |
| Method | 4 维并行审计 (HSM 集成 / 数据层 / 前端 / DB+Events) |

---

## 1. 审计总结

| 维度 | 状态 | 发现 |
|------|------|------|
| HSM 集成点 | ⚠️ 3 处不匹配 | entry_action 调用方式 / SSE 发射位置 / Container 注入模式 |
| 数据访问层 | ✅ 85% 兼容 | Repository 方法全部存在; 2 处类型不匹配 |
| 前端渲染链 | ✅ 90% 兼容 | composite category 已存在; 缺少 CompositeCardData |
| DB + Events | ✅ 100% 兼容 | Drizzle 模式完全匹配; domain event 无冲突 |

**结论**: 无架构级阻塞。3 处 HIGH severity 问题需在实现时修正 Tech Spec 设计。

---

## 2. HIGH Severity 问题 (必须修正)

### H-1: SSE 发射位置与 Tech Spec 假设不符

**Tech Spec 假设**: CardEmitter 直接嵌入 `streaming-hsm-bridge.ts`

**实际架构**:
- `streaming-hsm-bridge.ts` **不直接写 SSE**
- Bridge 返回 `BridgeResult` 结构体 (含 `card_shell?: CardShell`)
- **Route handler** (`routes.ts`) 负责调用 `emitCardShell(sse, result.card_shell)` 发射 SSE

**SSEWriter 接口** (已存在):
```typescript
export type SSEWriter = (event: string, data: Record<string, unknown>) => void;
```

**修正方案**:
- CardEmitter 应接入到 `routes.ts` 的 streaming handler 中, 而非 bridge 内部
- Bridge 返回的 `BridgeResult` 需扩展为可包含 `CardEvent[]`
- Tech Spec M5 改为: 修改 `routes.ts` 的 SSE 输出循环, 增加 CardEvent 处理分支

### H-2: Container 是 Interface, 非 Object Literal

**Tech Spec 假设**: 直接向 container 对象添加属性

**实际架构**:
```typescript
// container.ts
export interface Container {
  env: Env;
  db: DatabaseClient;
  eventBus: IEventBus;
  orchestrator?: AIOrchestrator;  // ← 已有 optional 模式
  sessionStore: ISessionStore;
  streamBus: StreamBus;
  // 30+ repositories...
}
```

**修正方案**:
- 新增字段必须先修改 `Container` **interface 定义**
- 然后在 `createContainer()` 函数中实例化
- 建议使用 optional (`?`) 标记, FF 控制:
```typescript
export interface Container {
  // ... existing ...
  cardOrchestrator?: CardOrchestrator;
  resolverRegistry?: ResolverRegistry;
  formStore?: IFormStore;
  marketDataLayer?: IMarketDataLayer;
}
```

### H-3: CardExpectation 缺少表单字段元数据

**Tech Spec 假设**: FormCage.schema 从 CardExpectation 派生

**实际 CardExpectation 接口**:
```typescript
interface CardExpectation {
  primary: string;
  alternatives?: string[];
  required_fields: string[];    // ← 只有字段名, 无类型/选项/验证
  optional_fields?: string[];
  allow_no_card: boolean;
}
```

**但前端已有完整的 FormFieldDef**:
```typescript
interface FormFieldDef {
  key: string;
  label: string;
  label_zh?: string;
  type: 'text' | 'currency' | 'date' | 'select' | 'textarea' | 'number'
      | 'checkbox' | 'toggle' | 'slider' | 'multi_select' | 'tag_input';
  required?: boolean;
  options?: FormFieldOption[];
  min?: number; max?: number;
  hint?: string;
}
```

**而且表单字段目前硬编码在各 handler 中** (如 strategy-handler.ts 手写 7 个 FormField)

**修正方案** (二选一):
- **(A) 扩展 CardExpectation**: 增加 `form_fields?: FormFieldDef[]` 字段, 集中管理
- **(B) 独立映射表**: 创建 `INTENT_FORM_SCHEMAS: Record<string, FormFieldDef[]>`, 与 expectations 平行

**建议**: 方案 A, 保持单一真相源

---

## 3. MEDIUM Severity 问题 (实现时注意)

### M-1: entry_action 调用模式差异

**Tech Spec 假设**: 在 `entry_action` 内调用 `CardOrchestrator.execute(plan)`

**实际模式**:
- `entry_action` 的签名: `(ctx: FlowContext) => Promise<PageResult>`
- `PageResult` 返回 `card_data?: Record<string, unknown>` 或 `cards?: CardDirective[]`
- 页面引擎 (`page-engine.ts`) 调用 `entry_action`, 然后 bridge 拿 `PageResult` 构建 `BridgeResult`

**影响**: CardOrchestrator 的输出 (`AsyncIterable<CardEvent>`) 与 `PageResult.cards[]` 格式不同

**修正**: 在 `entry_action` 内部调用 Orchestrator 后, 将 `CardEvent[]` 转换为 `CardDirective[]` 放入 `PageResult`。或者, 在 bridge 层拦截 `PageResult`, 检测到 composite plan 时改走 CardOrchestrator 路径。

### M-2: CompositeShell 作为独立类型 vs 通用 CardShell

**Tech Spec 假设**: 新增独立的 `CompositeShell` 类型

**实际模式**:
- `CardShell` 是通用结构, 不区分 single/composite
- CTIE v1 已有 `prefer_composite: boolean` 信号 (在 complexity signal 中)
- `CardStatus = 'shell' | 'loading' | 'ready' | 'error'` 无 `'composite'`

**修正**: CompositeShell 应作为 `CardShell` 的**扩展子类型**而非替代:
```typescript
interface CompositeCardShell extends CardShell {
  layout: CompositeLayout;
  slots: SlotPlaceholder[];
}
```

### M-3: OHLCV 数据获取路径

**Tech Spec 假设**: ChartResolver 通过 MarketDataLayer.resolveHistorical() 获取 OHLCV

**实际发现**:
- `OhlcvRepository` **已存在且已注入到 Container** (但当前未被任何代码调用)
- `MarketRepository` 无 OHLCV 方法

**修正**: ChartResolver 应直接使用 `container.ohlcvRepo` 而非通过 MarketDataLayer 中转, 或者 MarketDataLayer 内部组合 ohlcvRepo。

### M-4: 复合推断位置

**Tech Spec 假设**: 在 card-type-inferrer.ts 增加独立 `inferComposite()` 分支

**实际模式**:
- CTIE v1 已有复合信号: `computeComplexitySignal()` 返回 `prefer_composite: boolean`
- 复合检测融入 `weightedScore()` 的 complexity 加权 (W=0.15)
- 已有复合卡类型提升: `comparison_table`, `market_analysis`, `portfolio_review`, `strategy_report`

**修正**: 不是增加独立分支, 而是将 `CompositeInferRule[]` 作为 `inferCardType()` 的**前置拦截器** — 先匹配复合规则, 不命中再走原有单卡评分。

---

## 4. 验证通过项 (无需修改)

### ✅ Repository 方法完全匹配

| Repository | FEAT-15 需要的方法 | 实际存在 |
|------------|-------------------|---------|
| strategyRepo | `findByUserId()`, `findActiveByUserId()`, `findById()` | ✅ 全部存在 |
| dailyTaskRepo | `findByDateAndUser()`, `findPendingByDateAndUser()` | ✅ 全部存在 |
| goalRepo | `findByUserId()`, `findById()` | ✅ 全部存在 |
| portfolioRepo | `findByUserId()`, `findActiveByUserId()`, `findById()`, `findPositions()` | ✅ 全部存在 |
| marketRepo | `getQuote()`, `upsertQuotes()` | ✅ 存在 |
| ohlcvRepo | 历史 OHLCV 查询 | ✅ 已注入但未使用 |

### ✅ 前端 CardCategory 已包含 'composite'

```typescript
type CardCategory = 'metrics' | 'table' | 'chart' | 'list' | 'composite';
// 11 个现有 card_type 已标记为 composite category
```

### ✅ FormFieldDef 完全匹配

Tech Spec 中 `FormSchema.fields` 复用 `FormFieldDef` 类型 — 前后端定义一致, 无需适配。

### ✅ Drizzle Schema 模式完全匹配

提议的 `form_cages` 表遵循现有模式:
- `text('id').primaryKey().$defaultFn(createId)` — 字符串 UUID
- `text('status', { enum: [...] })` — 枚举状态
- `text('...', { mode: 'json' }).$type<...>()` — JSON 字段
- `text('created_at').default(sql\`(datetime('now'))\`)` — 时间戳

### ✅ Domain Event 系统完全兼容

- `IEventBus.publish(event: DomainEvent)` 接口可直接发射 FormCage 事件
- `safePublish()` 模式确保事件失败不阻塞请求
- `domainEvents` 表自动持久化所有事件

### ✅ Flow Definition 完全兼容

- `PageDefinition.entry_action` 可在内部调用 FormCage 创建
- `PageResult.cards[]` (CardDirective[]) 支持多卡片输出
- `SessionState.pending_form` 可与 FormCage 向下兼容

### ✅ CardForm.tsx 接口完全兼容

- `CardFormProps.fields: FormFieldDef[]` 可直接接收 FormCage.schema.fields
- `initialValues` 对应 FormCage.prefilled
- `submitting` / `progress` 支持提交状态

---

## 5. Tech Spec 修正清单

| ID | 位置 | 原始描述 | 修正为 |
|----|------|---------|--------|
| FIX-1 | N4 card-emitter.ts | "CardEvent → SSE 转换" 在 bridge 中 | CardEmitter 接入到 `routes.ts` streaming handler, 非 bridge |
| FIX-2 | M5 streaming-hsm-bridge.ts | "接入 CardEmitter" | 改为: bridge `BridgeResult` 扩展 `card_events?: CardEvent[]` 字段, routes.ts 消费 |
| FIX-3 | M8 container.ts | "注入 CardOrchestrator" | 先修改 Container **interface**, 使用 optional 字段, 在 `createContainer()` 中 FF 控制实例化 |
| FIX-4 | M2 card-entity.ts | "增加 CompositeShell 类型" | CompositeCardShell **extends** CardShell, 非替代 |
| FIX-5 | M3 card-expectations.ts | "新增复合卡片 expectations" | 同时增加 `form_fields?: FormFieldDef[]` 字段解决 H-3 |
| FIX-6 | N9 market-data.resolver.ts | "MarketDataLayer.resolveHistorical()" | 改为: ChartResolver 直接使用 `container.ohlcvRepo`, MarketDataLayer 仅处理实时数据 |
| FIX-7 | N13 composite-inferrer.ts | "在 card-type-inferrer.ts 增加 inferComposite() 分支" | 改为: CompositeInferRule[] 作为 inferCardType() 的前置拦截器 |
| FIX-8 | §4.4 FormCage 实体 | "ttl_ms: integer, created_at: integer(timestamp_ms)" | 改为: `text('created_at').default(sql\`(datetime('now'))\`)`, 与现有 schema 时间戳模式一致 |

---

## 6. 架构影响热力图

```
                          FEAT-15 改动热度
                    ┌─────────────────────────────┐
    packages/       │                              │
    ├── config      │  ● constants.ts (新增常量)    │  LOW
    ├── domain      │  ●● schema/ (新表)            │  MEDIUM
    │               │  ● events/ (新事件类型)       │  LOW
    ├── streaming   │  ●● types.ts (新 SSE 事件)    │  MEDIUM
    ├── contracts   │                              │  NONE
    └── ai          │                              │  NONE
                    │                              │
    apps/api/       │                              │
    └── modules/    │                              │
        └── chat/   │                              │
            ├── pipeline/     │ ●●●●● (全新)        │  HIGH (新增核心)
            ├── resolvers/    │ ●●●●● (全新)        │  HIGH (新增核心)
            ├── form-cage.ts  │ ●●●● (全新)         │  HIGH (新增)
            ├── routes.ts     │ ●●● (SSE 输出改)    │  MEDIUM-HIGH
            ├── card-entity.ts│ ●● (类型扩展)       │  MEDIUM
            ├── hsm/          │                     │
            │   ├── card-type-inferrer │ ●●● (复合推断) │ MEDIUM-HIGH
            │   ├── card-expectations  │ ●● (form fields)│ MEDIUM
            │   ├── session-router     │ ● (FF 分支)     │ LOW
            │   └── events.ts          │ ● (新事件)      │ LOW
            ├── market-data-resolver   │ ●● (封装为接口) │ MEDIUM
            └── *-handler.ts          │ ● (薄代理, 后续)│ LOW (Phase 2+)
                    │                              │
    apps/web/       │                              │
    └── islands/    │                              │
        └── cards/  │                              │
            ├── CompositeLayout.tsx │ ●●●● (全新)   │  HIGH (新增)
            ├── CompositeSlot.tsx   │ ●●● (全新)    │  MEDIUM-HIGH
            ├── CardRenderer.tsx    │ ●● (路由扩展) │  MEDIUM
            └── CardShell.tsx       │ ● (props 扩展)│  LOW
    └── lib/        │                              │
        ├── composite-card-renderer │ ●●● (全新)   │  MEDIUM-HIGH
        ├── incremental-card-renderer│ ●● (扩展)   │  MEDIUM
        └── chat-cards.ts           │ ● (类型)     │  LOW
                    └─────────────────────────────┘
```

**影响范围**: 30 个新文件 + 15 个修改文件, 集中在 `apps/api/src/modules/chat/` 和 `apps/web/src/islands/cards/`。对 `packages/` 层改动极小 (常量 + 新表 + 事件类型), 不影响其他模块。
