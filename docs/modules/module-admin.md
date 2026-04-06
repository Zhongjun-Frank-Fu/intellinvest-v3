# Module: Admin / Control Plane (M-12)

> **关联文档**: [SSOT Matrix #35-36](../project/SSOT_MATRIX.md) · [Data Architecture Spec v0.1 §4.5](../project/PROJECT_CHARTER_v3.md) · [M-11 Audit](module-audit-ops.md)

## 1. Purpose

管理系统控制面数据（Layer E），包括特性开关和 Prompt 版本管理，支持版本化、灰度控制和回滚能力。

## 2. Responsibilities

- Feature Flag 的 CRUD 与状态切换
- Prompt 版本的创建、列表、激活/停用
- 按 use_case 查询当前活跃 Prompt
- 所有变更记录操作者 ID

## 3. Non-Responsibilities

- **不**负责业务数据管理（由各业务模块负责）
- **不**负责用户认证（由 M-02 Identity 负责）
- **不**负责审计记录存储（由 M-11 Audit 负责）

## 4. Owned Canonical Objects

| Entity        | 描述                 | Schema                     |
| ------------- | -------------------- | -------------------------- |
| FeatureFlag   | 特性开关             | feature-flags.ts           |
| PromptVersion | Prompt 版本历史      | prompt-versions.ts         |

## 5. Public Contracts

### 5.1 Commands (写操作)

| Command                | Input                            | Output          | 前置条件       |
| ---------------------- | -------------------------------- | --------------- | -------------- |
| setFlag                | { key, enabled }                 | FeatureFlag     | 已认证         |
| createPromptVersion    | { prompt_id, version, ... }      | PromptVersion   | 已认证         |
| activatePromptVersion  | { prompt_id, version }           | PromptVersion   | 版本存在       |

### 5.2 Queries (读操作)

| Query             | Input             | Output             |
| ----------------- | ----------------- | ------------------ |
| listFlags         | —                 | FeatureFlag[]      |
| getFlag           | { key }           | FeatureFlag        |
| listVersions      | { prompt_id }     | PromptVersion[]    |
| getActivePrompt   | { use_case }      | PromptVersion      |

## 6. Code Location

| Component  | Path                                        |
| ---------- | ------------------------------------------- |
| Routes     | apps/api/src/modules/admin/routes.ts        |
| Repos      | FeatureFlagRepository, PromptRepository     |
| Container  | container.ts: featureFlagRepo, promptRepo   |

## 7. Quality Constraints

- Flag 切换 p95 < 50ms
- Prompt 版本激活需原子性（先停用旧版本再激活新版本）
- 所有操作记录 updatedBy
