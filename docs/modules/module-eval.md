# Module: Eval (M-15)

> **关联文档**: [SSOT Matrix #23](../project/SSOT_MATRIX.md) · [M-08 AI Orchestration](module-ai-orchestration.md)

## 1. Purpose

AI 输出质量评估框架。支持 Prompt 版本的 A/B 测试、回归检测和质量评分。

## 2. Responsibilities

- 评估运行的记录与查询
- 评估结果的持久化（per-prompt 评分、延迟、token 用量）
- 评估 dashboard 的数据投影

## 3. Non-Responsibilities

- **不**负责 AI 调用执行（由 M-08 AI Orchestrator 负责）
- **不**负责 Prompt 版本管理（由 M-12 Admin 负责）

## 4. Owned Canonical Objects

| Entity     | 描述             | Schema     |
| ---------- | ---------------- | ---------- |
| EvalRun    | 评估运行记录     | eval.ts    |
| EvalResult | 单条评估结果     | eval.ts    |

## 5. Implementation Status

- Schema 已创建（eval.ts: evalRuns, evalResults）
- **无公开 API 路由**（仅 index.ts 框架代码）
- **无 Repository 注入**
- 预期由 Python runner 外部写入，API 提供只读查询

## 6. Code Location

| Component  | Path                                    |
| ---------- | --------------------------------------- |
| Module     | apps/api/src/modules/eval/index.ts      |
| Schema     | packages/domain/src/schema/eval.ts      |
