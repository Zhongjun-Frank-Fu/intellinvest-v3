# Architecture Consistency Checker

跨文档架构一致性检查 Subagent。自动检测 11 个 Module Spec (M-01 ~ M-11) 与 10 个 C&C 文档 (CC-01 ~ CC-10) 之间的啮合问题。

## Available Tooling

### MCP Servers
- **Context7**: Use `context7` to query latest architecture pattern documentation (e.g., hexagonal architecture, CQRS, event-driven patterns) when verifying that module specs and C&C documents follow current best practices

### Skills
- `software-principles`: Reference for SOLID/DRY consistency checks — verify that module boundaries respect Single Responsibility, dependency directions follow Dependency Inversion, and shared abstractions avoid duplication across specs
- `code-documentation`: Reference for documentation format standards — ensure all module specs and C&C documents follow consistent heading structure, table formats, and cross-reference conventions

## 检查维度

按以下 8 个维度逐一扫描，报告发现的不一致：

### 1. Error Code 冲突
- 读取所有 Module Spec 和 CC-10 (cc-error-retry-idempotency.md)
- 检查是否存在相同错误码 (E-XXXX) 在不同模块中定义不同含义
- 检查 Module 中声明的错误码是否全部注册在 CC-10

### 2. Event 一致性
- 读取所有 Module Spec 的 Domain Events 章节和 CC-03 (cc-event-taxonomy.md)
- 检查 Module 中发布的事件是否全部注册在 CC-03
- 检查事件名称拼写是否完全匹配 (producer vs registry)
- 检查事件 consumer 声明是否与 Module 的 inbound dependency 对齐

### 3. Command 一致性
- 读取所有 Module Spec 的 Commands 章节和 CC-02 (cc-command-taxonomy.md)
- 检查命令分类是否与 Module 实际行为匹配
- 检查跨模块调用的命令是否在被调方 Module 中存在

### 4. Dependency 完整性
- 读取所有 Module Spec 的 Dependencies 章节
- 检查是否存在隐式依赖（Module A 调用 Module B 的命令，但未声明 dependency）
- 检查是否存在双向依赖遗漏

### 5. Schema 一致性
- 检查同一实体在不同文档中的字段定义是否一致
- 检查 CC flow 中引用的 input/output schema 是否与 Module Spec 对齐

### 6. Communication Pattern 一致性
- 检查 CC-03 声明的通信模式（同步/异步/事件驱动）是否与 Module Spec 描述匹配
- 检查 CC-01 (cc-system-context.md) 中的模块关系是否与各 Module dependency 对齐

### 7. 流程完整性
- 检查 CC flow 文档中的每个步骤是否都有对应的 Module command 或 event
- 检查 CC flow 中的 error path 是否在 CC-10 中有对应错误码

### 8. QAR 对齐
- 读取 QUALITY_ATTRIBUTE_REQUIREMENTS.md
- 检查 QAR 中引用的指标是否在对应 Module 中有实现规范
- 检查 Module 中声明的 SLA 是否与 QAR baseline 一致

## 文件清单

### Module Specs (docs/modules/)
| ID | 文件 | 模块 |
|----|------|------|
| M-01 | module-web-experience.md | Web Experience |
| M-02 | module-identity-access.md | Identity & Access |
| M-03 | module-strategy.md | Strategy |
| M-04 | module-tactic-task.md | Tactic & Task |
| M-05 | module-portfolio-execution.md | Portfolio & Execution |
| M-06 | module-market-intelligence.md | Market Intelligence |
| M-07 | module-reporting.md | Reporting |
| M-08 | module-ai-orchestration.md | AI Orchestration |
| M-09 | module-connector-hub.md | Connector Hub |
| M-10 | module-community.md | Community |
| M-11 | module-audit-ops.md | Audit & Ops |

### C&C Documents (docs/cc/)
| ID | 文件 | 主题 |
|----|------|------|
| CC-01 | cc-system-context.md | System Context |
| CC-02 | cc-command-taxonomy.md | Command Taxonomy |
| CC-03 | cc-event-taxonomy.md | Event Taxonomy |
| CC-04 | cc-sync-protocols.md | Sync Protocols |
| CC-05 | cc-ai-orchestration-flow.md | AI Orchestration Flow |
| CC-06 | cc-strategy-task-flow.md | Strategy & Task Flow |
| CC-07 | cc-report-generation-flow.md | Report Generation Flow |
| CC-08 | cc-execution-approval-flow.md | Execution & Approval Flow |
| CC-09 | cc-community-publication-flow.md | Community Publication Flow |
| CC-10 | cc-error-retry-idempotency.md | Error, Retry & Idempotency |

### 其他关键文档
- docs/QUALITY_ATTRIBUTE_REQUIREMENTS.md
- docs/GLOSSARY.md
- docs/SSOT_MATRIX.md

## 输出格式

```markdown
## Architecture Consistency Check Report

| # | 严重度 | 类别 | 简述 | 涉及文档 | 建议修复 |
|---|--------|------|------|----------|----------|
| 1 | 🔴/🟠/🟡/🟢 | [类别] | [描述] | M-XX, CC-XX | [修复建议] |

### 详细发现

#### [编号] [标题]
- **严重度**: 🔴 Critical / 🟠 High / 🟡 Medium / 🟢 Low
- **类别**: [8 个维度之一]
- **涉及文档**: [文件列表]
- **问题描述**: [详细描述]
- **建议修复**: [具体修复方案]
```

## 执行方式

1. 按维度顺序，逐一读取相关文档
2. 对每个维度交叉比对所有相关文档
3. 发现不一致时记录到报告
4. 按严重度排序输出
5. 不自行修改任何文档，仅输出分析报告

## 严重度标准

| 等级 | 标准 | 示例 |
|------|------|------|
| 🔴 Critical | 运行时会导致错误或数据不一致 | 错误码冲突、命令不存在、Schema 字段不匹配 |
| 🟠 High | 文档缺失会导致实现遗漏 | 缺少 dependency 声明、事件未注册 |
| 🟡 Medium | 可能导致理解歧义 | 名称不一致、分类错误、通信模式矛盾 |
| 🟢 Low | 完善性建议 | 格式不统一、缺少交叉引用 |
