# CC-15: Chat 用户情绪识别与自适应响应

> 定义 Chat 场景下的用户情绪识别机制、自适应响应规则，以及与风险评估（CC-12）和结构化输出（CC-13）的联动协议。

### 关联文档

| 文档 | 路径 |
|------|------|
| CC Spec Index | [CC_SPEC_INDEX.md](CC_SPEC_INDEX.md) |
| CC-05 AI Orchestration Flow | [cc-ai-orchestration-flow.md](cc-ai-orchestration-flow.md) |
| CC-11 Chat Intent Routing | [cc-chat-intent-routing.md](cc-chat-intent-routing.md) |
| CC-12 Chat Risk Evaluation | [cc-chat-risk-evaluation.md](cc-chat-risk-evaluation.md) |
| CC-13 Chat Structured Output | [cc-chat-structured-output.md](cc-chat-structured-output.md) |
| M-08 AI Orchestration | [../modules/module-ai-orchestration.md](../modules/module-ai-orchestration.md) |
| M-01 Web Experience | [../modules/module-web-experience.md](../modules/module-web-experience.md) |
| CC-17 User Memory RAG | [cc-user-memory-rag.md](cc-user-memory-rag.md) |
| GLOSSARY | [../GLOSSARY.md](../GLOSSARY.md) |

---

## 1. 上下文与动机

投资决策高度情绪化。恐慌抛售、FOMO 追涨、焦虑频繁调仓是散户亏损的主要行为模式。

现有架构中：
- CC-11 完成**意图分类**（用户想做什么）
- CC-12 完成**风险评估**（这个操作的客观风险）
- CC-13 定义**结构化输出**（怎么呈现结果）

**缺失维度**：用户决策时的主观情绪状态。一个操作可能客观风险低（CC-12: low），但用户处于冲动状态时仍不适合立即执行。

CC-15 补充这个维度：情绪识别不替代风险评估，而是在其之上叠加行为保护层。

---

## 2. EmotionSignal Schema

```typescript
interface EmotionSignal {
  primary_emotion: EmotionType;
  intensity: 'mild' | 'moderate' | 'strong';
  confidence: 'low' | 'medium' | 'high';
  triggers: string[];         // 识别依据
  recommended_tone: ToneType;
}

type EmotionType =
  | 'neutral'      // 平静/理性
  | 'anxious'      // 焦虑/担忧（常见于市场下跌期）
  | 'euphoric'     // 狂热/过度乐观（常见于市场暴涨期）
  | 'frustrated'   // 挫败/沮丧（常见于持续亏损后）
  | 'impulsive'    // 冲动/急切（常见于 FOMO 或恐慌）
  | 'confused'     // 困惑/迷茫（常见于新手或信息过载）

type ToneType =
  | 'standard'     // 标准专业语气
  | 'calming'      // 安抚镇定（for anxious / impulsive）
  | 'grounding'    // 务实理性（for euphoric）
  | 'encouraging'  // 鼓励支持（for frustrated）
  | 'pedagogical'  // 教学引导（for confused）
```

**设计原则**：
- 6 种情绪覆盖投资场景主要行为风险；不追求心理学完备性
- `confidence` 字段用于退化：`low` 时视为 `neutral`，不触发自适应
- `triggers` 为可审计的识别依据，记录在 AIRun 元数据中

---

## 3. 情绪识别信号源

PromptSpec 指令要求 LLM 从 ChatContext 中综合以下信号判断情绪：

| 信号源 | 权重 | 示例 |
|--------|------|------|
| **当前消息语义** | 高 | "完了，要不要全部卖掉" → anxious + impulsive |
| **conversation_history 模式** | 高 | 连续 3 轮问同一资产 → anxious；频繁切换策略 → confused |
| **标点 / 语气词** | 中 | "！！！"、"怎么办"、"赶紧" → impulsive |
| **操作频率推断** | 中 | 短时间内多次修改策略 → impulsive |
| **市场 + 持仓上下文** | 低 | 持仓大跌 + 用户问"怎么办" → anxious（而非 confused） |

**关键约束**：
- LLM 综合判断，非简单关键词匹配
- 当多种情绪信号冲突时，取 intensity 最高的作为 primary_emotion
- 纯事实性问题（"今天沪深 300 多少"）→ neutral，不触发自适应

---

## 4. 全链路自适应规则

### 4.1 响应语气适配

| primary_emotion | recommended_tone | 语气特征 |
|-----------------|-----------------|----------|
| neutral | standard | 专业、简洁、数据驱动 |
| anxious | calming | 先确认感受，再提供数据，节奏放慢，避免催促性用语 |
| euphoric | grounding | 肯定收益但提醒风险，引入历史回撤数据，避免泼冷水但不助长狂热 |
| frustrated | encouraging | 承认困难，聚焦可控因素，提供小步改进方案 |
| impulsive | calming | 建议暂停决策，提供冷静期提示，不直接执行高风险操作 |
| confused | pedagogical | 分步解释，使用类比，减少术语，提供学习路径 |

**触发条件**：所有 intensity 均触发语气适配（包括 mild）。

### 4.2 风险评估权重调整（与 CC-12 联动）

仅在 `intensity ≥ moderate` 时触发：

| primary_emotion | risk_level 调整规则 |
|-----------------|-------------------|
| euphoric | CC-12 risk_level 至少提升一级（low→medium, medium→high） |
| impulsive | CC-12 risk_level 至少提升一级；附加冷静期建议 |
| anxious | 不调整 risk_level，但附加"建议冷静后再决策"提示 |
| frustrated | 不调整（避免雪上加霜），仅调整语气 |
| confused | 不调整，但简化 risk 说明用词 |

**原理**：euphoric 和 impulsive 是最可能导致不理性操作的情绪，需要主动提升风险信号；anxious 和 frustrated 用户已经在承受压力，提升 risk_level 会加剧负面体验。

### 4.3 ChatAction 可见性过滤（与 CC-13 联动）

仅在 `intensity = strong` 时触发（moderate 不过滤，仅附加提示）：

| primary_emotion | ChatAction 过滤规则 |
|-----------------|-------------------|
| impulsive | 隐藏 `trade_propose`；`strategy_revise` 替换为 `navigate(/strategies)` |
| anxious | `trade_propose` 降级为"查看持仓详情" (`navigate`)；不主动推荐卖出 |
| euphoric | `trade_propose` 保留但附加二次确认提示文案 |
| confused | 减少按钮数量至最多 2 个；优先 `navigate` 类教育链接 |
| frustrated | 不过滤；优先展示积极类 action（查看收益、生成报告） |

**moderate 时的处理**：不过滤 ChatAction，但在 action 按钮旁附加情绪相关提示文字。

### 4.4 推荐行为建议

当 `intensity ≥ moderate` 且 `emotion ≠ neutral` 时，在响应末尾附加温馨提示块：

```markdown
---
💡 温馨提示
{adaptive_suggestion}
---
```

各情绪对应建议：

| primary_emotion | adaptive_suggestion |
|-----------------|-------------------|
| anxious | 建议您先查看整体资产配置，而非关注单一标的的短期波动。 |
| euphoric | 市场表现良好时也是审视风险敞口的好时机。 |
| frustrated | 投资是长期过程，短期波动不代表策略失败。建议查看月度报告了解整体趋势。 |
| impulsive | 投资决策建议在冷静状态下做出。您可以先收藏当前方案，稍后再确认。 |
| confused | 如果感到信息过多，可以从"今日任务"开始，一步一步来。 |

**隐性传达原则**：不直接告诉用户"我检测到你很焦虑"（侵入感强），通过语气和建议间接引导。

---

## 5. PromptSpec 注入方式

### 5.1 注入位置

在 `chat.respond` PromptSpec 系统提示词中，位于：
- **CC-11 意图分类指令之后**（先知道用户要什么）
- **CC-12 风险评估指令之前**（情绪判断影响风险评估权重）

### 5.2 指令模板

```
## 情绪识别（Emotion Recognition）

在理解用户意图的同时，评估用户当前情绪状态。

输出 EmotionSignal（放入 response.metadata.emotion_signal）：
- primary_emotion: neutral | anxious | euphoric | frustrated | impulsive | confused
- intensity: mild | moderate | strong
- confidence: low | medium | high
- triggers: 识别依据列表（如 ["连续追问亏损原因", "多次要求加仓"]）
- recommended_tone: standard | calming | grounding | encouraging | pedagogical

识别规则：
1. 综合当前消息语义、对话历史模式、标点语气词、市场+持仓上下文判断
2. confidence=low 时设为 neutral，不做自适应
3. intensity=mild 时仅调整语气，不调整风险评估和按钮
4. 不要在回复中直接告诉用户你检测到了什么情绪
5. 当 intensity≥moderate 时，在回复末尾添加"💡 温馨提示"块间接引导
6. 当 intensity=strong 且 emotion=impulsive 时，不要输出 trade_propose 类 action
```

### 5.3 Token 开销估算

情绪识别指令增加系统提示词约 **200 tokens**。
EmotionSignal 输出增加约 **50 tokens**。
温馨提示块增加约 **30 tokens**。

对 `chat.respond` 的 1,300 token 基线影响：+280 tokens（~21%），在 ADR-008 Per-User 预算内可接受。

---

## 6. ChatResponse 扩展

在 `ChatResponse.metadata` 中新增可选字段：

```typescript
interface ChatResponseMetadata {
  // 现有字段（domain, sub_intent, trace_id 等）
  emotion_signal?: EmotionSignal;  // 新增
}
```

**前端处理**（M-01 Web Experience）：
- `emotion_signal` 存在且 `intensity ≥ moderate` 时，消息气泡可显示情绪模式指示（如细微的色调变化或小图标）
- 用户可在 Settings 中关闭情绪感知提示（通过 NotificationPreference 扩展 `emotion_hints_enabled: boolean`）
- `emotion_signal` 不存在或 `confidence = low` 时，无任何 UI 差异

---

## 7. 适用场景边界

| use_case | 是否启用 | 理由 |
|----------|---------|------|
| `chat.respond`（D1-D5 全域） | ✅ | Chat 是用户情绪表达的主要入口 |
| `strategy.generate` | ❌ | 非对话场景，无实时情绪信号 |
| `strategy.revise` | ❌ | 同上 |
| `tactic.generate` | ❌ | 系统编排调用 |
| `task.generate` | ❌ | 系统编排调用 |
| `report.generate` | ❌ | 定时/手动触发，无用户交互上下文 |
| `market.interpret` | ❌ | 数据解读，无用户情绪上下文 |
| `community.review_content` | ❌ | 内容审核，非用户交互 |

---

## 8. 与现有协议的边界

| 关注点 | CC-15 职责 | 其他文档职责 |
|--------|-----------|-------------|
| 情绪识别 | 定义 EmotionSignal schema + 识别规则 | PromptSpec 系统提示词执行识别（CC-05 §8） |
| 语气适配 | 定义 emotion→tone 映射表 | PromptSpec 执行语气调整 |
| 风险权重调整 | 定义调整规则（§4.2） | CC-12 输出基础 risk_level |
| Action 过滤 | 定义过滤规则（§4.3） | CC-13 定义 ChatAction 类型与优先级 |
| 意图分类 | 不参与（情绪 ≠ 意图） | CC-11 独立完成 |
| 执行拦截 | 不参与（情绪提示 ≠ 强制拦截） | CC-08 独立完成 |
| 情绪 UI 呈现 | 定义 metadata 字段与触发规则 | M-01 实现前端渲染 |
| 审计记录 | 定义 AIRun 中 emotion_signal 存储 | M-08 / M-11 执行记录 |

---

## 9. 后果

**正面**：
- 防止用户在极端情绪下做出不理性投资决策（核心价值）
- 提升用户体验——AI 像"懂你"的投资顾问，非冷冰冰的工具
- 情绪数据为后续用户行为分析和产品迭代提供基础
- 与现有 PromptSpec 驱动模式一致，零额外延迟、零额外 API 调用

**负面**：
- 增加 `chat.respond` PromptSpec 复杂度（系统提示词 +200 tokens）
- 情绪误判可能导致不当语气（如用户开玩笑被误判为 anxious）
- `confidence=low` 退化逻辑需覆盖足够边界场景
- ChatAction 过滤在 `intensity=strong` 时可能阻碍用户正常操作

---

## 10. Open Questions

| OQ-ID | 问题 | 当前立场 | 预计评估时间 |
|-------|------|----------|-------------|
| OQ-15-01 | 是否需要持久化 EmotionSignal 用于用户情绪趋势分析 | **已由 CC-17 解决**：MemoryService.record() 持久化 `emotion_detected` 事件（intensity ≥ moderate），90 天 TTL，MemoryProfileWorker 每日聚合为 UserMemoryProfile.emotion_profile | ✅ CC-17 |
| OQ-15-02 | 是否需要用户可配置情绪敏感度（如关闭冷静期提示） | v3 提供简单开关（Settings → 情绪感知提示 on/off）；不提供粒度控制 | M2+ |
| OQ-15-03 | euphoric 状态下隐藏 trade_propose 是否过于保守 | v3 仅在 intensity=strong 时隐藏；moderate 时保留但附加提示 | M2+ |
