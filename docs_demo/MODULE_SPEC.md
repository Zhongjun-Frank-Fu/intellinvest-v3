# MODULE SPEC — DemoV1.1 前端模块规范

> 最后更新: 2026-03-17
> 状态: v1.0
> 关联文档: [CC_SPEC](./CC_SPEC.md) · [TECH_SPEC](./TECH_SPEC.md) · [overview](./overview.md) · [M-11 Web Experience](../docs/modules/module-web-experience.md)

---

## 1. 模块概览

DemoV1.1 前端是一个 **静态 Astro + React Islands** 应用，采用分层架构将 UI 拆分为 5 个功能层。

```
┌─────────────────────────────────────────────────────────────┐
│                      Pages Layer (50+)                       │
│  demov1.1-*.astro — 业务页面，组合 layout + components      │
├─────────────────────────────────────────────────────────────┤
│                     Layouts Layer (3)                         │
│  BaseLayout → AppLayout → DemoV1Layout                       │
├──────────────────────┬──────────────────────────────────────┤
│  Components (5)      │  Islands (7)                          │
│  Astro 静态组件      │  React 客户端交互组件                 │
│  SSG 编译时渲染      │  client:load / client:idle 水合       │
├──────────────────────┴──────────────────────────────────────┤
│                     Lib Layer (3)                             │
│  api-client · i18n · mock-data                               │
├─────────────────────────────────────────────────────────────┤
│                    Stores Layer (2)                           │
│  auth · notifications (nanostores)                           │
├─────────────────────────────────────────────────────────────┤
│                    Styles Layer (2)                           │
│  design-tokens-v2.css · global.css                           │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. 模块清单

| ID | 模块名 | 路径 | 文件数 | 职责 | 状态 |
|---|---|---|---|---|---|
| FM-01 | Layouts | `src/layouts/` | 3 | 页面布局骨架、HTML head、全局脚本注入 | ✅ 稳定 |
| FM-02 | Components | `src/components/` | 5 | 静态 UI 片段（SSG 编译时渲染） | ✅ 稳定 |
| FM-03 | Islands | `src/islands/` | 7 | React 客户端交互组件（水合后激活） | ✅ 稳定 |
| FM-04 | Pages-Main | `src/pages/demov1.1-*.astro` | 11 | 主业务页面（Dashboard/Strategy/Tasks 等） | ✅ 稳定 |
| FM-05 | Pages-Chat | `src/pages/demov1.1-chat*.astro` | 10 | 聊天业务页面（含 AI 模板系统） | ✅ 稳定 |
| FM-06 | Pages-Dynamic | `src/pages/demov1.1-*/[id].astro` | 3 | 动态路由详情页 | ✅ 稳定 |
| FM-07 | Lib | `src/lib/` | 3 | API 客户端、i18n 词典、Mock 数据 | ✅ 稳定 |
| FM-08 | Stores | `src/stores/` | 2 | 全局状态管理（Nanostores） | ✅ 稳定 |
| FM-09 | Styles | `src/styles/` | 2 | 设计 Token、全局 CSS | ✅ 稳定 |
| FM-10 | API Endpoints | `src/pages/api/` | 1 | SSG 静态端点（i18n JS） | ✅ 稳定 |

---

## 3. FM-01 Layouts — 布局层

### 3.1 文件清单

| 文件 | 行数 | Props | 职责 |
|---|---|---|---|
| `BaseLayout.astro` | 36 | `title?, description?` | HTML 骨架、设计 Token 引入、字体加载、暗色主题初始化 |
| `AppLayout.astro` | 25 | `title?, activeNav?` | 正式版两栏布局（Sidebar + Header + Content slot） |
| `DemoV1Layout.astro` | 829 | `title?, activeTab, activeNav, hideSidebar?` | Demo 主布局，包含全部 UI 框架 |

### 3.2 DemoV1Layout 职责明细

| 子系统 | 功能 | 实现方式 |
|---|---|---|
| 侧边栏导航 | 品牌 Logo、Nav 列表、Chat 会话列表、用户档案卡 | Astro 静态 + inline script |
| 顶部标签栏 | Overview / Chat / Execution / Community / Settings Tab 切换 | `activeTab` prop 控制高亮 |
| 搜索面板 | 全局搜索下拉（11 个索引项） | inline script + `setupDropdown()` |
| 通知面板 | 通知铃铛 + 下拉列表（5 条 mock 通知） | inline script + `setupDropdown()` |
| 用户菜单 | 头像下拉（Profile / Settings / Logout） | inline script + `setupDropdown()` |
| 主题切换 | ThemeToggle island (client:idle) | React island |
| 侧边栏折叠 | SidebarToggle island (client:idle) | React island |
| Toast 挂载 | Toast island (client:idle) | React island |
| i18n 引擎 | 外部化翻译词典加载 + `applyI18n()` | `<script src="/api/i18n.js">` |
| 无障碍 | Skip link、ARIA dropdowns、keyboard dismiss | inline script |
| 实时时钟 | 左上角 HH:MM 更新 | `setInterval` 60s |

### 3.3 依赖关系

```
BaseLayout
  └─ AppLayout (extends BaseLayout)
  └─ DemoV1Layout (extends BaseLayout)
       ├─ imports: Toast (client:idle)
       ├─ imports: SidebarToggle (client:idle)
       ├─ imports: ThemeToggle (client:idle)
       ├─ imports: mockNotifications, mockUser (from lib/mock-data)
       └─ loads: /api/i18n.js (runtime)
```

---

## 4. FM-02 Components — 静态组件层

| 组件 | Props | 使用位置 | 特性 |
|---|---|---|---|
| `AiRecommendation.astro` | `page: string` | 所有 Main 页面侧边栏 | 10 页 × 2 条推荐，i18n 覆盖，链接到 chat 页面 |
| `EmptyState.astro` | `icon, title, description, ctaText?, ctaHref?` | 列表/网格空数据场景 | 居中 icon + 文案 + 可选 CTA |
| `Header.astro` | `title?` | AppLayout（正式版） | 搜索、通知、用户头像 |
| `Sidebar.astro` | `activeNav?` | AppLayout（正式版） | 11 项导航 + 用户档案卡 |
| `Footer.astro` | (无) | Landing 页面 | 版权年份 |

> **Note**: Header.astro / Sidebar.astro / Footer.astro 为正式版组件，DemoV1.1 不使用（DemoV1Layout 内联实现）。

---

## 5. FM-03 Islands — React 交互组件层

| Island | 行数 | 水合策略 | State | 全局 API | 使用位置 |
|---|---|---|---|---|---|
| `Toast.tsx` | 146 | `client:idle` | `toasts[]` | `window.showToast(msg, type)` | DemoV1Layout（全局） |
| `ThemeToggle.tsx` | 36 | `client:idle` | `dark: boolean` | — | DemoV1Layout 顶栏 |
| `SidebarToggle.tsx` | 56 | `client:idle` | `open: boolean` | — | DemoV1Layout 移动端 |
| `TaskTracker.tsx` | 174 | `client:load` | `tasks[], exiting Set` | — | Dashboard, Tasks 页面 |
| `ChatPanel.tsx` | 141 | `client:load` | `messages[], input, loading` | — | 正式版 Chat 页面 |
| `PortfolioChart.tsx` | 130 | `client:load` | `portfolios[], positions[]` | — | Portfolio 页面 |
| `StrategyWorkspace.tsx` | 117 | `client:load` | `strategies[], loading, error` | — | Strategies 页面 |

### 5.1 水合策略说明

| 策略 | 含义 | 使用场景 |
|---|---|---|
| `client:idle` | 浏览器空闲时水合 | 非首屏关键交互（Toast、主题、侧边栏） |
| `client:load` | 页面加载后立即水合 | 首屏关键交互（任务列表、图表） |

### 5.2 Island 公共 Props

所有业务 Island 支持 `demo?: boolean` prop：
- `demo=true`：从 `lib/mock-data.ts` 加载静态数据
- `demo=false`：通过 `lib/api-client.ts` 调用后端 API

---

## 6. FM-04/05/06 Pages — 页面层

### 6.1 主业务页面 (FM-04)

| 页面 | 文件 | 行数 | Tab | 关键 Island/Component | 交互特性 |
|---|---|---|---|---|---|
| Dashboard | `demov1.1.astro` | 148 | cabin | TaskTracker, AiRecommendation | 统计卡片、任务预览、健康评分 |
| Strategies | `demov1.1-strategies.astro` | 357 | cabin | StrategyWorkspace, AiRecommendation | 卡片展开/折叠（grid-template-rows）、keyboard cards |
| Tasks | `demov1.1-tasks.astro` | 214 | cabin | TaskTracker, AiRecommendation | Tab 筛选（All/Pending/Done）、Filter 下拉 |
| Portfolio | `demov1.1-portfolio.astro` | 251 | cabin | PortfolioChart, AiRecommendation | Donut 动画、持仓表格、板块柱状图 |
| Reports | `demov1.1-reports.astro` | 204 | cabin | AiRecommendation | 生成/导出 toast、报告列表 |
| Market | `demov1.1-market.astro` | 288 | cabin | AiRecommendation | card-lift hover、新闻列表 |
| Conduct | `demov1.1-conduct.astro` | 543 | conduct | AiRecommendation | 审批/拒绝流程、卡片展开、订单表格 |
| Activity | `demov1.1-activity.astro` | 218 | conduct | AiRecommendation | Trace ID 点击复制、Filter/Export toast |
| Community | `demov1.1-community.astro` | 414 | community | AiRecommendation | Tab 切换（Trending/Latest/Following）、Like/Reply/Bookmark |
| New Post | `demov1.1-community-new-post.astro` | 496 | community | — | 发帖表单、资产选择器 |
| Settings | `demov1.1-settings.astro` | 1053 | settings | — | 7 Tab、自定义下拉、确认弹窗、Toggle |

### 6.2 聊天页面 (FM-05)

| 页面 | 文件 | 行数 | 业务域 | 核心可视化 |
|---|---|---|---|---|
| Chat Hub | `demov1.1-chat.astro` | 1509 | 全域 | 20 个 AI 模板（K线/OHLC/Renko 等）、惰性初始化 |
| Portfolio Chat | `demov1.1-chat-portfolio.astro` | 685 | D1 | 持仓分析面板 |
| Trade Chat | `demov1.1-chat-trade.astro` | 685 | D1 | 交易执行 UI |
| Tasks Chat | `demov1.1-chat-tasks.astro` | ~500 | D1 | 任务管理对话 |
| Reports Chat | `demov1.1-chat-reports.astro` | ~500 | D2 | 报告生成对话 |
| Community Chat | `demov1.1-chat-community.astro` | ~500 | D3 | 社区互动对话 |
| Market Chat | `demov1.1-chat-market.astro` | 711 | D4 | 市场分析面板 |
| Help Chat | `demov1.1-chat-help.astro` | ~500 | D5 | 帮助引导对话 |
| Emotion Chat | `demov1.1-chat-emotion.astro` | 799 | 跨域 | 情绪自适应 UI |
| Risk Chat | `demov1.1-chat-risk.astro` | ~500 | 跨域 | 风险评估对话 |

### 6.3 动态路由页面 (FM-06)

| 页面 | 路由 | 用途 |
|---|---|---|
| `demov1.1-strategy/[id].astro` | `/demov1.1-strategy/:id` | 策略详情页 |
| `demov1.1-report/[id].astro` | `/demov1.1-report/:id` | 报告详情页 |
| `demov1.1-community-strategy/[id].astro` | `/demov1.1-community-strategy/:id` | 社区策略详情页 |

---

## 7. FM-07 Lib — 工具库层

### 7.1 api-client.ts (212 行)

| 导出 | 类型 | 职责 |
|---|---|---|
| `api` | Object | API 调用集合（6 命名空间，22 端点） |
| `ApiError` | Class | 统一错误类（status, code, message） |

**API 路由映射** (BASE: `/v3`):

| 命名空间 | 端点 | 方法 | 说明 |
|---|---|---|---|
| `api.auth.register` | `/identity/register` | POST | 注册 |
| `api.auth.login` | `/identity/login` | POST | 登录 |
| `api.auth.me` | `/identity/me` | GET | 当前用户 |
| `api.auth.updateProfile` | `/identity/me` | PATCH | 更新资料 |
| `api.goals.list` | `/strategies/goals` | GET | 分页列表 |
| `api.goals.create` | `/strategies/goals` | POST | 创建目标 |
| `api.strategies.list` | `/strategies` | GET | 分页列表 |
| `api.strategies.get` | `/strategies/{id}` | GET | 详情 + 版本 |
| `api.strategies.create` | `/strategies` | POST | 手动创建 |
| `api.strategies.generate` | `/strategies/generate` | POST | AI 生成 |
| `api.strategies.activate` | `/strategies/{id}/activate` | PATCH | 激活 |
| `api.strategies.pause` | `/strategies/{id}/pause` | PATCH | 暂停 |
| `api.tasks.daily` | `/tasks/daily` | GET | 分页列表 |
| `api.tasks.get` | `/tasks/daily/{id}` | GET | 单条详情 |
| `api.tasks.complete` | `/tasks/daily/{id}/complete` | PATCH | 标记完成 |
| `api.tasks.skip` | `/tasks/daily/{id}/skip` | PATCH | 跳过 |
| `api.portfolio.list` | `/portfolios` | GET | 分页列表 |
| `api.portfolio.get` | `/portfolios/{id}` | GET | 单个详情 |
| `api.portfolio.positions` | `/portfolios/{id}/positions` | GET | 持仓 |
| `api.portfolio.sync` | `/portfolios/{id}/sync` | POST | 同步 |
| `api.chat.send` | `/chat` | POST | 发送消息 |
| `api.chat.streamUrl` | `/chat/stream` | — | SSE 流地址 |

**信封格式**: `{ success: boolean, data: T, meta: { trace_id, timestamp, pagination? } }`

### 7.2 i18n.ts (721+ 键值对)

| 导出 | 类型 | 职责 |
|---|---|---|
| `translations` | `Record<string, Record<'en'\|'zh'\|'es', string>>` | 三语翻译词典 |
| `getLang()` | Function | 从 localStorage 读取语言偏好 |
| `t(key, lang?)` | Function | 取翻译值 |
| `applyTranslations()` | Function | 遍历 DOM data-i18n 属性并替换文本 |

**翻译覆盖范围**:

| 区域 | 键数 | 覆盖内容 |
|---|---|---|
| Layout | ~60 | 品牌、导航、Tab、搜索、通知、用户菜单 |
| Settings | ~120 | 全部 7 分区标签、描述、placeholder、select options |
| Chat | ~80 | 模板标签、推荐策略卡、免责声明 |
| Pages | ~200 | 按钮、状态徽章、筛选标签、单位 |
| AiRecommendation | ~40 | 10 页 × 2 条 × title + description |

### 7.3 mock-data.ts (1,281 行)

| 导出 | 类型 | 用于 |
|---|---|---|
| `mockUser` | User | DemoV1Layout 用户档案 |
| `mockGoals` | Goal[] | (预留) |
| `mockStrategies` | Strategy[] | StrategyWorkspace island |
| `mockTasks` | DailyTask[] | TaskTracker island |
| `mockUpcomingTasks` | UpcomingTask[] | Dashboard 侧边栏 |
| `mockPositions` | Position[] | PortfolioChart island |
| `mockPortfolio` | Portfolio | PortfolioChart island |
| `mockChatMessages` | ChatMessage[] | ChatPanel island |
| `mockStats` | DashboardStats | Dashboard 统计卡片 |
| `mockExecutionIntents` | ExecutionIntent[] | Conduct 页面 |
| `mockNotifications` | Notification[] | DemoV1Layout 通知面板 |

---

## 8. FM-08 Stores — 状态管理层

| Store | 库 | Atoms | Computed | Actions |
|---|---|---|---|---|
| `auth.ts` | nanostores | `$currentUser`, `$token` | `$isAuthenticated` | `setAuth()`, `clearAuth()`, `restoreAuth()` |
| `notifications.ts` | nanostores | `$notifications` | — | `addNotification()`, `removeNotification()` |

**持久化策略**: `$token` 同步到 `localStorage['intellinvest_token']`

---

## 9. FM-09 Styles — 样式层

### 9.1 design-tokens-v2.css

| Token 组 | 数量 | 示例 |
|---|---|---|
| Brand Colors | 6 | `--color-primary`, `--color-accent`, `--color-danger` |
| Surface Palette | 5 | `--color-surface-inset` → `--color-surface-overlay` |
| Border | 4 | `--color-border`, `--color-border-hover`, `--color-border-focus` |
| Text | 6 | `--color-text`, `--color-heading`, `--color-text-muted` |
| Sidebar | 4 | `--sidebar-bg`, `--sidebar-active` |
| Layout | 5 | `--layout-header-h`, `--layout-sidebar-w` |
| Radius | 6 | `--radius-sm` (6px) → `--radius-full` |
| Shadow | 6 | `--shadow-sm` → `--shadow-xl` + glow variants |
| Transition | 3 | `--transition-fast` (150ms), `--transition-base` (200ms), `--transition-slow` (300ms) |
| Z-index | 5 | 10 → 9990 (Toast) |

### 9.2 全局动画 (design-tokens-v2.css)

| 动画 | 用途 | 技术 |
|---|---|---|
| `progress-bar` | 进度条填充 | `scaleX(0→1)` GPU 合成 |
| `link-slide` | 导航下划线 | `scaleX(0→1)` GPU 合成 |
| `border-glow` | 焦点边框 | `box-shadow` 替代 `border-color` |
| `card-lift` | 卡片 hover | `translateY(-2px)` + shadow |
| `btn-press` | 按钮点击 | `scale(0.97)` |
| `donut-spin` | Donut 图入场 | `rotate(0→360)` 800ms |
| `fade-up` | 元素入场 | `translateY(8px)` + opacity |
| `msg-enter` | 消息入场 | `translateY(12px)` + opacity |

---

## 10. 模块依赖矩阵

```
              FM-01  FM-02  FM-03  FM-04  FM-05  FM-06  FM-07  FM-08  FM-09
FM-01 Layout    —      —      R      —      —      —      R      —      R
FM-02 Comp      —      —      —      —      —      —      —      —      R
FM-03 Island    —      —      —      —      —      —      R      R      —
FM-04 Main      R      R      R      —      —      —      R      —      R
FM-05 Chat      R      R      R      —      —      —      R      —      R
FM-06 Dynamic   R      —      —      —      —      —      R      —      R
FM-07 Lib       —      —      —      —      —      —      —      —      —
FM-08 Store     —      —      —      —      —      —      —      —      —
FM-09 Style     —      —      —      —      —      —      —      —      —

R = Read (imports/uses)
```

**依赖流向**: Pages → Layouts/Components/Islands → Lib/Stores → Styles

---

## 11. 页面路由总表

### 11.1 Main Tab: Overview (`cabin`)

| 路由 | 页面 | Nav 高亮 |
|---|---|---|
| `/demov1.1` | Dashboard | dashboard |
| `/demov1.1-strategies` | Strategies | strategy |
| `/demov1.1-tasks` | Tasks | tasks |
| `/demov1.1-portfolio` | Portfolio | portfolio |
| `/demov1.1-reports` | Reports | reports |
| `/demov1.1-market` | Market | market |

### 11.2 Chat Tab (`chat`)

| 路由 | 页面 | Nav 高亮 |
|---|---|---|
| `/demov1.1-chat` | Chat Hub | chat |
| `/demov1.1-chat-portfolio` | Portfolio Chat | chat-portfolio |
| `/demov1.1-chat-trade` | Trade Chat | chat-trade |
| `/demov1.1-chat-tasks` | Tasks Chat | chat-tasks |
| `/demov1.1-chat-reports` | Reports Chat | chat-reports |
| `/demov1.1-chat-community` | Community Chat | chat-community |
| `/demov1.1-chat-market` | Market Chat | chat-market |
| `/demov1.1-chat-help` | Help Chat | chat-help |
| `/demov1.1-chat-emotion` | Emotion Chat | chat-emotion |
| `/demov1.1-chat-risk` | Risk Chat | chat-risk |

### 11.3 Execution Tab (`conduct`)

| 路由 | 页面 | Nav 高亮 |
|---|---|---|
| `/demov1.1-conduct` | Execution | execution |
| `/demov1.1-activity` | Activity | activity |

### 11.4 Community Tab (`community`)

| 路由 | 页面 | Nav 高亮 |
|---|---|---|
| `/demov1.1-community` | Community | community |
| `/demov1.1-community-new-post` | New Post | community |

### 11.5 Settings Tab (`settings`)

| 路由 | 页面 | Nav 高亮 |
|---|---|---|
| `/demov1.1-settings` | Settings | settings |

---

## 12. 外部依赖

| 依赖 | 版本 | 用途 | 引入方式 |
|---|---|---|---|
| Astro | ^5.5.0 | SSG 框架 | devDependency |
| React | ^19.0.0 | Island 组件 | devDependency |
| @astrojs/react | ^4.2.0 | Astro React 集成 | devDependency |
| @astrojs/cloudflare | ^12.3.0 | Cloudflare 部署适配器 | devDependency |
| @astrojs/check | ^0.9.0 | Astro 类型检查 | devDependency |
| Tailwind CSS | ^4.0.0 | 原子化 CSS | devDependency |
| @tailwindcss/vite | ^4.2.1 | Tailwind Vite 插件 | devDependency |
| TypeScript | ^5.7.0 | 类型系统 | devDependency |
| nanostores | ^0.11.0 | 轻量状态管理 | dependency |
| @nanostores/react | ^0.8.0 | React 绑定 | dependency |
| @intellinvest/contracts | workspace:* | 类型定义 | workspace |
| @intellinvest/ui | workspace:* | (预留) UI 包 | workspace |
| Material Symbols | CDN | 图标字体 | `<link>` |
| Inter | CDN | 正文字体 | `<link>` |

---

## 13. 代码量统计

| 模块 | 文件数 | 行数 | 占比 |
|---|---|---|---|
| Pages (Main + Chat + Dynamic) | 25 | ~9,800 | 53% |
| DemoV1Layout | 1 | 829 | 4% |
| Islands | 7 | 795 | 4% |
| Components | 5 | 267 | 1% |
| Lib | 3 | 2,427 | 13% |
| Styles | 2 | 1,177 | 6% |
| Stores | 2 | 61 | <1% |
| Other Layouts | 2 | 59 | <1% |
| API Endpoints | 1 | ~50 | <1% |
| Legacy Pages | 10+ | ~3,000 | 16% |
| **Total** | **~58** | **~18,465** | **100%** |
