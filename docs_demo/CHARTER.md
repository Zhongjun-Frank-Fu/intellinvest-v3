<!-- Updated: 2026-03-17 -->
# CHARTER

## 1. Folder Identity

- **Name**: docs_demo
- **Parent Folder**: intellinvest-v3/
- **Archetype**: Planning v0.1
- **Level**: branch

## 2. Purpose

本目录记录 DemoV1.1 前端 UI 演示的**实现骨架文档**与**技术规范**。

包含每个组件（layouts / components / islands / styles）在 demo 中的实现概要，每个业务页面和聊天业务流的渲染结构描述，以及模块规范（MODULE_SPEC）、组件契约规范（CC_SPEC）和技术规范（TECH_SPEC）三份正式文档。供后续正式开发时参考 demo 中已验证的 UI 方案与架构决策。

## 3. Scope

**Included**:
- 组件实现骨架（布局、组件、岛屿、样式）
- 业务页面实现骨架（dashboard、strategies、tasks 等 11 个主页面）
- 聊天业务渲染骨架（9 个 chat 子页面，覆盖 D1-D5 全业务域）
- 共享模式文档（消息气泡、响应卡片、输入区域等）
- **模块规范**（MODULE_SPEC）— 前端模块清单、依赖矩阵、路由表
- **组件契约规范**（CC_SPEC）— 组件接口契约、跨组件通信协议、ARIA 规范
- **技术规范**（TECH_SPEC）— 技术栈、架构决策、构建流水线、性能策略

**Excluded**:
- API / 后端实现文档（见 `docs/`）
- 设计规范 / token 定义（见 `apps/web/src/styles/`）
- 正式的产品需求文档

## 4. Contents

### Key Files
| File | Description | Maintained by |
|---|---|---|
| `overview.md` | Demo 全局架构概览与页面索引 | both |
| `components.md` | 布局 / 组件 / 岛屿 / 样式骨架 | both |
| `pages-main.md` | 11 个主页面实现骨架 | both |
| `pages-chat.md` | 9 个聊天页面实现骨架 | both |
| `patterns.md` | 共享 UI 模式与约定 | both |
| `MODULE_SPEC.md` | 前端模块清单、依赖矩阵、路由表、代码量统计 | both |
| `CC_SPEC.md` | 组件接口契约 (Props/Events/Slots)、通信协议、i18n/ARIA 契约 | both |
| `TECH_SPEC.md` | 技术栈、架构决策 (ADR-F01~F05)、构建流水线、性能/安全策略 | both |
| `FRONTEND_BACKEND_GAP_ANALYSIS.md` | 前端实现 vs 后端规范的业务差异分析（81 端点对比） | both |

### Sub-directories
| Directory | Purpose | Has Archetype? |
|---|---|---|
| (无子目录) | — | — |

## 5. Relationships

- **Upstream**: `apps/web/src/` — 实际源代码
- **Upstream**: `docs/cc/` — CC-11 Intent Routing, CC-13 Structured Output 等规范
- **Downstream**: 正式开发阶段的 UI 组件实现
- **Neighbors**: `docs/` (系统设计文档), `apps/web/` (源代码)

## 6. Boundary Notes

- **Do not place here**: 正式 API 文档、数据库 schema、后端逻辑
- **Move elsewhere when**: Demo 进入正式开发阶段时，骨架文档应演化为正式的组件文档
