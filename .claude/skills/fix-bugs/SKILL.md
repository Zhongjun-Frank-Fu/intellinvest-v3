---
name: fix-bugs
description: 系统性修复一组 bug，强制 anti-regression 工作流（先列已知工作功能 → 修复 → 验证不破坏 → 测试全绿）。专治 chat/auth/builders/market 等脆弱子系统的反复回归。
---

# Fix Bugs — 反回归 Bug 修复工作流

为什么存在：根据 insights 报告，本仓库有 **43 次 buggy_code 摩擦** 和反复出现在 chat/auth/builders/market 子系统的回归。这个 skill 强制一套防回归流程，禁止"修一个坏一个"。

## 触发关键词

"修这些 bug"、"fix these bugs"、"修复一组问题"、"批量修 bug"、"chat 又坏了"、"login 又退出了"、"卡片不显示"、"图表不对"

## 参数

- `bugs`: 一组待修复 bug 描述（可以是列表、issue 号、或一段症状描述）
- `subsystem` (可选): 限定子系统范围，如 `chat`、`auth`、`builders`、`market`，默认 auto-detect

## 脆弱子系统清单（必须特别小心）

| Subsystem | 关键文件 | 核心冒烟测试 |
|-----------|---------|------------|
| **chat** | `apps/api/src/modules/chat/`、`apps/web/src/islands/chat/` | `chat-stream-smoke.test.ts`（14 断言） |
| **auth** | `apps/api/src/modules/identity/`、`apps/web/src/lib/auth-*.ts` | `auth.test.ts`、`session-monitor` 端到端 |
| **builders** | `apps/api/src/services/metrics/builders/` | `card-pipeline-v2.test.ts`、`backtest-pipeline.test.ts` |
| **market** | `apps/api/src/modules/market/`、`apps/api/src/services/market-data-gateway.ts` | `market.test.ts`、`market-data-gateway.test.ts` |

## 执行步骤（必须严格按顺序）

### Step 0 — 解析与去重

把用户的 bug 列表整理成结构化清单：

```markdown
## Bug Inventory
| # | Symptom | Subsystem (auto-detected) | Suspected file(s) |
|---|---------|---------------------------|-------------------|
| 1 | ... | chat | apps/api/src/modules/chat/routes.ts |
```

如果 bug 数量 ≤ 2 且都属于同一子系统 → 跳到 Step 2。
如果跨多个子系统 → 强制要求用户拆分会话（CLAUDE.md "Anti-Regression Rules #4"）：

> 「检测到 N 个 bug 跨 X 个子系统。建议拆分为 X 个独立会话，每次只动一个子系统。要继续还是拆分？」

### Step 1 — 列出"已知工作的功能"（防回归基线）

这是最关键的一步。**在写任何代码之前**，用 TodoWrite 创建一个"必须保持工作"清单：

```markdown
## 防回归基线（修改后必须仍然通过）
- [ ] 登录 → /me 返回 200 → guard 通过
- [ ] chat /stream 返回 SSE，第一个 event 是 `session`，最后包含 `done`
- [ ] chart_candlestick 卡片 candles.length >= 30
- [ ] backtest 结果 equity_curve 非空
- [ ] /v3/market/quote/AAPL 返回 200 或 503，永不 500
```

清单内容根据 detected subsystem 选取——参考下表：

#### chat 子系统基线
1. `chat-stream-smoke.test.ts` 全 14 个断言
2. SSE 第一个事件是 `session`，含 `conversation_id`
3. 至少出现一次 `done` 事件
4. 不在 chunk 中泄漏 stack trace

#### auth 子系统基线
1. `auth.test.ts` 全部通过
2. 登录后 `/me` 200 而非 401
3. Refresh 流程：access token 过期 → silent refresh → 不强制登出
4. 同站 cookie：`/api/*` 走同源代理而非跨域 fly.dev

#### builders 子系统基线
1. `card-pipeline-v2.test.ts` 全部通过
2. 任何 `chart_*` 卡片：`bar_count >= 30` 或显式 `_real_data: false`
3. 任何 builder 抛错时**不能**返回 AI 编造数据，必须 throw `MarketDataUnavailableError`

#### market 子系统基线
1. `market.test.ts` 全部 40 个断言通过
2. `market-data-gateway.test.ts` 全 13 个断言通过
3. 任何 GET 端点返回 200/503，永不 500

### Step 2 — 修复（一次只修一个 bug）

For each bug in inventory:

1. **理解根因**（不是猜测）：
   - 读相关代码至少 2 个文件
   - 用 Grep 确认问题不在其他地方重复出现
   - 如果根因不清楚，停下来 ask user

2. **最小化改动**：
   - 只改导致 bug 的代码
   - 禁止顺手 refactor、禁止"while I'm here"清理
   - 禁止修改无关的 import / 格式 / 注释

3. **edit → 等待 PostToolUse hooks 完成**（typecheck + tests + lint 自动跑）：
   - 如果 typecheck 红 → 修当前 edit 引入的错误，不修 pre-existing 错误
   - 如果 tests 红：
     - 如果是相关 bug 的测试 → 修
     - 如果是其他测试**回归** → ❌ 立即 revert，重新设计修复方案
   - 如果 lint 红 → 修

4. **mark bug as fixed in TodoWrite**

### Step 3 — 防回归验证

修完所有 bug 后，**强制运行**对应子系统的核心测试 + 防回归基线：

```bash
# chat
pnpm --filter @intellinvest/api test -- chat-stream-smoke chat.test
# auth
pnpm --filter @intellinvest/api test -- auth identity
# builders
pnpm --filter @intellinvest/api test -- card-pipeline backtest
# market
pnpm --filter @intellinvest/api test -- market
```

如果任何"已知工作的功能"清单项失败 → ❌ 报告回归，**不要继续修下一个 bug**，先解决回归。

最后跑一次全量测试：
```bash
pnpm --filter @intellinvest/api test
```

数字必须 ≥ 修复前（不能减少 passed 数）。

### Step 4 — 输出修复报告

```markdown
## /fix-bugs 修复报告

### Bugs Fixed
| # | Bug | Root cause | Files changed | Smoke test |
|---|-----|------------|---------------|------------|
| 1 | ... | ... | apps/api/src/.../X.ts:42 | chat-stream-smoke ✅ |

### Anti-Regression Verification
- [x] chat smoke: 14/14
- [x] auth tests: N/N
- [x] full suite: 1887/1887（修复前 1887 → 修复后 1887）

### Files Touched
- apps/api/src/modules/chat/routes.ts (+3 -2)
- apps/api/src/services/X.ts (+8 -1)

### NOT Touched (proves narrow scope)
- 没有顺手 refactor 任何无关代码
- 没有改动 import / 格式 / 注释
```

## 反模式（明确禁止）

- ❌ 同时修 chat + auth + builders 的 bug（→ 强制拆分会话）
- ❌ "顺便重构这段代码"
- ❌ 修 bug A 时回归了 bug B 但继续修 C（必须先解决 B 的回归）
- ❌ 在 fix 中加入新功能、新 helper、新抽象
- ❌ 用 `console.log` 之类 debug 代码留在 final commit
- ❌ 跳过 hooks 的红色输出继续编辑
- ❌ 当 adapter/数据源失败时，返回假数据让 UI 渲染（必须 throw typed error）

## 使用示例

```
/fix-bugs chat 流式聊天又开始返回 fallback text 而不是卡片了；
            登录后偶尔立刻 401（cookie 问题？）；
            chart_candlestick 只显示 8 根 bar
```

→ Skill 会：
1. 自动检测：bug 1=chat、bug 2=auth、bug 3=builders → 跨 3 子系统 → **建议拆分会话**
2. 如果用户坚持一次修：列出 3 套防回归基线（chat smoke + auth tests + builders tests）
3. 一次修一个，每次完成后跑对应 smoke
4. 全部完成后跑全量测试，确认 passed 数不减少

```
/fix-bugs auth login → 立刻 session expired
```

→ 单子系统、单 bug：
1. 列出 auth 防回归基线
2. 读 `auth-state.ts`、`auth-recovery.ts`、`session-monitor.ts`
3. 找根因（很可能是 cookie SameSite 或 PUBLIC_API_URL）
4. 最小化修复
5. 跑 `auth.test`、确认 1887 全绿
