# CC-12: Chat Risk Evaluation

> **关联文档**: [CC-05 AI Orchestration Flow](cc-ai-orchestration-flow.md) · [CC-08 Execution Approval Flow](cc-execution-approval-flow.md) · [CC-11 Chat Intent Routing](cc-chat-intent-routing.md) · [CC-13 Chat Structured Output](cc-chat-structured-output.md) · [CC-15 Chat Emotion Adaptive](cc-chat-emotion-adaptive.md) · [M-08 AI Orchestration](../modules/module-ai-orchestration.md) · [GLOSSARY](../GLOSSARY.md)

> 本文档定义 Chat 中 D1（策略/战术/任务）域 AI 输出的跨切面风险评估标注机制。RiskEvaluation 是 **advisory 建议性标注**，区别于 CC-08 的强制合规策审。

---

## 1. 设计原则

1. **Advisory not Enforcement**：RiskEvaluation 仅为用户提供风险信息参考，不阻止用户操作
2. **与 CC-08 互补**：CC-08 负责交易执行前的强制 policy check（如持仓比例限制、黑名单标的检查）；CC-12 负责 AI 建议阶段的风险提示
3. **PromptSpec 注入**：通过 `chat.respond` 系统提示词要求 LLM 在 D1 输出中包含 RiskEvaluation，不引入独立的风险评估 API
4. **结构化输出**：RiskEvaluation 嵌入 ChatResponse.message 的 Markdown 结构中（见 CC-13 §2），不改变 CC-05 §8.2 ChatResponse schema

---

## 2. RiskEvaluation Schema

```typescript
interface RiskEvaluation {
  risk_level: 'low' | 'medium' | 'high';
  risk_types: RiskType[];
  rationale: string;           // 风险判断理由（1-2 句话）
  recommended_action: string;  // 建议用户采取的行动
}

type RiskType =
  | 'concentration'      // 集中度风险：单标的/行业占比过高
  | 'volatility'         // 波动性风险：标的或策略波动率高
  | 'liquidity'          // 流动性风险：标的流动性不足
  | 'timing'             // 时机风险：市场时机不利
  | 'overexposure'       // 过度暴露：整体仓位过重
  | 'deviation'          // 偏离风险：操作偏离既定策略
  | 'experience_mismatch'; // 经验不匹配：操作复杂度超出用户经验水平
```

---

## 3. 适用场景

RiskEvaluation **仅**附加到 D1 域的以下子意图输出中：

| 子意图 | 是否附带 RiskEvaluation | 说明 |
|--------|------------------------|------|
| strategy_create | ✅ | 新策略可能不适合用户风险偏好 |
| strategy_revise | ✅ | 策略调整可能引入新风险 |
| trade_propose | ✅ | 交易建议必须附带风险提示 |
| backtest_request | ❌ | 回测是历史分析，无前瞻风险 |
| task_modify | ⚠️ 视情况 | 仅当任务修改涉及交易操作时附带 |
| task_query | ❌ | 纯查询，无操作风险 |
| goal_create | ❌ | 目标设定不涉及直接风险 |

---

## 4. PromptSpec 注入指令

以下指令须追加到 `chat.respond` PromptSpec system prompt 中（与 CC-11 §4 的意图分类指令配合）：

```
## 风险评估规则（仅限 D1 域）

当你的回复涉及投资策略建议、策略调整建议、或交易提议时，
必须在回复末尾附加风险评估区块，格式如下：

---
⚠️ 风险评估
- 风险等级：[低/中/高]
- 风险类型：[集中度风险 | 波动性风险 | 流动性风险 | 时机风险 | 过度暴露 | 偏离风险 | 经验不匹配]（可多选）
- 理由：[1-2 句话的风险判断依据]
- 建议行动：[建议用户采取的下一步]
---

风险判定依据：
1. 参考用户 user_profile 中的 risk_tolerance 和 experience_level
2. 参考 portfolio_summary 中的当前持仓情况
3. 参考 market_summary 中的市场状态（尤其是 Volatility Regime）
4. 当 market_stale = true 时，risk_level 应至少为 medium（数据时效性影响判断可靠性）

注意：风险评估是建议性质，不要使用"禁止"或"不允许"等强制性措辞。
使用"建议"、"考虑"、"注意"等 advisory 措辞。
```

---

## 5. 与 CC-08 的边界

```
用户请求投资建议
    │
    ▼
Chat AI 回复（D1 域）
    │
    ├─ 附带 RiskEvaluation ← CC-12（advisory，用户可忽略）
    │   "风险等级：高 — 集中度风险 — 建议分散投资"
    │
    └─ 用户确认 trade_propose action
         │
         ▼
    BFF 调用 M-05 proposeExecution
         │
         ▼
    M-05 执行 Policy Check ← CC-08（enforcement，违规则拦截）
         │
         ├─ Pass → 创建 ExecutionIntent → 用户审批
         └─ Fail → 返回 policy violation → 用户无法执行
```

| 维度 | CC-12 RiskEvaluation | CC-08 Policy Check |
|------|---------------------|--------------------|
| 阶段 | AI 建议阶段（Chat 回复中） | 交易执行阶段（proposeExecution 时） |
| 性质 | Advisory（建议性） | Enforcement（强制性） |
| 数据源 | LLM 基于 ChatContext 推断 | M-05 基于实际持仓 + 硬编码规则计算 |
| 用户可忽略 | ✅ | ❌ |
| 覆盖范围 | 所有 D1 建议（含策略、任务） | 仅交易执行（ExecutionIntent） |

---

## 6. UI 呈现

前端在解析 ChatResponse.message 中的风险评估区块时，应按以下规则呈现：

| risk_level | 颜色 | 图标 | 边框样式 |
|------------|-------|------|---------|
| low | 绿色 (green-500) | ✅ | 绿色左边框 |
| medium | 黄色 (amber-500) | ⚠️ | 黄色左边框 |
| high | 红色 (red-500) | 🔴 | 红色左边框 |

> **实现方式**：前端解析 Markdown 中的 `⚠️ 风险评估` 区块（由 `---` 分隔），提取风险等级后应用对应样式。此为 UI 层增强，不改变 ChatResponse schema。

---

## 7. Open Questions

| # | 问题 | 提议 | 状态 |
|---|------|------|------|
| OQ-12-01 | 是否需要持久化 RiskEvaluation 用于历史审计 | v3 不持久化（仅存在于 chat_messages 中的 AI 回复文本）；M2+ 评估是否提取为结构化字段 | Open |
| OQ-12-02 | market_stale 时是否应强制 risk_level=high | v3 采用 ≥medium 保底策略；避免过度保守导致用户体验下降 | Resolved |

---

## 8. 情绪联动（与 CC-15 联动）

当 CC-15 EmotionSignal 的 `intensity ≥ moderate` 时，情绪状态影响本文档输出的 risk_level：

| primary_emotion | risk_level 调整 |
|-----------------|----------------|
| euphoric | risk_level 至少提升一级（low→medium, medium→high） |
| impulsive | risk_level 至少提升一级；附加冷静期建议 |
| anxious | 不调整 risk_level，但附加"建议冷静后再决策"提示 |
| frustrated | 不调整（避免雪上加霜），仅调整语气 |
| confused | 不调整，但简化 risk 说明用词 |

> 完整规则定义见 [CC-15 §4.2](cc-chat-emotion-adaptive.md)。本文档仅提供入口引用，不重复定义。
