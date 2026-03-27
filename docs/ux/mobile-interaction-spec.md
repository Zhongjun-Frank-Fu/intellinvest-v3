# IntelliInvest v3 — Mobile Interaction Specification

> **关联文档**: [M-01 §11 Quality Constraints](../modules/module-web-experience.md) · [.impeccable.md](../../.impeccable.md) · [design-tokens-v2.css](../../apps/web/src/styles/design-tokens-v2.css)

## 1. Device Targets

| 类别 | 宽度 | Tailwind 前缀 | 优先级 |
|------|------|---------------|--------|
| Mobile | 375px — 767px | default (mobile-first) | P0 |
| Tablet | 768px — 1023px | `md:` | P1 |
| Desktop | 1024px — 1279px | `lg:` | P0 |
| Wide Desktop | 1280px+ | `xl:` | P2 |

---

## 2. Layout Adaptations

### 2.1 Sidebar

| 设备 | 行为 |
|------|------|
| Desktop (lg+) | 固定侧栏 w-64，始终可见 |
| Tablet (md) | 可折叠侧栏，默认展开 |
| Mobile (<md) | 隐藏侧栏，汉堡按钮触发 overlay |

```
Mobile:  [☰ Header ──────────────]     Tablet:  [Sidebar│ Content ───────]
         [Content ────────────────]     Desktop: [Sidebar │ Content ──────────]
         [SmartDock FAB ─────── ●]
```

### 2.2 Header Tabs

| 设备 | 行为 |
|------|------|
| Desktop | 水平 tab bar (Overview, Chat, Execution, Community) |
| Mobile | 水平滚动 tab bar，当前 tab 居中 |

### 2.3 Content Layout

| 页面类型 | Desktop | Mobile |
|----------|---------|--------|
| 主 + 侧栏 | `flex-row` (main + aside w-80) | `flex-col` (main → aside 堆叠) |
| Grid 卡片 | `grid-cols-4` | `grid-cols-1` 或 `grid-cols-2` |
| 数据表格 | 完整列 | 水平滚动 + 固定首列 |
| 图表 | 完整宽度 | 完整宽度 + 简化 tooltip |

---

## 3. Touch Targets

| 元素 | 最小尺寸 | 间距 |
|------|----------|------|
| 按钮 | 44 × 44 px | 8px 间距 |
| 链接（行内） | 44px 高度（含 padding） | — |
| 图标按钮 | 44 × 44 px | 8px 间距 |
| 列表项 | 全宽 × 48px 高 | — |
| Checkbox / Radio | 44 × 44 px 热区 | — |
| Tab 切换 | 44px 高 × auto 宽 | 4px 间距 |

---

## 4. Gesture Support

| 手势 | 应用场景 | 行为 |
|------|----------|------|
| Tap | 所有交互元素 | 触发 click |
| Long Press | 任务卡片、持仓行 | 展开上下文菜单（计划中） |
| Swipe Left | 任务列表项 | 快速跳过任务（计划中） |
| Swipe Right | 任务列表项 | 快速完成任务（计划中） |
| Pull to Refresh | 市场数据、任务列表 | 刷新当前数据（计划中） |
| Pinch to Zoom | 图表 | 缩放 K 线图（计划中） |
| Swipe Down | SmartDock (展开) | 关闭面板 |

> 当前版本仅实现 Tap。其他手势标记为"计划中"，将在 M3 移动端优化中实现。

---

## 5. Mobile-Specific Components

### 5.1 SmartDock (Mobile)

| 属性 | Desktop | Mobile |
|------|---------|--------|
| 位置 | 右下角浮动面板 | 底部 FAB 按钮 (56×56px) |
| 展开 | 点击展开面板 | 点击弹出 bottom sheet |
| 关闭 | 点击外部 / Escape | 向下滑动 / 点击外部 |
| 内容 | 完整任务清单 + 审批 | 简化：今日任务 top 3 |

### 5.2 Chat (Mobile)

| 属性 | Desktop | Mobile |
|------|---------|--------|
| 布局 | 侧栏会话列表 + 主聊天区 | 全屏聊天，会话列表隐藏 |
| 输入 | 底部固定输入框 | 底部固定 + 键盘弹起自适应 |
| Card 渲染 | 标准宽度 | 全宽，简化表格为堆叠列表 |

### 5.3 Charts (Mobile)

| 属性 | Desktop | Mobile |
|------|---------|--------|
| Tooltip | Hover 显示 | Tap 显示，tap elsewhere 隐藏 |
| Legend | 图表下方 | 可折叠 legend |
| 交互 | Hover crosshair | Tap + hold crosshair |

---

## 6. Form Patterns (Mobile)

| 元素 | 桌面行为 | 移动端行为 |
|------|----------|-----------|
| Select | Custom dropdown | Native `<select>` (iOS/Android picker) |
| Date Picker | Custom calendar | Native `<input type="date">` |
| Number Input | `<input type="text">` | `<input type="text" inputmode="decimal">` |
| Multi-step Form | Side-by-side panels | 全屏步骤 + 顶部进度条 |
| Error Message | 字段下方 inline | 字段下方 inline + 滚动到首个错误 |

---

## 7. Performance Targets (Mobile)

| 指标 | 目标 | 测量工具 |
|------|------|----------|
| LCP | < 2.5s (4G) | Lighthouse mobile |
| FID | < 100ms | Lighthouse mobile |
| CLS | < 0.1 | Lighthouse mobile |
| TTI | < 5s (4G) | Lighthouse mobile |
| Bundle (per island) | < 50KB gzipped | Build stats |

---

## 8. Testing Strategy

| 设备 | 分辨率 | 测试方式 |
|------|--------|----------|
| iPhone 14 | 390 × 844 | Playwright `--device="iPhone 14"` |
| iPhone SE | 375 × 667 | Playwright `--device="iPhone SE"` |
| iPad | 768 × 1024 | Playwright `--device="iPad"` |
| Pixel 5 | 393 × 851 | Playwright `--device="Pixel 5"` |
| Galaxy S20 | 360 × 800 | Chrome DevTools |
