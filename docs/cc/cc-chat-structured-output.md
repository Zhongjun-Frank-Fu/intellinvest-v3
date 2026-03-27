# CC-13: Chat Structured Output Protocol

> **关联文档**: [CC-05 AI Orchestration Flow §8](cc-ai-orchestration-flow.md) · [CC-11 Chat Intent Routing](cc-chat-intent-routing.md) · [CC-12 Chat Risk Evaluation](cc-chat-risk-evaluation.md) · [CC-15 Chat Emotion Adaptive](cc-chat-emotion-adaptive.md) · [M-01 Web Experience §25](../modules/module-web-experience.md) · [GLOSSARY](../GLOSSARY.md)

> 本文档定义 Chat AI 响应中各业务域（CC-11）的结构化输出格式、按钮协议和再生成机制。所有结构化内容嵌入 `ChatResponse.message`（Markdown 格式），不改变 CC-05 §8.2 的 ChatResponse schema。

---

## 1. 设计原则

1. **Markdown 格式 v3**：所有域结构化内容使用 Markdown 编写，嵌入 `ChatResponse.message` 字段中；前端解析 Markdown 渲染富文本
2. **Schema 不变**：不新增 ChatResponse 字段，域特定内容通过 Markdown 结构约定（标题、分隔线、代码块）传递
3. **按钮通过 ChatAction**：可操作项通过 CC-05 §8.2 已有的 `ChatAction` 机制传递，不在 Markdown 中嵌入交互元素
4. **域独立格式**：各域定义独立的 Markdown 结构约定，前端按域渲染差异化 UI

---

## 2. D1 — 策略/战术/任务域输出格式

### 2.1 策略建议输出

```markdown
## 📊 策略建议

**策略名称**：{strategy_name}
**核心思路**：{strategy_summary}

### 配置概要
- 投资标的：{target_assets}
- 配置比例：{allocation_summary}
- 投资周期：{investment_horizon}
- 再平衡频率：{rebalance_frequency}

### 预期表现
- 预期年化收益：{expected_return}
- 预期最大回撤：{max_drawdown}
- 风险等级：{risk_level}

---
⚠️ 风险评估
- 风险等级：{risk_level}
- 风险类型：{risk_types}
- 理由：{rationale}
- 建议行动：{recommended_action}
---
```

> **ChatAction 按钮**：策略建议通常附带 `strategy_generate`（确认生成）或 `strategy_revise`（调整建议）action。

### 2.2 交易提议输出

```markdown
## 💹 交易建议

**操作**：{side} {symbol} × {quantity}
**理由**：{reason}
**当前价格**：{current_price}（如可获取）

---
⚠️ 风险评估
- 风险等级：{risk_level}
- 风险类型：{risk_types}
- 理由：{rationale}
- 建议行动：{recommended_action}
---
```

> **ChatAction 按钮**：`trade_propose` action，`requires_confirmation: true`，`severity` 根据 risk_level 映射（low→info, medium→warning, high→critical）。

### 2.3 任务调整输出

```markdown
## ✅ 任务调整建议

**目标任务**：{task_name}
**调整内容**：{change_description}
**原因**：{reason}
```

> **ChatAction 按钮**：`task_modify` action。

---

## 3. D2 — 报告域输出格式

```markdown
## 📈 报告摘要

**报告类型**：{report_type}（周报/月报）
**报告期间**：{period}

### 关键指标
- 总收益率：{total_return}
- 任务完成率：{task_completion_rate}
- 综合评分：{overall_score}

### AI 分析
{analysis_text}
```

> **ChatAction 按钮**：`navigate` → `/reports/latest`（查看完整报告）。
>
> **数据来源**：AI 根据 `ChatContext.latest_report_summary` 组织内容。若 `latest_report_summary` 缺失，回复提示前往报告页面（对齐 CC-05 §8 条件指令 #2）。

---

## 4. D3 — 社区域输出格式

```markdown
## 🏘️ 社区概况

**已发布策略**：{published_count} 个
**总被克隆次数**：{total_clone_count}
**平均评分**：{avg_rating}

### 策略表现
{per_strategy_summary}
```

> **ChatAction 按钮**：`navigate` → `/community`（查看策略工坊）或 `/community/:id`（查看特定策略）。
>
> **数据来源**：AI 根据 `ChatContext.community_summary` 组织内容。
>
> **全局数据边界**（对齐 CC-05 §8 条件指令 #3 / QS-F4F3-03）：`community_summary` 仅含用户个人数据。用户问"热门策略"/"排行榜"时，回复引导前往社区页面。

---

## 5. D4 — 行情/新闻/数据域输出格式

```markdown
## 📰 市场概况

**日期**：{current_date}
{market_stale 时附加：⚠️ 市场数据更新于约 {market_data_age_minutes} 分钟前}

### 指数表现
{index_summary}

### 市场情绪
{sentiment_summary}

### 要点
{key_points}
```

> **ChatAction 按钮**：通常无 action。当 AI 检测到用户可能有 D1 操作意图时，附带 `strategy_revise` 或 `trade_propose` action（跨域路由，见 CC-11 §6.1）。
>
> **数据来源**：AI 根据 `ChatContext.market_summary`、`market_stale`、`market_data_age_minutes` 组织内容。

---

## 6. D5 — 应用帮助域输出格式

```markdown
## 💡 {topic}

{help_content}

### 相关功能
- {feature_1}：{description_1}
- {feature_2}：{description_2}
```

> **ChatAction 按钮**：`navigate` → 对应功能页面（如 `/strategies`、`/portfolio`）。

---

## 6.1 卡片类型注册表 (2026-03-23)

### Goal 卡片类型

| card_type | 说明 | 触发意图 |
|-----------|------|---------|
| `goal_setup_form` | 目标设定表单（NL→Goal 参数提取） | goal_create |
| `goal_created` | 目标创建成功确认 | goal_create (完成后) |
| `goal_list` | 目标列表展示 | goal_list |
| `goal_progress` | 目标进度可视化 | goal_progress |
| `goal_updated` | 目标更新确认 | goal_update |
| `goal_advice` | 目标建议/评估 | goal_advise |
| `goal_refine_preview` | 目标优化预览 | goal_refine |

### Strategy 卡片类型

| card_type | 说明 | 触发意图 |
|-----------|------|---------|
| `strategy_fitness` | 策略适配度评估（5 加权维度） | strategy_evaluate |
| `strategy_refine` | 策略优化建议 | strategy_revise |

### 卡片渲染架构

卡片渲染采用双路径: React CARD_MAP (20+ 交互型) + HTML renderCardData() (42+ 静态型)。由 CardRenderer.tsx 自动路由。

- **React CARD_MAP**: 需要用户交互的卡片（表单、按钮、滑块等），通过 React island 渲染
- **HTML renderCardData()**: 纯展示型卡片（列表、进度条、确认信息等），通过服务端 HTML 渲染
- **路由逻辑**: CardRenderer.tsx 根据 card_type 查找 CARD_MAP，命中则渲染 React 组件，否则 fallback 到 renderCardData()

---

## 7. 再生成机制

用户可通过自然语言请求 AI 更换建议方案：

### 7.1 触发方式

| 用户表达 | 行为 |
|---------|------|
| "换一个方案"、"再想一个" | AI 基于 conversation_history 中的上一个 D1 建议，生成不同方案 |
| "保守一点"、"激进一点" | AI 在上一个方案基础上调整风险参数 |
| "换个标的"、"不要 XX" | AI 排除指定标的后重新生成 |

### 7.2 实现方式

```
用户消息："换一个方案"
    │
    ▼
Chat BFF 正常流程
    │  组装 ChatContext（含 conversation_history）
    │
    ▼
LLM 推理
    │  从 conversation_history 识别上一个策略建议
    │  意图分类：D1.strategy_revise
    │  生成新方案（避开上一方案的配置）
    │
    ▼
ChatResponse
    ├─ message: 新策略建议（§2.1 格式）
    ├─ actions: [strategy_generate]（确认采用新方案）
    └─ suggested_prompts: ["再换一个", "比较两个方案"]
```

> **设计决策**：再生成通过会话轮次实现，不引入批量生成+选择机制。原因：
> 1. 批量生成消耗 N 倍 token（1,300 × N），不符合 v3 token budget 约束
> 2. 会话轮次天然支持渐进式调整（"保守一点" → "再保守一点"），比一次性批量更灵活
> 3. conversation_history 提供足够上下文让 AI 生成差异化方案

---

## 8. ChatAction 类型总表

汇总 CC-05 §8.2 定义的 ChatAction 类型及其在各域中的使用情况：

| action_type | D1 | D2 | D3 | D4 | D5 | 说明 |
|------------|----|----|----|----|-----|------|
| `strategy_generate` | ✅ | ⚠️ | ⚠️ | — | — | D2/D3 跨域路由到 D1 时使用 |
| `strategy_revise` | ✅ | ⚠️ | — | ⚠️ | — | D2/D4 跨域路由到 D1 时使用 |
| `goal_create` | ✅ | — | — | — | — | 仅 D1 |
| `trade_propose` | ✅ | — | — | ⚠️ | — | D4 跨域路由到 D1 时使用 |
| `task_modify` | ✅ | — | — | — | — | 仅 D1 |
| `navigate` | ✅ | ✅ | ✅ | — | ✅ | 各域通用导航 |
| `goal_update` | ✅ | — | — | — | — | Goal 修改 (2026-03-23) |
| `goal_refine` | ✅ | — | — | — | — | Goal 优化 (2026-03-23) |

> ✅ = 主要使用域，⚠️ = 跨域路由时使用，— = 不使用

---

## 9. 按钮协议

### 9.1 按钮显示规则

| 规则 | 说明 |
|------|------|
| 每次回复最多 3 个 ChatAction | CC-05 §8.2 已有约束 |
| `requires_confirmation: true` 的 action 显示为双步按钮 | 第一次点击展开确认对话框，第二次点击执行 |
| `severity: critical` 的 action 使用红色按钮 | 强调高风险操作 |
| `navigate` action 显示为链接样式按钮 | 区别于操作类按钮 |

### 9.2 域特定按钮优先级

当 AI 输出超过 3 个 action 时，BFF 按以下优先级截断：

1. `trade_propose`（最高优先级 — 涉及资金操作）
2. `strategy_revise` / `strategy_generate` / `goal_create`
3. `task_modify`
4. `navigate`（最低优先级 — 用户可手动导航）

---

## 10. 投资组合意图分类法

D1 域中涉及投资组合操作的子意图需精细分类，以生成正确的 ChatAction payload：

| 意图 | ChatAction | payload 关键字段 | 说明 |
|------|-----------|-----------------|------|
| 买入特定标的 | `trade_propose` | `side: 'buy', symbol, quantity` | 需用户确认 |
| 卖出特定标的 | `trade_propose` | `side: 'sell', symbol, quantity` | 需用户确认 |
| 调仓（买入+卖出组合） | 多个 `trade_propose` | 每个操作一个 action | 最多 3 个 action 限制下可能需要分轮操作 |
| 查看持仓 | `navigate` | `path: '/portfolio'` | 纯导航 |
| 审批待执行交易 | `navigate` | `path: '/portfolio/smartdock'` | 导航到 SmartDock 审批列表 |

---

## 11. 格式降级策略

| 条件 | 行为 |
|------|------|
| LLM 未严格遵循域结构化格式 | 前端正常渲染 Markdown，丢失的结构化样式降级为普通文本 |
| LLM 未附带 RiskEvaluation（D1 域） | 前端正常显示，不强制补充风险评估 |
| ChatAction schema 校验失败 | 丢弃该 action，保留 message 文本（对齐 CC-05 §8.4 Layer 1） |

> **设计决策**：结构化输出是 best-effort 增强，不是硬约束。LLM 可能在复杂场景下偏离预定格式，前端必须能 graceful degradation 到纯 Markdown 渲染。

---

## 12. ChatAction 安全验证

### 12.1 LLM 生成 Action 白名单校验

LLM 生成的 `ChatAction` payload **必须**经过服务端白名单校验后才能执行，防止 prompt injection 导致 LLM 生成恶意操作。

**白名单规则**：

| 校验维度 | 规则 | 拒绝行为 |
|----------|------|---------|
| action_type | 必须在注册表内（§8 ChatAction 类型总表） | 丢弃该 action，记录 AuditEvent |
| payload 字段 | 必须匹配 action_type 对应的 JSON Schema | 丢弃该 action |
| navigate.path | 必须匹配 `/` 开头的内部路径白名单（不允许外部 URL） | 丢弃该 action |
| trade_propose.symbol | 必须为有效 ticker（正则 `^[A-Z]{1,5}$`） | 丢弃该 action |
| trade_propose.quantity | 必须为正整数，且 ≤ 10,000（单笔上限） | 丢弃该 action |
| trade_propose.side | 必须为 `'buy'` 或 `'sell'` | 丢弃该 action |

**实现位置**：Chat BFF 层，在 LLM 返回 ChatResponse 后、发送给前端前。

```typescript
// apps/api/modules/chat/validate-actions.ts
function validateChatActions(actions: ChatAction[]): ChatAction[] {
  const ALLOWED_TYPES = new Set([
    'strategy_generate', 'strategy_revise', 'goal_create',
    'trade_propose', 'task_modify', 'navigate',
  ]);

  const INTERNAL_PATH_PATTERN = /^\/[a-z0-9\-\/:.]+$/;

  return actions.filter(action => {
    if (!ALLOWED_TYPES.has(action.type)) {
      auditLog('chat.action.rejected', { reason: 'unknown_type', type: action.type });
      return false;
    }

    if (action.type === 'navigate' && !INTERNAL_PATH_PATTERN.test(action.payload?.path)) {
      auditLog('chat.action.rejected', { reason: 'invalid_path', path: action.payload?.path });
      return false;
    }

    // 对每个 action_type 运行对应的 Ajv schema 校验
    if (!validateActionPayload(action.type, action.payload)) {
      auditLog('chat.action.rejected', { reason: 'schema_mismatch', type: action.type });
      return false;
    }

    return true;
  });
}
```

### 12.2 D5 Fallback 安全约束

当意图路由到 D5（应用帮助）时，AI 回复**不得**包含任何操作类 ChatAction（`trade_propose`、`strategy_generate` 等），仅允许 `navigate` action。

| 规则 | 说明 |
|------|------|
| D5 允许的 action_type | 仅 `navigate` |
| D5 禁止的 action_type | `trade_propose`, `strategy_generate`, `strategy_revise`, `goal_create`, `task_modify` |
| 校验位置 | 与 §12.1 相同（Chat BFF 层） |
| 违反处理 | 丢弃非 `navigate` action，保留 message 文本 |

---

## 13. Open Questions

| # | 问题 | 提议 | 状态 |
|---|------|------|------|
| OQ-13-01 | 是否需要域级别的 Markdown 模板校验 | v3 不校验 Markdown 格式（只校验 ChatResponse schema）；M2+ 可考虑 Markdown linter | Open |
| OQ-13-04 | ChatAction 白名单是否需要按用户权限动态过滤 | v3 使用静态白名单；M2+ 可考虑按用户 plan 限制可用 action（如 free tier 不允许 trade_propose） | Open |
| OQ-13-02 | 再生成方案的差异化是否需要显式约束 | v3 依赖 PromptSpec 指令（"生成与上一方案不同的配置"）；不做程序化去重 | Resolved |
| OQ-13-03 | 调仓涉及 >3 个操作时的交互方案 | v3 AI 在 message 中列出全部操作，附带前 3 个 trade_propose action + "更多操作请在投资组合页面执行" 提示 | Resolved |

---

## 14. 情绪过滤（与 CC-15 联动）

当 CC-15 EmotionSignal 的 `intensity = strong` 时，ChatAction 可见性受情绪过滤规则影响：

| primary_emotion | ChatAction 过滤 |
|-----------------|-----------------|
| impulsive | 隐藏 `trade_propose`；`strategy_revise` 替换为 `navigate(/strategies)` |
| anxious | `trade_propose` 降级为"查看持仓详情"（`navigate`）；不主动推荐卖出 |
| euphoric | `trade_propose` 保留但附加二次确认提示文案 |
| confused | 减少按钮数量至最多 2 个；优先 `navigate` 类教育链接 |
| frustrated | 不过滤；优先展示积极类 action（查看收益、生成报告） |

> `intensity = moderate` 时不过滤 ChatAction，仅在按钮旁附加情绪相关提示文字。完整规则定义见 [CC-15 §4.3](cc-chat-emotion-adaptive.md)。
