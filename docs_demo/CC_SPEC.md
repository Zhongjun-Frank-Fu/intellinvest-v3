# CC SPEC — DemoV1.1 前端组件契约规范

> 最后更新: 2026-03-17
> 状态: v1.0
> 关联文档: [MODULE_SPEC](./MODULE_SPEC.md) · [TECH_SPEC](./TECH_SPEC.md) · [patterns](./patterns.md) · [CC-11 Intent Routing](../docs/cc/cc-chat-intent-routing.md) · [CC-13 Structured Output](../docs/cc/cc-chat-structured-output.md)

---

## 1. 概述

本文档定义 DemoV1.1 前端所有组件的 **接口契约（Props / Events / Slots）**、**交互流程**（C&C Flow）和 **跨组件通信协议**。

---

## 2. Layout 契约

### CC-F01: BaseLayout

```
Interface BaseLayout {
  Props:
    title?: string           // <title> 标签，默认 "IntelliInvest"
    description?: string     // <meta description>
  Slots:
    default                  // 页面主体
  Side Effects:
    - 注入 design-tokens-v2.css
    - 注入 Material Symbols + Inter 字体（preconnect）
    - 暗色主题初始化: localStorage['theme'] → html.classList
  Invariants:
    - 始终默认暗色模式
    - 字体轴约束: wght 300..700
}
```

### CC-F02: DemoV1Layout

```
Interface DemoV1Layout {
  Props:
    title?: string                                        // 页面标题（顶栏显示）
    activeTab: 'cabin' | 'chat' | 'conduct' | 'community' | 'settings'
    activeNav: string                                      // 侧边栏高亮项 ID
    hideSidebar?: boolean                                  // 隐藏侧边栏（未使用）
  Slots:
    default                                                // 页面主内容区
  Mounted Islands:
    Toast (client:idle)        → window.showToast()
    SidebarToggle (client:idle)
    ThemeToggle (client:idle)
  Global Scripts:
    setupDropdown(triggerId, panelId, options?)             // 通用下拉管理
    applyI18n(lang)                                        // 翻译应用
  Custom Events Emitted:
    'intellinvest:lang-change' { detail: { lang } }        // 语言切换
  Custom Events Listened:
    'intellinvest:lang-change'                             // 触发 applyI18n
  LocalStorage Keys Read:
    'theme'                    // 主题偏好
    'intellinvest-lang'        // 语言偏好
    'intellinvest_token'       // 认证令牌
  ARIA Contracts:
    - Skip navigation link: #main-content
    - Notification dropdown: aria-expanded + aria-controls
    - User menu dropdown: aria-expanded + aria-controls
    - Sidebar nav: aria-label="Main navigation" + aria-current="page"
    - Tab switcher: role="tablist" / role="tab"
}
```

---

## 3. Island 契约

### CC-F03: Toast

```
Interface Toast {
  Props: (none)
  Global API:
    window.showToast(message: string, type?: 'success'|'info'|'warning'|'error'): void
  Behavior:
    - 3000ms 自动消失
    - 支持手动关闭（×按钮）
    - 无数量上限（FIFO 自然过期）
    - 退出动画: toast-out 200ms ease-in (opacity + translateX)
  ARIA:
    - 容器: role="status", aria-live="polite", aria-label="Notifications"
    - 单条: role="alert"
    - 进度条: role="progressbar", aria-label="Auto-dismiss timer"
  Styling:
    - 固定定位: bottom-right, z-9990
    - 无 backdrop-filter（性能优化）
  Icon Map:
    success → check_circle (#10b981)
    info    → info (#1978e5)
    warning → warning (#f59e0b)
    error   → error (#ef4444)
}
```

### CC-F04: ThemeToggle

```
Interface ThemeToggle {
  Props: (none)
  Behavior:
    - 切换 html.classList 'dark'
    - 持久化到 localStorage['theme']
    - 图标旋转动画 400ms ease-in-out
  State:
    dark: boolean (初始值从 html.classList 读取)
}
```

### CC-F05: SidebarToggle

```
Interface SidebarToggle {
  Props: (none)
  DOM Dependencies:
    #app-sidebar          // 侧边栏元素
    #sidebar-overlay      // 遮罩层元素
  Behavior:
    - 切换侧边栏 translateX(-100% ↔ 0)
    - 切换遮罩 opacity(0 ↔ 0.5)
    - Escape 键关闭
    - 阻止 body scroll (overflow: hidden)
  Breakpoint:
    - 仅在 < lg (1024px) 可见
}
```

### CC-F06: TaskTracker

```
Interface TaskTracker {
  Props:
    showAll?: boolean       // 显示全部 vs 仅前 N 条
    demo?: boolean          // 使用 mock 数据
  Data Source:
    demo=true  → mockTasks (lib/mock-data)
    demo=false → api.tasks.daily (lib/api-client)
  State:
    tasks: DailyTask[]
    loading: boolean
    error: string | null
    exiting: Set<string>    // 退出动画中的任务 ID
  Actions:
    markDone(taskId)        // demo: 本地状态更新 / prod: api.tasks.complete()
    markSkip(taskId)        // demo: 本地状态更新 / prod: api.tasks.skip()
  Animations:
    退出: opacity(1→0) + translateX(0→20px) + maxHeight collapse (350ms)
    入场: fade-up 300ms ease-out
  ARIA:
    - 进度条: role="progressbar", aria-valuenow={progress%}, aria-valuemin=0, aria-valuemax=100
    - 进度标签: aria-label="Task progress: {completed} of {total} completed"
    - 按钮: aria-label='Mark "{task.title}" as done' / 'Skip "{task.title}"'
}
```

### CC-F07: ChatPanel

```
Interface ChatPanel {
  Props:
    demo?: boolean
  Data Source:
    demo=true  → mockChatMessages + hardcoded reply pool
    demo=false → api.chat.send()
  State:
    messages: ChatMessage[] { id, role, text, timestamp }
    input: string
    loading: boolean
  Behavior:
    - 表单 onSubmit 发送（input 回车触发）
    - 自动滚动到最新消息 (smooth scroll)
    - Demo 模式: 800ms 延迟 + 随机选择 4 条预设回复之一
    - Prod 模式: api.chat.send() → 追加 AI 回复
    - Loading 时禁用输入框 + 显示 "Thinking..."
  Error Handling:
    - ApiError 捕获 → 显示错误消息
}
```

### CC-F08: PortfolioChart

```
Interface PortfolioChart {
  Props:
    demo?: boolean
  Data Source:
    demo=true  → mockPortfolio + mockPositions
    demo=false → api.portfolio.list() → api.portfolio.positions()
  State:
    portfolios: Portfolio[]
    positions: Position[]
    loading: boolean
    error: string | null
  Renders:
    - 水平柱状图（持仓比例）
    - 未实现盈亏、总市值
    - 错误状态 + 重试按钮
}
```

### CC-F09: StrategyWorkspace

```
Interface StrategyWorkspace {
  Props:
    demo?: boolean
  Data Source:
    demo=true  → mockStrategies
    demo=false → api.strategies.list(page, pageSize)
  State:
    strategies: Strategy[]
    loading: boolean
    error: string | null
  Renders:
    - 3 列网格策略卡片
    - 状态徽章: draft(warning/amber) / active(accent/green) / paused(muted/gray) / archived(danger/red)
    - Skeleton 加载态
    - demo=true: 链接到 '#'（无导航）; demo=false: 链接到 /strategies/{id}
}
```

---

## 4. 静态组件契约

### CC-F10: AiRecommendation

```
Interface AiRecommendation {
  Props:
    page: 'dashboard'|'strategies'|'tasks'|'portfolio'|'reports'|
          'market'|'execution'|'activity'|'community'|'settings'
  Data:
    内置 10 页 × 2 条推荐 (title, description, icon, href)
  Renders:
    - 渐变背景区块
    - auto_awesome 图标 + "AI Insights" 标题
    - 推荐卡片网格（icon + title + description）
    - 每条链接指向对应 chat 页面
  i18n:
    - 40 个 data-i18n 键 (ai.rec.{page}.{n}.title/desc)
  Accessibility:
    - 非交互项移除 row-hover 类（避免假可交互暗示）
}
```

### CC-F11: EmptyState

```
Interface EmptyState {
  Props:
    icon: string              // Material Symbols 图标名
    title: string             // 主标题
    description: string       // 描述文字
    ctaText?: string          // CTA 按钮文字
    ctaHref?: string          // CTA 链接地址
  Renders:
    - 居中布局: icon (48px) → title (lg bold) → description (sm muted) → CTA link
}
```

---

## 5. 页面内联交互契约

### CC-F20: Settings 页面交互系统

```
Interface SettingsPage {
  子系统:
    1. Tab 切换 (7 tabs)
       - data-settings-tab="general|notifications|connections|orders|data|security|account"
       - 切换时 hidden/block + 按钮样式更新

    2. 自定义下拉 (7 个)
       - data-custom-select="pref-risk|pref-horizon|pref-language|..."
       - 属性: data-value (当前值), .select-label (显示文本)
       - 事件: click option → update value + label + localStorage
       - 特殊: pref-language 切换触发 intellinvest:lang-change

    3. 确认弹窗 (5 个危险操作)
       - showConfirmModal(title, desc, confirmText, type, onConfirm)
       - Type: danger (red, delete_forever) / warning (orange, warning) / primary (blue, lock)
       - 动画: modal-in 200ms / modal-out 150ms
       - 键盘: Escape 关闭, Tab 陷阱
       - 触发器:
         #delete-account-btn  → danger  → toast "Account scheduled for deletion"
         #deactivate-btn      → danger  → toast "Account deactivated"
         #change-password-btn → primary → toast "Password changed"
         #revoke-session-btn  → warning → toast "Sessions revoked"
         #reset-settings-btn  → warning → toast "Settings reset to defaults"

    4. Toggle 开关 (若干)
       - 点击切换 .active 类 + aria-checked 同步
       - 每次切换触发 showToast

    5. Profile 表单
       - 头像 Change → toast "Coming soon"
       - Save Changes → toast "Settings saved"

    6. 主题切换 (Light/Dark/System)
       - 点击按钮切换 html.classList + localStorage['theme']

    7. 键盘快捷键表
       - 纯静态展示
}
```

### CC-F21: Strategies 页面交互系统

```
Interface StrategiesPage {
  卡片展开/折叠:
    - 技术: CSS grid-template-rows (0fr ↔ 1fr) + opacity crossfade
    - 展开: 350ms ease-out, opacity 250ms delay 120ms
    - 折叠: opacity 180ms + grid 280ms delay 100ms
    - 键盘: role="button" tabindex="0", Enter/Space 触发
    - ARIA: aria-expanded + aria-hidden 同步

  Generate Strategy 按钮:
    - 点击跳转 /demov1.1-chat
}
```

### CC-F22: Conduct 页面交互系统

```
Interface ConductPage {
  卡片展开/折叠:
    - 同 CC-F21 技术方案（grid-template-rows）
    - 键盘: role="button" tabindex="0", Enter/Space

  审批/拒绝流程:
    - Approve 按钮 → 状态变 "Executed" + toast "Order approved"
    - Reject 按钮 → 状态变 "Rejected" + toast "Order rejected"
    - 动画: 按钮消失 + 状态徽章入场

  Checkbox:
    - aria-label="Select order"
}
```

### CC-F23: Community 页面交互系统

```
Interface CommunityPage {
  Tab 切换:
    - role="tablist" / role="tab" / aria-selected
    - Trending / Latest / Following

  帖子交互:
    - Like: toggle 心形 + 计数 ±1
    - Reply: 展开回复表单
    - Bookmark: toggle 收藏状态
    - Star Rating: 1-5 星评分 + toast
    - Follow/Unfollow: toggle 按钮文案
}
```

### CC-F24: Chat Hub 交互系统

```
Interface ChatHubPage {
  消息发送:
    - Textarea: Enter 发送, Shift+Enter 换行
    - 自动高度调整 (scrollHeight)
    - Send 按钮: 空输入时 opacity-50 + cursor-not-allowed

  AI 模板系统 (20 个):
    基础模板 (5): analyze-stock, analyze-news, earnings-analysis, sector-analysis, momentum-scan
    专业图表 (6): chart-candlestick, chart-ohlc, chart-renko, chart-heikin-ashi, chart-footprint, chart-kagi
    其他 (9): 基于关键词匹配

  关键词检测:
    - 专业图表关键词优先级 > 通用 chart
    - 支持中英文: candlestick/k线, ohlc/柱状图, renko/砖型, heikin/平均k, footprint/足迹, kagi/卡吉

  惰性初始化:
    - _chatTemplates ??= { ... } — 首次发消息前不解析模板

  建议提示按钮:
    - 11 个按钮，点击填充 textarea + 自动发送

  ARIA:
    - 消息区: aria-live="polite"
    - 按钮: aria-label

  动画:
    - 消息入场: msg-enter (translateY + opacity)
    - 滚动: scroll-behavior: smooth
}
```

---

## 6. 跨组件通信协议

### 6.1 全局事件总线

| 事件名 | 载荷 | 发送方 | 接收方 |
|---|---|---|---|
| `intellinvest:lang-change` | `{ detail: { lang: 'en'\|'zh'\|'es' } }` | Settings 自定义下拉 | DemoV1Layout i18n 引擎 |

### 6.2 全局函数调用

| 函数 | 签名 | 挂载方 | 调用方 |
|---|---|---|---|
| `window.showToast` | `(message: string, type?: ToastType) => void` | Toast island | 所有页面 inline script |
| `window.__applyI18n__` | `(lang: string) => void` | DemoV1Layout | Settings 语言切换 |
| `window.__I18N_DICT__` | `Record<string, Record<string, string>>` | /api/i18n.js | DemoV1Layout applyI18n |
| `window.__t__` | `(key: string) => string` | DemoV1Layout | 搜索面板 runtime 翻译 |

### 6.3 LocalStorage 契约

| Key | 类型 | 读取方 | 写入方 |
|---|---|---|---|
| `theme` | `'dark' \| 'light'` | BaseLayout, ThemeToggle, Settings | ThemeToggle, Settings |
| `intellinvest-lang` | `'en' \| 'zh' \| 'es'` | DemoV1Layout | Settings |
| `intellinvest_token` | `string` | api-client, auth store | auth store |
| `pref-risk` | `string` | Settings | Settings 自定义下拉 |
| `pref-horizon` | `string` | Settings | Settings 自定义下拉 |
| `pref-approval` | `string` | Settings | Settings 自定义下拉 |
| `pref-order` | `string` | Settings | Settings 自定义下拉 |

### 6.4 DOM 选择器契约

| 选择器 | 用途 | 管理方 |
|---|---|---|
| `#app-sidebar` | 侧边栏容器 | DemoV1Layout ↔ SidebarToggle |
| `#sidebar-overlay` | 遮罩层 | DemoV1Layout ↔ SidebarToggle |
| `#main-content` | 主内容区（Skip link 目标） | DemoV1Layout |
| `#confirm-modal` | 确认弹窗 | Settings 页面 |
| `[data-custom-select]` | 自定义下拉容器 | Settings 页面 |
| `[data-i18n]` | i18n 翻译目标 | DemoV1Layout applyI18n |
| `[data-i18n-placeholder]` | i18n placeholder 翻译 | DemoV1Layout applyI18n |
| `[data-i18n-aria]` | i18n aria-label 翻译 | DemoV1Layout applyI18n |

---

## 7. API 调用契约

### 7.1 请求格式

```typescript
// 通用 fetch wrapper
async function request<T>(path: string, init?: RequestInit): Promise<T>

// Headers
{
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${localStorage['intellinvest_token']}`  // 如存在
}
```

### 7.2 响应信封

```typescript
interface APIEnvelope<T> {
  success: boolean
  data: T
  meta: {
    trace_id: string
    timestamp: string
    pagination?: {
      page: number
      page_size: number
      total: number
      has_next: boolean
    }
  }
}
```

### 7.3 错误处理

```typescript
class ApiError extends Error {
  constructor(
    public status: number,     // HTTP status
    public code: string,       // 业务错误码 (UPPER_SNAKE_CASE)
    message: string
  )
}

// 使用方:
try {
  const data = await api.tasks.complete(id)
} catch (e) {
  if (e instanceof ApiError) {
    showToast(e.message, 'error')
  }
}
```

---

## 8. i18n 翻译契约

### 8.1 属性协议

| HTML 属性 | 替换目标 | 示例 |
|---|---|---|
| `data-i18n="key"` | `element.textContent` | `<span data-i18n="nav.dashboard">Dashboard</span>` |
| `data-i18n-placeholder="key"` | `element.placeholder` | `<input data-i18n-placeholder="header.search">` |
| `data-i18n-aria="key"` | `element.setAttribute('aria-label', ...)` | `<button data-i18n-aria="common.close">` |

### 8.2 键命名规范

```
{scope}.{section}.{item}

示例:
  nav.dashboard            // 导航 → Dashboard
  settings.nav.general     // 设置页 → 导航 → 通用
  ai.rec.portfolio.1.title // AI 推荐 → 投资组合 → 第1条 → 标题
  toast.settings_saved     // Toast → 设置已保存
  chat.template.kline      // Chat → 模板 → K线
```

### 8.3 运行时加载流程

```
1. BaseLayout 渲染 HTML（英文默认值）
2. <script src="/api/i18n.js"> 加载翻译词典 → window.__I18N_DICT__
3. DOMContentLoaded → 读取 localStorage['intellinvest-lang']
4. applyI18n(lang) → 遍历 [data-i18n*] 属性并替换
5. 用户切换语言 → dispatch 'intellinvest:lang-change' → applyI18n(newLang)
```

---

## 9. 无障碍契约

### 9.1 ARIA 模式

| 模式 | 适用组件 | 实现 |
|---|---|---|
| Dropdown | 通知、用户菜单、搜索 | `aria-expanded` + `aria-controls` + Escape |
| Tablist | 顶部 Tab、Community Tab、Settings Tab | `role="tablist/tab"` + `aria-selected` |
| Progressbar | TaskTracker、Toast | `role="progressbar"` + `aria-valuenow/min/max` |
| Dialog | Settings 确认弹窗 | `role="dialog"` + `aria-modal="true"` |
| Button | 可展开卡片 | `role="button"` + `tabindex="0"` + Enter/Space |
| Switch | Settings Toggle | `role="switch"` + `aria-checked` |
| Navigation | 侧边栏 | `aria-label="Main navigation"` + `aria-current="page"` |
| Live Region | Chat 消息区 | `aria-live="polite"` |
| Alert | Toast 单条 | `role="alert"` |

### 9.2 Focus 管理

| 场景 | 行为 |
|---|---|
| Dropdown 打开 | 焦点移入面板 |
| Dropdown 关闭 (Escape) | 焦点返回触发按钮 |
| Modal 打开 | 焦点移至确认按钮 |
| Modal 关闭 | 焦点返回触发按钮 |
| Skip Link | 焦点跳至 #main-content |

### 9.3 Keyboard 支持

| 按键 | 上下文 | 行为 |
|---|---|---|
| Enter / Space | `role="button"` 卡片 | 展开/折叠 |
| Escape | Dropdown / Modal | 关闭 |
| Tab | Modal 内 | 焦点陷阱（Cancel ↔ Confirm） |
| Enter | Chat textarea | 发送消息 |
| Shift + Enter | Chat textarea | 换行 |

---

## 10. 动画契约

### 10.1 CSS 动画规范

| 名称 | 时长 | 缓动 | 技术 | 触发条件 |
|---|---|---|---|---|
| `progress-bar` | 600ms | `cubic-bezier(0.4,0,0.2,1)` | `scaleX` (GPU) | 页面加载 |
| `card-lift` | 200ms | ease | `translateY + box-shadow` | hover |
| `btn-press` | 100ms | ease | `scale(0.97)` | active |
| `donut-spin` | 800ms | `cubic-bezier(0.4,0,0.2,1)` | `rotate` | `.donut-animate` 类添加 |
| `fade-up` | 300ms | ease-out | `translateY + opacity` | 元素入场 |
| `msg-enter` | 300ms | ease-out | `translateY(12px) + opacity` | 新消息 |
| `select-panel-in` | 150ms | ease-out | `translateY(-4px) + scale(0.98)` | 下拉打开 |
| `select-panel-out` | 120ms | ease-in | `translateY(-4px) + scale(0.98)` | 下拉关闭 |
| `modal-in` | 200ms | ease-out | `translateY(16px) + scale(0.95)` | 弹窗打开 |
| `modal-out` | 150ms | ease-in | `translateY(16px) + scale(0.95)` | 弹窗关闭 |
| Grid expand | 350ms | ease-out | `grid-template-rows(0fr→1fr)` | 卡片展开 |
| Grid collapse | 280ms | ease-in + 100ms delay | `grid-template-rows(1fr→0fr)` | 卡片折叠 |

### 10.2 GPU 合成清单

以下动画属性仅使用 GPU 合成层（避免 layout/paint）：

| 属性 | 替代的旧属性 | 使用位置 |
|---|---|---|
| `transform: scaleX()` | `width` | progress-bar, link-slide |
| `box-shadow` | `border-color` | border-glow focus |
| `transform: translateY/X()` | `top/left/margin` | card-lift, 消息入场, 退出动画 |
| `opacity` | `visibility` | 展开/折叠 crossfade |

### 10.3 will-change 策略

```css
/* 仅在交互状态提升 GPU 层，减少常驻 GPU 内存 */
.card-lift:hover,
.btn-press:active,
[role="button"]:focus-visible {
  will-change: transform;
}
```
