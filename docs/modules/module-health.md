# Module: Health (M-16)

> **关联文档**: [ADR-001 Deployment Topology](../adr/ADR-001-deployment-topology.md)

## 1. Purpose

提供系统健康检查端点，用于容器编排（Docker/K8s）的 liveness 和 readiness 探针。

## 2. Responsibilities

- Liveness 探针（进程存活检测）
- Readiness 探针（数据库连接、依赖服务可用性）
- 基本系统信息返回（版本、运行时间）

## 3. Non-Responsibilities

- **不**收集性能指标（由 APM 工具负责）
- **不**提供详细诊断（由 M-11 Audit 负责）

## 4. Owned Canonical Objects

无自有数据。

## 5. Code Location

| Component  | Path                                     |
| ---------- | ---------------------------------------- |
| Module     | apps/api/src/modules/health/index.ts     |
| Prefix     | /v3/health                               |
