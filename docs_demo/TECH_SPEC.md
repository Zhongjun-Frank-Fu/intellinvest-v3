# TECH SPEC — DemoV1.1 前端技术规范

> 最后更新: 2026-03-17
> 状态: v1.0
> 关联文档: [MODULE_SPEC](./MODULE_SPEC.md) · [CC_SPEC](./CC_SPEC.md) · [TECH_SPEC_v3 (后端)](../docs/TECH_SPEC_v3.md) · [ADR Index](../docs/adr/ADR_INDEX.md)

---

## 1. 技术栈总览

| 层 | 技术 | 版本 | 用途 |
|---|---|---|---|
| **框架** | Astro | 5.5 | 静态站点生成 (SSG) + Islands Architecture |
| **UI 运行时** | React | 19 | 客户端交互组件（Islands） |
| **样式** | Tailwind CSS | 4.0 | 原子化 CSS + Vite 插件集成 |
| **状态管理** | Nanostores | 0.11 | 轻量原子化状态（auth, notifications） |
| **类型系统** | TypeScript | 5.7 | 全量类型覆盖 |
| **构建工具** | Vite | (Astro 内置) | HMR + 生产构建 |
| **Monorepo** | Turborepo + pnpm | — | 多包工作空间编排 |
| **字体** | Inter (Google Fonts) | — | 正文字体，wght 300..700 |
| **图标** | Material Symbols Outlined | — | 全站图标字体 |
| **包管理** | pnpm | — | 工作空间依赖管理 |

---

## 2. 架构决策

### ADR-F01: Islands Architecture（岛屿架构）

**背景**: 前端需要在静态页面中嵌入少量交互组件。

**决策**: 采用 Astro Islands 模式——页面默认静态 HTML，仅在需要交互的区域挂载 React 组件。

**理由**:
- **零 JS 默认**: 静态页面不发送 JavaScript，首屏加载极快
- **渐进水合**: `client:idle` / `client:load` 按需激活组件
- **框架无关**: Island 可以是 React/Vue/Svelte，互不干扰
- **SEO 友好**: SSG 输出纯 HTML

**权衡**:
- Island 之间不能直接共享 React Context（需通过 nanostores/DOM events）
- 页面级交互依赖 inline `<script>`，无法使用 React 生态工具

### ADR-F02: Inline Script vs React Island 边界

**规则**:

| 交互类型 | 实现方式 | 示例 |
|---|---|---|
| 简单 DOM 操作 | inline `<script>` | 下拉开关、Tab 切换、toast 触发 |
| 有状态 UI + 重渲染 | React Island | TaskTracker、ChatPanel |
| 纯样式交互 | CSS only | hover 效果、过渡动画 |
| 全局单例 | React Island + window API | Toast (showToast) |

**判断标准**: 如果交互需要管理 **列表状态**（增删改排序）或 **异步数据流**（API 调用 + loading + error），使用 React Island；否则 inline script 足够。

### ADR-F03: CSS 变量 vs Tailwind 语义

**决策**: 双轨样式系统。

```
design-tokens-v2.css         Tailwind 原子类
├── --color-primary      ←→  text-[var(--color-primary)]
├── --color-surface      ←→  bg-[var(--color-surface)]
├── --radius-lg          ←→  rounded-[var(--radius-lg)]
└── --shadow-md          ←→  shadow-[var(--shadow-md)]
```

**理由**:
- CSS 变量支持 **暗/亮主题切换**（通过 `html.dark` 类覆写变量值）
- Tailwind 提供 **开发效率**（原子类速记）
- 两者通过 `var()` 桥接，不冲突

### ADR-F04: i18n 运行时替换

**决策**: 不使用编译时 i18n（如 astro-i18next），而是运行时 DOM 属性替换。

**架构**:
```
1. HTML 渲染: <span data-i18n="nav.dashboard">Dashboard</span>
2. JS 加载:   /api/i18n.js → window.__I18N_DICT__ (72KB, 可缓存)
3. DOM 遍历:  applyI18n('zh') → querySelectorAll('[data-i18n]') → textContent 替换
```

**理由**:
- Astro SSG 不支持运行时路由级 i18n
- 翻译词典作为静态 JS 端点，浏览器缓存后续页面无需重新加载
- 721 键值对覆盖全站，切换延迟 < 16ms（单帧）

**权衡**:
- 首次加载英文 → JS 加载后切换到目标语言（可能闪烁）
- 无法翻译动态 JS 生成的内容（需手动调用 `__t__(key)`）

### ADR-F05: Mock Data 双模式

**决策**: 所有 Island 组件支持 `demo` prop，切换 mock/API 数据源。

```typescript
// Island 内部
if (demo) {
  setTasks(mockTasks)           // lib/mock-data.ts
} else {
  const data = await api.tasks.daily()  // lib/api-client.ts
  setTasks(data.items)
}
```

**理由**:
- Demo 模式下无需后端服务即可展示完整 UI
- Prod 模式下无缝切换到真实 API
- Mock 数据类型与 `@intellinvest/contracts` 保持一致

---

## 3. 构建流水线

### 3.1 开发模式

```bash
pnpm dev    # 等价于 astro dev
            # Vite HMR 热更新
            # Tailwind JIT 实时编译
            # 端口: localhost:4321 (默认)
```

### 3.2 生产构建

```bash
pnpm build  # 等价于 astro build
            # 输出: dist/ (静态 HTML + JS + CSS)
            # 51 个页面编译
            # 零运行时服务器依赖
```

### 3.3 构建产物结构

```
dist/
├── index.html                    # Landing page
├── demov1.1/index.html          # Dashboard
├── demov1.1-strategies/index.html
├── demov1.1-chat/index.html
├── demov1.1-strategy/
│   └── [id]/index.html          # 动态路由 → 静态页面
├── api/
│   └── i18n.js                  # i18n 翻译端点（静态 JS 文件）
├── _astro/
│   ├── Toast.[hash].js          # Island JS bundle
│   ├── TaskTracker.[hash].js
│   ├── ThemeToggle.[hash].js
│   ├── SidebarToggle.[hash].js
│   └── hoisted.[hash].js        # 共享 chunk (React runtime, nanostores)
└── fonts/                        # 本地字体（如有）
```

### 3.4 包依赖拓扑

```
@intellinvest/web (apps/web)
├── @intellinvest/contracts (packages/contracts)  ← 类型定义
├── @intellinvest/ui (packages/ui)                ← 预留 UI 组件包
├── astro                                          ← SSG 框架
├── @astrojs/react ^4.2.0                          ← React 集成
├── @astrojs/cloudflare ^12.3.0                    ← Cloudflare 部署适配器
├── @astrojs/check ^0.9.0                          ← 类型检查
├── react ^19.0.0 + react-dom ^19.0.0              ← UI 运行时
├── nanostores ^0.11.0 + @nanostores/react ^0.8.0  ← 状态管理
├── @tailwindcss/vite ^4.2.1                       ← 样式
└── typescript ^5.7.0                              ← 类型系统
```

---

## 4. 目录结构

```
apps/web/
├── astro.config.mjs         # Astro 配置 (static output, React + Tailwind)
├── package.json             # @intellinvest/web v0.1.0
├── tsconfig.json            # TypeScript (jsx: react-jsx, ES2022)
└── src/
    ├── components/          # FM-02: Astro 静态组件 (5 files)
    │   ├── AiRecommendation.astro
    │   ├── EmptyState.astro
    │   ├── Footer.astro
    │   ├── Header.astro
    │   └── Sidebar.astro
    ├── islands/             # FM-03: React Islands (7 files)
    │   ├── ChatPanel.tsx
    │   ├── PortfolioChart.tsx
    │   ├── SidebarToggle.tsx
    │   ├── StrategyWorkspace.tsx
    │   ├── TaskTracker.tsx
    │   ├── ThemeToggle.tsx
    │   └── Toast.tsx
    ├── layouts/             # FM-01: 页面布局 (3 files)
    │   ├── BaseLayout.astro      # HTML head + 主题 + 字体
    │   ├── AppLayout.astro       # 正式版两栏布局
    │   └── DemoV1Layout.astro    # Demo 主布局 (600+ lines)
    ├── lib/                 # FM-07: 工具库 (3 files)
    │   ├── api-client.ts         # API 调用封装
    │   ├── i18n.ts               # 翻译词典 (721 keys × 3 langs)
    │   └── mock-data.ts          # Mock 数据集
    ├── pages/               # FM-04~06,10: 页面 (50+ files)
    │   ├── api/
    │   │   └── i18n.js.ts        # SSG 静态端点
    │   ├── demov1.1.astro        # Dashboard
    │   ├── demov1.1-*.astro      # 业务页面
    │   ├── demov1.1-chat*.astro  # Chat 页面
    │   ├── demov1.1-*/[id].astro # 动态路由
    │   └── *.astro               # Legacy 页面
    ├── stores/              # FM-08: 状态管理 (2 files)
    │   ├── auth.ts               # 认证状态
    │   └── notifications.ts      # 通知状态
    └── styles/              # FM-09: 样式 (2 files)
        ├── design-tokens-v2.css  # 设计 Token + 动画
        └── global.css            # 全局重置 + 滚动条
```

---

## 5. 设计 Token 系统

### 5.1 颜色体系

```
Brand Colors
┌────────────────────────────────────────────┐
│ primary   #1978e5  ■  主操作色             │
│ secondary #0ea5e9  ■  辅助操作色           │
│ accent    #10b981  ■  成功/增长            │
│ danger    #ef4444  ■  错误/删除            │
│ warning   #f59e0b  ■  警告                 │
│ purple    #8b5cf6  ■  AI/智能              │
└────────────────────────────────────────────┘

Surface Palette (Dark Theme — 5-step scale)
┌────────────────────────────────────────────┐
│ inset     #0b1018  ▓  最深层（输入框内部） │
│ alt       #0f1620  ▓  页面背景             │
│ base      #161d2a  ▓  卡片/面板            │
│ raised    #1c2536  ▓  悬浮/弹出            │
│ overlay   #222d40  ▓  弹窗/遮罩            │
└────────────────────────────────────────────┘

Text Hierarchy
┌────────────────────────────────────────────┐
│ heading   #ffffff     标题                  │
│ text      #c8d0db     正文                  │
│ muted     #8896ab     次要文字              │
│ faint     #566479     辅助/禁用文字         │
│ disabled  #3e4a5c     不可用状态            │
│ inverse   #0b1018     反色文字（亮底深字）  │
└────────────────────────────────────────────┘
```

### 5.2 间距与布局

| Token | 值 | 用途 |
|---|---|---|
| `--layout-header-h` | 3.5rem (56px) | 顶栏高度 |
| `--layout-sidebar-w` | 18rem (288px) | 侧边栏宽度 |
| `--layout-content-max-w` | 1280px | 内容区最大宽度 |
| `--layout-card-max-w` | 400px | 卡片最大宽度 |

### 5.3 圆角梯度

| Token | 值 | 使用场景 |
|---|---|---|
| `--radius-sm` | 6px | 按钮、输入框 |
| `--radius-md` | 8px | 小卡片、badge |
| `--radius-lg` | 12px | 卡片 |
| `--radius-xl` | 16px | 大卡片、面板 |
| `--radius-2xl` | 20px | 弹窗 |
| `--radius-full` | 9999px | 头像、pill |

### 5.4 阴影梯度

| Token | 使用场景 |
|---|---|
| `--shadow-sm` | 小元素 hover |
| `--shadow-md` | 卡片默认 |
| `--shadow-lg` | 弹出面板 |
| `--shadow-xl` | 弹窗 |
| `--shadow-primary-glow` | 主操作按钮 hover |
| `--shadow-focus` | focus-visible 指示器 |

### 5.5 Z-index 层级

| 层 | Z-index | 元素 |
|---|---|---|
| Base | 0 | 页面内容 |
| Raised | 10 | 卡片 hover |
| Sticky | 20 | 顶栏 |
| Sidebar | 50 | 侧边栏 |
| Dropdown | 60 | 下拉面板、搜索结果 |
| Modal | 100 | 确认弹窗 |
| Toast | 9990 | Toast 通知 |

---

## 6. 响应式策略

### 6.1 断点

| 断点 | 宽度 | 布局变化 |
|---|---|---|
| `sm` | 640px | 网格 1→2 列 |
| `md` | 768px | — |
| `lg` | 1024px | 侧边栏显示、网格 2→3 列、AI 侧边栏显示 |
| `xl` | 1280px | 网格 3→4 列 |

### 6.2 关键响应式行为

| 区域 | < lg (移动端) | ≥ lg (桌面端) |
|---|---|---|
| 侧边栏 | 隐藏，汉堡菜单触发滑出 | 固定显示 |
| 顶栏 Tab | 水平滚动 | 居中排列 |
| 内容网格 | 1 列堆叠 | 2-3 列并排 |
| AI 推荐侧边栏 | 内容区底部 | 右侧固定栏 `lg:w-80` |
| 搜索框 | 隐藏或图标触发 | 展开显示 |

---

## 7. 性能策略

### 7.1 已实施优化

| 优化项 | 技术 | 效果 |
|---|---|---|
| i18n 词典外部化 | `<script src="/api/i18n.js">` 替代 inline | Dashboard HTML 110KB → 38KB (-65%) |
| Island 延迟水合 | `client:idle` 替代 `client:load` | Toast/Theme/Sidebar 不阻塞首屏 |
| GPU 合成动画 | `scaleX` 替代 `width`，`box-shadow` 替代 `border-color` | 消除 layout reflow |
| will-change 收窄 | 仅 hover/focus/active 时提升 | 减少 GPU 内存常驻 |
| backdrop-filter 移除 | Toast 组件移除 blur | 避免昂贵模糊合成 |
| Chat 模板惰性加载 | `_chatTemplates ??= { ... }` | 首次发消息前不解析 900 行模板 |
| Grid 展开折叠 | `grid-template-rows` 替代 `max-height` | 消除 magic number，无 reflow |
| 字体预连接 | `<link rel="preconnect" href="https://fonts.googleapis.com">` | 减少字体加载延迟 |
| 字体轴约束 | `wght@300..700` 替代全量 | 减少字体文件大小 |

### 7.2 性能预算

| 指标 | 目标 | 当前 |
|---|---|---|
| HTML 大小 (Dashboard) | < 50KB | ~38KB ✅ |
| 首屏 JS | < 100KB (gzipped) | ~60KB (React + Islands) ✅ |
| i18n JS | < 80KB (cacheable) | ~72KB ✅ |
| FCP (静态页面) | < 1.5s | 估计 < 1s ✅ |
| TTI (Island 水合后) | < 3s | 估计 < 2s ✅ |
| 动画帧率 | 60fps | GPU 合成确保 ✅ |

---

## 8. 安全考量

### 8.1 客户端安全

| 措施 | 实现 |
|---|---|
| Token 存储 | `localStorage['intellinvest_token']` — 仅存储 JWT |
| XSS 防护 | Astro 模板默认转义、textContent 赋值（非 innerHTML） |
| CSRF | API 使用 Bearer token（非 cookie），无 CSRF 风险 |
| 敏感操作确认 | 5 个危险操作需弹窗二次确认（CC-F20） |

### 8.2 Demo 模式隔离

| 风险 | 缓解 |
|---|---|
| Mock 数据泄露 | Mock 数据为虚构值，无真实用户信息 |
| API 误调用 | `demo=true` 时跳过所有 API 调用 |
| localStorage 污染 | Demo 使用独立 key namespace（`pref-*`, `intellinvest-*`） |

---

## 9. 测试策略

### 9.1 当前状态

| 测试类型 | 状态 | 工具 |
|---|---|---|
| TypeScript 类型检查 | ✅ `pnpm typecheck` | Astro check |
| 构建验证 | ✅ `pnpm build` (51 pages, 0 errors) | Astro build |
| 可视化验证 | ✅ Preview 截图 | Claude Preview MCP |
| 单元测试 | 🔲 未实施 | — |
| E2E 测试 | 🔲 未实施 | — |

### 9.2 建议测试计划

| 测试类型 | 建议工具 | 覆盖范围 |
|---|---|---|
| Component 测试 | Vitest + Testing Library | Island 组件 Props/State |
| 视觉回归 | Playwright + snapshot | 关键页面截图对比 |
| 无障碍审计 | axe-core + Lighthouse | ARIA 合规性 |
| E2E 流程 | Playwright | 用户关键路径 (登录→策略→任务→执行) |
| 性能监控 | Lighthouse CI | Core Web Vitals |

---

## 10. 部署拓扑

### 10.1 静态部署

```
Build (CI)                    CDN / Static Host
┌──────────┐                 ┌──────────────────┐
│ pnpm     │  ──→ dist/ ──→ │ Vercel / Netlify │
│ build    │                 │ / Cloudflare     │
└──────────┘                 │ Pages            │
                             └──────────────────┘
                                    │
                                    ▼
                             ┌──────────────────┐
                             │  Browser Client   │
                             │  (Static HTML +   │
                             │   Island JS)      │
                             └───────┬──────────┘
                                     │ API calls
                                     ▼
                             ┌──────────────────┐
                             │  Fastify API      │
                             │  (apps/api)       │
                             │  localhost:3001   │
                             └──────────────────┘
```

### 10.2 环境变量

| 变量 | 默认值 | 用途 |
|---|---|---|
| `PUBLIC_API_URL` | `http://localhost:3001` | API 基础 URL |

---

## 11. 已知限制与技术债务

| ID | 类别 | 描述 | 优先级 |
|---|---|---|---|
| TD-01 | 架构 | DemoV1Layout.astro 600+ 行，职责过重，应拆分子组件 | P2 |
| TD-02 | 样式 | `global.css` 与 `design-tokens-v2.css` 存在重复 Token 定义 | P3 |
| TD-03 | 无障碍 | 搜索 combobox 缺少完整 ARIA pattern | P3 |
| TD-04 | 无障碍 | Tab 组件缺少 `aria-controls` 关联面板 ID | P3 |
| TD-05 | i18n | 首次加载可能出现英文→目标语言闪烁 (FOUC) | P3 |
| TD-06 | 测试 | 无单元测试/E2E 测试覆盖 | P2 |
| TD-07 | 状态 | Nanostores 在 Demo 模式下未实际使用（auth/notifications） | P4 |
| TD-08 | 路由 | Legacy 页面（dashboard.astro 等）与 DemoV1.1 页面并存 | P4 |
| TD-09 | 类型 | 部分 inline script 缺少类型注解（as HTMLElement 断言） | P4 |
| TD-10 | Chat | 模板系统 900+ 行 HTML 字符串，应拆分为独立模板文件 | P2 |

---

## 12. 演进路线

### Phase 1 (当前): Static Demo
- ✅ 全静态 Astro SSG
- ✅ Mock 数据驱动
- ✅ 完整 UI 交互验证

### Phase 2 (计划): API 集成
- 🔲 连接 Fastify 后端 (`PUBLIC_API_URL`)
- 🔲 Island `demo=false` 模式启用
- 🔲 认证流程 (auth store) 接入

### Phase 3 (计划): SSR 迁移
- 🔲 Astro `output: 'server'` 模式
- 🔲 服务端数据获取 (Astro.request)
- 🔲 中间件认证 (Astro middleware)

### Phase 4 (计划): 微前端
- 🔲 Module Federation / Astro Container API
- 🔲 独立部署各业务域页面
- 🔲 共享 Layout + Design Token 包
