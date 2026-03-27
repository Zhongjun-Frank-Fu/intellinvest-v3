---
name: update-alignment
description: 在完成一轮文档修复后，自动更新 MODULE_CC_ALIGNMENT_ANALYSIS.md 的 header 统计和对应 Round 章节
disable-model-invocation: true
---

# Update Alignment Analysis

在完成一轮架构一致性修复或质量场景修复后，自动更新 `docs/MODULE_CC_ALIGNMENT_ANALYSIS.md`。

## Integrated Tooling

- **Context7 MCP** (`@upstash/context7-mcp`) — Fetch latest architecture pattern docs to validate alignment criteria against current industry standards and framework conventions.
- **`software-principles` skill** — Reference for alignment evaluation criteria: SOLID compliance, bounded context boundaries, dependency direction rules, and clean architecture layering.

## 参数

- `round_number`: Round 编号（如 14）
- `round_label`: Round 标签（如 "Strategy Quality Scenario"）
- `item_count`: 修复项数量
- `items`: 修复项列表（包含编号、严重度、类别、简述、涉及文档、修复方案）
- `files_changed`: 修改的文件列表
- `key_decisions`: 关键设计决策列表（可选）

## 执行步骤

### 1. 读取当前文件
读取 `docs/MODULE_CC_ALIGNMENT_ANALYSIS.md` 的 header 表格，获取当前总计数。

### 2. 更新 Header 表格
在 header 表格中：
- 在最后一个 Round 行之后添加新行：`| Round {round_number} ({round_label}) | {item_count} 项 — ✅ All Applied |`
- 更新 `总计` 行的数字 = 原数字 + item_count

### 3. 添加 Round 章节
在文件末尾添加新的 Round 章节，格式如下：

```markdown
---

## {section_number}. Round {round_number} — {round_label}

> 来源: [说明来源，如 quality-scenario-analyzer subagent 分析]

### 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 |
|---|--------|------|------|----------|
| QS-01 | 🔴 | [类别] | [简述] | [文档] |
...

### 修复详情

| # | 修复方案 | 涉及文件 |
|---|----------|----------|
| QS-01 | [方案] | [文件] |
...

### 文件变更清单

| 文件 | 变更摘要 |
|------|----------|
| [文件路径] | [变更描述] |
...

### 关键设计决策

| # | 决策 | 理由 |
|---|------|------|
| D-01 | [决策] | [理由] |
...
```

### 4. 验证
- 确认 header 总计 = 各 Round 项数之和
- 确认新章节编号与前一章节连续
- 确认所有修复项都包含在章节中

## 注意事项

- 此 skill 仅修改 `docs/MODULE_CC_ALIGNMENT_ANALYSIS.md` 一个文件
- 不修改任何 Module Spec 或 C&C 文档
- 输出修改后的文件差异供用户确认
