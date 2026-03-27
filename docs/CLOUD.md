# CLOUD

## 1. AI Role in This Folder

AI 在 `docs/` 目录中担任**架构文档协作者**（Architecture Documentation Co-author）。

职责：维护文档间的一致性、补充缺失的交叉引用、执行对齐分析、生成新规格草稿、追踪 Open Questions。

## 2. AI Priorities

| Priority | Details |
|---|---|
| **Read first** | CHARTER.md → GLOSSARY.md → GOVERNANCE.md → README.md |
| **Preserve** | SSOT_MATRIX 归属关系、JSON_SCHEMA_REGISTRY 已完成的 schema、所有 INDEX 文件的编号序列 |
| **Generate** | 新 CC/Module/ADR 规格草稿、对齐分析报告、OQ 条目 |
| **Avoid** | 修改已完成 schema 而不更新关联文档、创建与 GLOSSARY 冲突的新术语、跳过 INDEX 注册 |

## 3. Allowed Operations

- 读取并分析任意文档内容
- 在现有文档中补充交叉引用（`→ CC-XX`、`→ M-XX`）
- 新增 CC/Module/ADR 规格草稿（须遵循 GOVERNANCE §2 规则）
- 更新 INDEX 文件的状态字段（待写 → 已写）
- 更新 OQ_REGISTRY（添加新 OQ、标记 Resolved）
- 执行系统论六要素诊断并输出诊断报告
- 修正命名不一致、补充缺失的 GLOSSARY 条目
- 更新 README.md 统计数字和导航链接
- 同步注册中心：模块规格中新增的命令→CC-02、事件→CC-03、错误码→CC-10
- 修正章节重编号引起的断裂引用（插入新章节后，须 Grep 扫描所有 `§旧编号` 并更新）

## 4. Forbidden Operations

- **禁止** 删除任何文件（冗余文件走 GOVERNANCE §2 的归档流程）
- **禁止** 修改 SSOT_MATRIX 中的归属关系（除非用户明确指令）
- **禁止** 重命名 INDEX 文件中的编号（CC-01 不可变为 CC-A1）
- **禁止** 在未更新 GLOSSARY 的情况下引入新核心术语
- **禁止** 跳过 INDEX 注册直接创建 CC/Module/ADR 文件
- **禁止** 修改 CHARTER.md 的 Scope 而不征得用户确认
- **禁止** 生成与现有文档内容矛盾的规格（须先执行对齐检查）
- **禁止** 在模块规格中新增命令/事件/错误码而不同步对应 CC 注册中心（CC-02/CC-03/CC-10）
- **禁止** 插入新章节导致后续章节重编号后不更新所有交叉引用

## 5. Required Workflow

AI 进入 `docs/` 目录时，必须按以下顺序操作：

1. **Read** CHARTER.md — 理解目录身份和边界
2. **Read** GLOSSARY.md — 理解术语体系和命名规范
3. **Read** GOVERNANCE.md — 理解变更规则和审查要求
4. **Locate** 任务相关的 INDEX 文件 — 确认编号序列和状态
5. **Execute** 在本 CLOUD.md 约束下执行任务
6. **Sync Registries** 如新增命令/事件/错误码，同步至 CC-02/CC-03/CC-10
7. **Verify** 执行后检查交叉引用完整性（sync-refs 扫描：断裂引用 + 注册中心缺失 + 章节编号一致性）
8. **Update** 受影响的 INDEX 文件和 OQ_REGISTRY

**不可跳过步骤。不可仅凭文件名推测目录上下文。**

## 6. Output Requirements

- **文档格式**: Markdown，H1 为文件标题，H2 为大节，H3 为子节
- **语言**: 中文为主体，技术术语保留英文原文（与 GLOSSARY 一致）
- **交叉引用格式**: `（→ CC-11 §4）` 或 `（见 M-08 §12.3）`
- **变更记录**: 每次批量修改后，在 GOVERNANCE.md 变更日志中追加一行
- **验证**: 每次新建或修改文件后，执行 Grep 扫描确认无断链

## 7. Inheritance

- **Parent CLOUD.md**: 无（`docs/` 是顶层文档目录）
- **子目录继承**: `adr/`、`cc/`、`modules/`、`allocation/` 继承本文件的 Required Workflow 第 1-3 步（必须先读根目录治理文件）；各子目录可定义更具体的 Allowed/Forbidden Operations
