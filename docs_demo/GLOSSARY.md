# GLOSSARY

## 1. Core Terms

| Term | Definition | Notes |
|---|---|---|
| Demo Page | `demov1.1-*.astro` 页面，静态渲染的 UI 演示 | 不含后端逻辑 |
| Main Page | 非 chat 的业务页面（dashboard, strategies, tasks 等） | 共 11 个 |
| Chat Page | `demov1.1-chat-*.astro` 聊天子页面 | 共 9 个（含 chat 主页） |
| Island | React 组件 via `client:load` 指令，提供客户端交互 | 位于 `islands/` |
| Component | Astro 服务端组件，纯静态渲染 | 位于 `components/` |
| Layout | 页面布局模板，定义公共结构 | 位于 `layouts/` |
| Business Domain | CC-11 定义的 5 大业务域 D1-D5 | 每个域有对应 chat page |
| Toast | 全局通知反馈组件 `window.showToast()` | 用于按钮点击反馈 |
| Design Token | CSS 自定义属性 `--color-*`，支持暗/亮主题 | 定义在 `design-tokens-v2.css` |
| MODULE_SPEC | 前端模块规范，定义模块清单、依赖矩阵、路由表 | `MODULE_SPEC.md` |
| CC_SPEC | 前端组件契约规范，定义接口 Props/Events/Slots 和通信协议 | `CC_SPEC.md` |
| TECH_SPEC | 前端技术规范，定义技术栈、架构决策、构建流水线 | `TECH_SPEC.md` |
| FM-xx | 前端模块编号 (Frontend Module)，FM-01 ~ FM-10 | 见 MODULE_SPEC §2 |
| CC-Fxx | 前端组件契约编号 (Component Contract - Frontend) | 见 CC_SPEC §2-5 |
| ADR-Fxx | 前端架构决策记录 (Architecture Decision - Frontend) | 见 TECH_SPEC §2 |
| Islands Architecture | Astro 岛屿架构，页面默认静态 HTML，仅交互区域水合 React | ADR-F01 |
| Hydration Directive | `client:load` / `client:idle` — 控制 React Island 水合时机 | ADR-F02 |
| Custom Event | `intellinvest:lang-change` — 语言切换自定义 DOM 事件 | CC_SPEC §6 |
| API Envelope | `{ success, data, meta }` 标准 API 响应格式 | CC_SPEC §7 |

## 2. Internal Naming

**File Naming**:
- Pattern: `pages-{category}.md` / `{topic}.md`
- Examples: `pages-main.md`, `pages-chat.md`, `components.md`

**页面文件命名**:
- 主页面: `demov1.1-{feature}.astro`
- 聊天页面: `demov1.1-chat-{domain}.astro`

## 3. Reserved Words

| Word | Special Meaning |
|---|---|
| D1-D5 | CC-11 业务域编号（D1=Strategy/Portfolio/Tasks, D2=Reports, D3=Community, D4=Market, D5=Help） |
| CC-11 | Chat Intent Routing 规范 |
| CC-13 | Chat Structured Output 规范 |
| CC-12 | Risk Evaluation 规范 |

## 4. Shared Interfaces

**Inputs**:
- 源代码文件 `apps/web/src/` — 提取实现骨架
- CC 规范文档 `docs/cc/` — 业务域定义

**Outputs**:
- 结构化的 Markdown 骨架文档 — 供开发参考

**Tags / Labels**:
- `[Static]` — 纯 Astro 静态渲染
- `[Island]` — 含 React Island 交互
- `[Toast]` — 使用 toast 反馈
- `[GPU]` — 使用 GPU 合成动画
- `[i18n]` — 已覆盖 i18n 翻译
- `[A11y]` — 已覆盖无障碍 ARIA
