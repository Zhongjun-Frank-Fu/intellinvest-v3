# ADR-006: Prompt 评估与质量保障机制

**状态**: Accepted
**日期**: 2026-03-13
**关联**: [ADR-002](ADR-002-ai-platform-boundary.md) §10, [M-08](../modules/module-ai-orchestration.md) §13, [TESTING_STRATEGY](../quality/TESTING_STRATEGY.md)

---

## 1. 上下文

M-08 AI Orchestration 通过 PromptSpec 管理所有 AI 提示词（7 个 use case），并通过 Ajv 校验 AI 输出的 JSON schema 合规性。但 schema 校验仅确保**格式正确**，不保证**内容质量**——例如，一个保守型投资者的策略生成可能返回高风险配置，schema 通过但业务逻辑错误。

当前缺失：
- 无评估数据集（Evaluation Dataset）
- 无内容质量评分机制
- 无 Prompt 版本推送流程（dev → staging → prod）
- 无 CI 集成（Prompt 变更不触发质量回归）

QAR Gap G-06-02 识别此为 🟡 中等风险。

---

## 2. 决策

采用 **Evaluation Dataset + Rubric-based Scoring** 方案。

每个 PromptSpec 配套一组评估用例（eval cases），每个用例包含输入、期望行为的 rubric 规则和最低分。Prompt 版本变更时自动执行评估，分数低于阈值则阻断推送。

**否决的替代方案**：
- **LLM-as-Judge**：用另一个 LLM 评估输出质量。否决原因：增加成本（每次评估消耗额外 tokens）、评判标准不可控、评分不可复现
- **人工评估**：人工审查每次 Prompt 变更的输出。否决原因：不可扩展，阻断开发节奏
- **自动化指标（BLEU/ROUGE）**：文本相似度指标。否决原因：投资领域输出是结构化 JSON 而非自然语言，文本指标不适用

---

## 3. 评估维度

| 维度 | 检查方式 | 自动化程度 | 阻断级别 |
|------|---------|-----------|---------|
| **Schema Compliance** | Ajv 校验输出 JSON | 完全自动 | 必须 100% 通过 |
| **Structural Completeness** | 规则检查（必填字段非空、数组长度 ≥ N） | 完全自动 | 必须 100% 通过 |
| **Domain Accuracy** | Rubric 规则（如 conservative 策略 bond ≥ 40%） | 半自动 | ≥ 80% pass rate |
| **Actionability** | Rubric 规则（如操作步骤 ≥ 3、含时间节点） | 半自动 | ≥ 75% pass rate |

---

## 4. Evaluation Dataset 结构

### 4.1 文件位置与格式

```
packages/ai/prompts/{use_case}/
  ├── meta.json
  ├── system.md
  ├── user.md
  ├── examples/
  └── eval/
      ├── dataset.eval.yaml
      └── rubric.eval.yaml
```

### 4.2 Dataset 格式

```yaml
metadata:
  use_case: strategy.generate
  min_cases: 10
  created_at: "2026-03-13"

cases:
  - id: sg-001
    description: "保守型投资者，年龄 60+，低风险偏好"
    input:
      risk_profile: conservative
      investment_horizon: "3y"
      initial_capital: 500000
      user_age: 65
    rubric:
      - rule: bond_allocation_gte
        field: asset_allocation.bonds
        value: 0.4
        weight: 2
      - rule: equity_allocation_lte
        field: asset_allocation.equities
        value: 0.3
        weight: 2
      - rule: field_not_empty
        field: rationale
        weight: 1
    min_score: 4  # out of 5 total weight
```

### 4.3 Rubric 规则类型

| 规则 | 语义 | 示例 |
|------|------|------|
| `field_not_empty` | 字段非空/非 null | `rationale` 必须有内容 |
| `field_gte` / `field_lte` | 数值上下界 | `bonds >= 0.4` |
| `array_length_gte` | 数组最小长度 | `action_items.length >= 3` |
| `contains_keyword` | 包含关键词 | `risk_assessment` 包含 "conservative" |
| `enum_value` | 值在枚举内 | `risk_level ∈ ['low', 'medium']` |

---

## 5. 执行策略

### 5.1 CI 触发

| 触发条件 | 执行范围 | 阻断 |
|---------|---------|------|
| PromptSpec 文件变更（PR） | 仅变更的 use case | 是（fail PR check） |
| 每周定时（周一 02:00 UTC） | 全部 use case | 否（报告至 Dashboard） |
| 手动触发 | 指定 use case | 否 |

### 5.2 通过标准

```
Schema Compliance:        100%  (hard fail)
Structural Completeness:  100%  (hard fail)
Domain Accuracy:          ≥ 80% (soft fail: warning if 70-80%, block if < 70%)
Actionability:            ≥ 75% (soft fail: warning if 60-75%, block if < 60%)
```

### 5.3 成本控制

每次 eval run 会调用真实 LLM（确保评估真实性），预估成本：

| Use Case | Cases | Tokens/Case | Total/Run |
|----------|-------|-------------|-----------|
| strategy.generate | 20 | 5,000 | 100,000 |
| chat.respond | 15 | 1,300 | 19,500 |
| report.generate | 10 | 9,000 | 90,000 |
| **全量** | ~80 | — | ~350,000 |

全量 eval run 约 $1.5（按 Claude Sonnet 定价），可接受。

---

## 6. Prompt 版本化与推送流程

### 6.1 版本号规范

遵循 Semantic Versioning：`{major}.{minor}.{patch}`

| 变更类型 | 版本升级 | 示例 |
|----------|---------|------|
| 输出 schema 变更 | Major | system prompt 调整导致字段增减 |
| 内容质量优化 | Minor | 改进 few-shot examples、调整温度 |
| 拼写修正 / 格式微调 | Patch | 修复 typo |

### 6.2 推送路径

```
开发分支 (dev)
  │ PR + eval run → pass
  ▼
Staging（preview 环境）
  │ 72h 观察期（监控 AIRun 成功率）
  ▼
Production（主环境）
  │ 灰度发布（10% → 50% → 100%）
```

### 6.3 回滚

- Production 发布后 7 天内可一键回滚到上一版本
- 回滚触发条件：AIRun 成功率 < 90% 或用户投诉激增
- 回滚操作：修改 PromptRegistry 的 active_version 指针，不删除版本文件

---

## 7. 后果

**正面**：
- Prompt 质量有量化基准，版本迭代有据可依
- CI 集成防止低质量 Prompt 进入生产环境
- Rubric 规则可随业务需求扩展

**负面**：
- 评估数据集需要人工维护（初始 ~80 cases）
- 每次 eval run 消耗真实 LLM tokens（约 350K/次）
- Rubric 无法覆盖所有质量维度（如"语气是否友好"难以规则化）

---

## 8. Open Questions

| OQ-ID | 问题 | 当前立场 | 预计评估时间 |
|---|------|------|------|
| OQ-06-01 | 是否需要 A/B 测试框架（同时运行两个 Prompt 版本并比较） | v3 不支持 A/B；灰度发布替代 | M3+ |
| OQ-06-02 | 评估数据集是否开源或与社区共享 | v3 私有；后续评估 | M3+ |
