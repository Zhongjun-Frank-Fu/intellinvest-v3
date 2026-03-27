# DemoV1.1 — 全局架构概览

> 最后更新: 2026-03-15

## 技术栈

| Layer | Technology |
|---|---|
| Framework | Astro 5.5 (`output: 'static'`) |
| Styling | Tailwind CSS v4 + CSS Custom Properties (`--color-*`) |
| Interactive | React Islands (`client:load`) |
| Icons | Material Symbols Outlined (Google Fonts) |
| Theme | Dark/Light via `html.dark` class toggle |
| Build | `pnpm astro build` (41 pages) |

## 页面索引

### Main Pages (11)

| Page | File | Tab | Nav | Description |
|---|---|---|---|---|
| Dashboard | `demov1.1.astro` | cabin | dashboard | 仪表盘，任务摘要、持仓概览、AI 推荐 |
| Strategies | `demov1.1-strategies.astro` | cabin | strategies | 策略列表、状态卡片 |
| Tasks | `demov1.1-tasks.astro` | cabin | tasks | 每日任务列表（TaskTracker Island） |
| Portfolio | `demov1.1-portfolio.astro` | cabin | portfolio | 持仓明细、资产分布、快捷操作 |
| Reports | `demov1.1-reports.astro` | cabin | reports | 周/月报告、AI 分析 |
| Market | `demov1.1-market.astro` | cabin | market | 行情快照、新闻、情绪分析 |
| Execution | `demov1.1-conduct.astro` | conduct | execution | 交易审批、执行队列 |
| Activity | `demov1.1-activity.astro` | conduct | activity | 事件日志、审计追踪 |
| Community | `demov1.1-community.astro` | community | community | 策略市场、社区讨论 |
| Settings | `demov1.1-settings.astro` | cabin | settings | 用户设置、券商连接 |
| Strategy Detail | `demov1.1-strategy/[id].astro` | cabin | strategies | 策略详情（动态路由） |

### Chat Pages (10)

| Page | File | Domain | Sub-Intent Coverage |
|---|---|---|---|
| Strategy & Compliance | `demov1.1-chat.astro` | D1 | 策略生成、合规检查 |
| Portfolio Analysis | `demov1.1-chat-portfolio.astro` | D1 | 持仓分析、基准对比 |
| Trade Execution | `demov1.1-chat-trade.astro` | D1 | 买卖执行、订单确认 |
| Risk Assessment | `demov1.1-chat-risk.astro` | D1 | VaR/CVaR、压力测试、对冲建议 |
| Tasks & Goals | `demov1.1-chat-tasks.astro` | D1 | 任务管理、目标创建、策略修订 |
| Reports | `demov1.1-chat-reports.astro` | D2 | 周报渲染、绩效分析 |
| Community | `demov1.1-chat-community.astro` | D3 | 策略发布、排行榜、评论 |
| Market Intelligence | `demov1.1-chat-market.astro` | D4 | 事件日历、板块动量、财报预览 |
| App Help | `demov1.1-chat-help.astro` | D5 | 功能说明、快捷键、券商连接指引 |
| Emotion Adaptive | `demov1.1-chat-emotion.astro` | Cross | CC-15 情绪识别、自适应按钮过滤、温馨提示、二次确认 |

## CC 文档映射

| CC Doc | Coverage |
|---|---|
| CC-11 Intent Routing | D1-D5 全域覆盖 + intent tag 标签展示 |
| CC-13 Structured Output | 各 chat page 渲染格式与 CC-13 规范对齐 + ChatAction severity + suggested_prompts |
| CC-12 Risk Evaluation | `chat-tasks.astro` + `chat-emotion.astro` 含风险评估区块 |
| CC-15 Emotion Adaptive | `chat-emotion.astro` 完整展示情绪识别→自适应管线 |
| CC-02 Command Taxonomy | 按钮行为与 Command Type 对应 |

## 目录结构

```
apps/web/src/
├── layouts/
│   ├── BaseLayout.astro         # HTML head, global styles, fonts
│   ├── AppLayout.astro          # (预留)
│   └── DemoV1Layout.astro       # Demo 主布局（sidebar + topbar + tabs）
├── components/
│   ├── AiRecommendation.astro   # AI 推荐侧边栏组件
│   ├── EmptyState.astro         # 统一空状态组件
│   ├── Footer.astro             # (预留)
│   ├── Header.astro             # (预留)
│   └── Sidebar.astro            # (预留)
├── islands/
│   ├── ChatPanel.tsx            # (预留) 聊天面板
│   ├── PortfolioChart.tsx       # (预留) 持仓图表
│   ├── StrategyWorkspace.tsx    # (预留) 策略工作台
│   ├── TaskTracker.tsx          # 任务追踪器（Done/Skip 交互）
│   ├── Toast.tsx                # 全局 Toast 通知
│   ├── ThemeToggle.tsx          # 暗/亮主题切换
│   └── SidebarToggle.tsx        # 移动端侧边栏折叠
├── styles/
│   ├── design-tokens-v2.css     # 设计 Token（暗/亮）
│   └── global.css               # 全局样式、动画
└── pages/
    ├── demov1.1.astro           # Dashboard
    ├── demov1.1-*.astro         # 各业务页面
    └── demov1.1-strategy/
        └── [id].astro           # 策略详情
```
