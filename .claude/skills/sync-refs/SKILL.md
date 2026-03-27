---
name: sync-refs
description: 批量修改后自动检查引用图谱完整性，发现断裂引用和未同步的交叉引用
user-invocable: false
---

# Sync Refs — 引用同步检查

Claude-only skill。在每轮批量文档修复结束后自动触发，对比修改前后的引用图谱，检测断裂引用和未同步的交叉引用。

## Integrated Tooling

- **Context7 MCP** (`@upstash/context7-mcp`) — Fetch doc standard patterns and architectural reference conventions to validate cross-reference formats against current best practices.
- **`code-documentation` skill** — Reference for reference format conventions: valid `§X.X` patterns, document ID syntax (`M-XX`, `CC-XX`), and registry entry formatting.

## 触发条件

当 Claude 在单次会话中修改了 2 个以上 `docs/` 下的 `.md` 文件时，自动执行此检查。

## 检查项

### 1. 断裂引用检测 (Broken Reference)

扫描所有文档中的章节引用 `§X.X`，验证被引用的章节在目标文件中是否存在。

```
检查模式:
  "CC-05 §8.1" → 打开 cc-ai-orchestration-flow.md → 搜索 "## 8.1" 或 "### 8.1"
  "M-01 §24.3" → 打开 module-web-experience.md → 搜索 "## 24.3" 或 "### 24.3"
  "§QA-08-M"   → 打开 QUALITY_ATTRIBUTE_REQUIREMENTS.md → 搜索 "QA-08-M"
```

如果目标章节不存在 → 报告为 🔴 Broken Reference

### 2. 孤立引用检测 (Orphan Reference)

检查新增的章节是否被应该引用它的文件引用了：

```
规则:
  - CC-05 新增 §8.6 → M-08 或 M-01 中是否有 "§8.6" 或相关描述？
  - M-08 新增 §14.6 → CC-05 中是否需要添加对应引用？
  - QAR 新增指标 → 对应 Module 是否声明了该指标的采集点？
```

### 3. 全局注册中心同步检查

| 注册中心 | 检查内容 |
|----------|---------|
| CC-02 (Command Taxonomy) | 所有 Module 中声明的 command 是否都注册在 CC-02 |
| CC-03 (Event Taxonomy) | 所有 Module 中声明的 event 是否都注册在 CC-03 |
| CC-10 (Error Codes) | 所有 Module 和 CC flow 中声明的 error code 是否都注册在 CC-10 |
| QAR §QA-08-M (Metrics) | 所有文档中提到的 metric/SLA 是否都在 QAR 有 baseline |

扫描方法：
```bash
# 提取所有文档中的 error code 定义
grep -rn "E[0-9]\{4\}" docs/modules/ docs/cc/ --include="*.md"

# 提取 CC-10 中已注册的 error code
grep -n "E[0-9]\{4\}" docs/cc/cc-error-retry-idempotency.md

# 差集 = 未注册的 error code
```

### 4. SSOT 一致性验证

读取 `SSOT_MATRIX.md` 的 Canonical Ownership Table：
- 检查每个 canonical owner Module 是否包含完整的 entity 定义
- 检查 consumer Module 是否只读引用（不重复定义 entity 的写操作）

### 5. Dependency 对称性检查

对每对 Module 检查：
- 如果 M-A 声明 M-B 为 outbound dependency → M-B 是否声明 M-A 为 inbound dependency
- 如果 M-A 的 command 被 M-B 调用 → M-A 和 M-B 是否都声明了对应依赖关系

## 输出格式

```markdown
## 🔄 Reference Sync Check

### 本次修改的文件
| # | 文件 | 变更摘要 |
|---|------|---------|

---

### 🔴 断裂引用 (Broken References)
| # | 源文件 | 引用 | 目标文件 | 状态 |
|---|--------|------|---------|------|
| 1 | [源] | §X.X | [目标] | 章节不存在 |

### 🟠 未同步引用 (Unsynchronized References)
| # | 新增内容 | 所在文件 | 应引用的文件 | 状态 |
|---|---------|---------|-------------|------|
| 1 | [内容] | [文件] | [目标] | 未引用 |

### 🟡 注册中心缺失 (Registry Gaps)
| # | 项目 | 类型 | 来源文件 | 注册中心 | 状态 |
|---|------|------|---------|---------|------|
| 1 | E5815 | Error Code | M-08 | CC-10 | 未注册 |

### ✅ 检查通过项
- [X] 所有 §X.X 引用指向存在的章节
- [X] 所有 error code 已注册到 CC-10
- ...

---

### 摘要
- 断裂引用: X 个
- 未同步引用: X 个
- 注册中心缺失: X 个
- **建议**: [需要执行的修复操作]
```

## 注意事项

- 此 skill 为 Claude-only，不需要用户手动调用
- 仅执行检查，不自动修改任何文件
- 如果发现问题，向用户报告并建议修复方案
- 在 `/update-alignment` skill 调用之前执行，确保数据一致后再更新 ALIGN 文件
