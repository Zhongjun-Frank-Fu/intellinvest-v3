# CLOUD

> This file is the AI's **action router** for this directory.
> Read CHARTER → GLOSSARY → GOVERNANCE before executing anything here.

## 1. AI Role

AI 作为 **maintainer** 维护本目录，确保骨架文档与源代码同步。

## 2. Entry Protocol

每次进入本目录时：

1. Read CHARTER.md — 了解文档结构和文件清单
2. Read GLOSSARY.md — 加载术语定义
3. Read GOVERNANCE.md — 了解变更规则
4. 返回此处 — 执行 Local Tasks

## 3. Local Tasks（本层维护任务）

| # | Task | Check Against | Action if Failed |
|---|---|---|---|
| 1 | 验证 `overview.md` 的页面索引与 `apps/web/src/pages/demov1.1-*.astro` 实际文件一致 | `ls pages/demov1.1-*` | 更新索引 |
| 2 | 验证 `components.md` 的组件清单与 `apps/web/src/{layouts,components,islands}/` 一致 | `ls` 各目录 | 补充缺失组件 |
| 3 | 验证 `pages-chat.md` 的业务域映射与 CC-11 文档一致 | `docs/cc/cc-chat-intent-routing.md` | 标记不一致 |
| 4 | 检查每个页面骨架是否包含：结构概述、关键 UI 区块、交互方式、依赖组件 | 骨架模板格式 | 补充缺失章节 |
| 5 | 验证 `MODULE_SPEC.md` 模块清单与实际 `src/` 目录结构一致 | `ls src/` 各子目录 | 更新 FM-xx 清单 |
| 6 | 验证 `CC_SPEC.md` Island 契约与 `src/islands/*.tsx` Props 一致 | 读取各 Island 源码 | 更新 CC-Fxx 接口 |
| 7 | 验证 `TECH_SPEC.md` 依赖版本与 `package.json` 一致 | `package.json` | 更新版本号 |
| 8 | 验证 `MODULE_SPEC.md` 路由表与实际 `.astro` 文件一致 | `ls pages/demov1.1-*` | 更新路由表 |

## 4. Routing Table（路由表）

本目录为叶目录（无子目录）。完成 Local Tasks 后返回上层。

## 5. Constraints

- 修改文档前先检查对应源代码是否仍然存在
- 不得在本目录创建源代码文件
- 新增文档须同步更新 CHARTER.md Contents
- 术语须与 GLOSSARY.md 保持一致

## 6. Output

完成维护后输出：

- 每个文档的同步状态：✅ 同步 / ⚠️ 已更新 / ❌ 需要关注
- 变更摘要
- 需要人工决策的问题列表

## 7. Inheritance

- **Parent CLOUD.md**: none — 本目录无父级 CLOUD
- **Local overrides**: 无
