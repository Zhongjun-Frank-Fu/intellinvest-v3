---
name: check-impact
description: 输入要修改的文件和章节，自动输出需要连带更新的文件清单和影响等级
---

# Check Impact — 文档变更影响预检

快速分析一次文档修改的联动影响范围，输出分级影响清单。

## Integrated Tooling

- **Context7 MCP** (`@upstash/context7-mcp`) — Query semantic doc relationships and architecture pattern references to identify indirect impact chains beyond simple grep matching.
- **`code-documentation` skill** — Reference for doc format standards: heading hierarchy, cross-reference syntax (`§X.X`, `M-XX`, `CC-XX`), and table conventions.

## 参数

- `target`: 要修改的文件或文档 ID（如 `CC-05`、`M-08`、`docs/modules/module-ai-orchestration.md`）
- `section`: 要修改的章节（可选，如 `§8.1`、`§14.4`）
- `change_type`: 变更类型（可选，如 `新增 error code`、`修改 event`、`新增 metric`、`修改 schema`、`新增 command`）

## 文档 ID 映射

```
M-01=docs/modules/module-web-experience.md
M-02=docs/modules/module-identity-access.md
M-03=docs/modules/module-strategy.md
M-04=docs/modules/module-tactic-task.md
M-05=docs/modules/module-portfolio-execution.md
M-06=docs/modules/module-market-intelligence.md
M-07=docs/modules/module-reporting.md
M-08=docs/modules/module-ai-orchestration.md
M-09=docs/modules/module-connector-hub.md
M-10=docs/modules/module-community.md
M-11=docs/modules/module-audit-ops.md
CC-01=docs/cc/cc-system-context.md
CC-02=docs/cc/cc-command-taxonomy.md
CC-03=docs/cc/cc-event-taxonomy.md
CC-04=docs/cc/cc-sync-protocols.md
CC-05=docs/cc/cc-ai-orchestration-flow.md
CC-06=docs/cc/cc-strategy-task-flow.md
CC-07=docs/cc/cc-report-generation-flow.md
CC-08=docs/cc/cc-execution-approval-flow.md
CC-09=docs/cc/cc-community-publication-flow.md
CC-10=docs/cc/cc-error-retry-idempotency.md
QAR=docs/QUALITY_ATTRIBUTE_REQUIREMENTS.md
SSOT=docs/SSOT_MATRIX.md
GLOSSARY=docs/GLOSSARY.md
ALIGN=docs/MODULE_CC_ALIGNMENT_ANALYSIS.md
```

## 执行步骤

### 1. 解析目标文件

读取目标文件，提取：
- 所有出站引用 (outbound): `M-XX`、`CC-XX`、`§XX`、`QAR`、`SSOT`、`GLOSSARY`、`module-*.md`、`cc-*.md`
- 如果指定了 section，定位到具体章节内容

### 2. 扫描入站引用 (inbound)

对所有 25 个文档执行 grep 扫描：
```bash
# 扫描哪些文件引用了目标文档 ID
grep -rl "CC-05\|cc-ai-orchestration-flow" docs/modules/ docs/cc/ docs/*.md
```

过滤出引用了目标文件的所有文档列表。

### 3. 应用联动规则

#### 全局注册中心规则

| 变更类型 | 必须更新 |
|----------|---------|
| 新增/修改 Error Code (E-XXXX) | CC-10 (cc-error-retry-idempotency.md) |
| 新增/修改 Domain Event | CC-03 (cc-event-taxonomy.md) |
| 新增/修改 Command | CC-02 (cc-command-taxonomy.md) |
| 新增/修改 Metric/SLA | QAR (QUALITY_ATTRIBUTE_REQUIREMENTS.md) |
| 修改 Entity ownership | SSOT (SSOT_MATRIX.md) |
| 修改 Module Dependency | CC-01 (cc-system-context.md) |

#### Hub 联动链规则

| 修改文件 | 典型联动链 |
|----------|-----------|
| CC-05 | → M-08 → M-01 → QAR → ALIGN |
| CC-06 | → M-03 → M-04 → M-05 → ALIGN |
| CC-07 | → M-07 → M-01 → QAR → ALIGN |
| CC-08 | → M-05 → M-09 → ALIGN |
| CC-09 | → M-10 → M-03 → ALIGN |
| M-01 | → CC-05 (如涉及 Chat) → CC-07 (如涉及 Report) |
| M-08 | → CC-05 → M-01 → QAR |

#### 影响分级

```
🔴 MUST-UPDATE:
  - 引用了被修改的具体章节 (§X.X)
  - 全局注册中心 + 变更涉及注册项
  - SSOT consumer 关系
  - ALIGN (每轮修复必更新)

🟠 SHOULD-CHECK:
  - 引用了被修改文件 ID (M-XX/CC-XX) 但未引用具体章节
  - 同一数据流中共享 entity/command/event 的文件

🟡 MAY-REVIEW:
  - 间接引用（被修改文件的引用目标的引用目标）
  - 同一 bounded context 内的其他文件
```

### 4. 输出影响清单

```markdown
## /check-impact 结果

**目标**: [文档 ID] [§章节]
**变更类型**: [类型]

### 🔴 MUST-UPDATE
| 文件 | 原因 | 更新建议 |
|------|------|---------|

### 🟠 SHOULD-CHECK
| 文件 | 检查重点 |
|------|---------|

### 🟡 MAY-REVIEW
| 文件 | 关联原因 |
|------|---------|

**影响范围**: 🔴 X 个 / 🟠 X 个 / 🟡 X 个 = 共 X / 25 个文档
```

## 使用示例

```
/check-impact CC-05 §8.1
/check-impact M-08 新增 error code E5815
/check-impact CC-03 新增 event report.template.created
/check-impact M-01 §24.3 修改 streaming error table
```
