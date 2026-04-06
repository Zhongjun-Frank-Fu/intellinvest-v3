# IntelliInvest v3 — Accessibility Baseline (WCAG 2.1 AA)

> **关联文档**: [M-01 §11 Quality Constraints](../modules/module-web-experience.md) · [QAR §QA-09](../quality/QUALITY_ATTRIBUTE_REQUIREMENTS.md) · [PERFORMANCE_VERIFICATION.md](../quality/PERFORMANCE_VERIFICATION.md)

## 1. Compliance Target

**WCAG 2.1 Level AA** — All production pages must meet this baseline before public launch.
Lighthouse Accessibility score target: **≥ 0.90**

---

## 2. Keyboard Navigation

### 2.1 Tab Order

| 区域 | Tab 顺序 | 说明 |
|------|----------|------|
| Skip Link | 1 | "Skip to main content" (首个 focusable 元素) |
| Sidebar Nav | 2-9 | Dashboard → Goals → Strategy → Tasks → Portfolio → Reports → Market |
| Header Tabs | 10-13 | Overview → Chat → Execution → Community |
| Header Actions | 14-16 | Search → Theme → Notifications |
| Main Content | 17+ | 页面内容按 DOM 顺序 |
| SmartDock | Last | 浮动面板（Escape 关闭） |

### 2.2 Focus Management

| 场景 | 行为 |
|------|------|
| 页面导航 | Focus 移至 `<main>` 或页面标题 |
| Modal 打开 | Focus trap 在 modal 内；Escape 关闭 |
| Modal 关闭 | Focus 返回触发元素 |
| Toast 出现 | `role="alert"` + `aria-live="polite"` |
| 表单提交 | Focus 移至成功/错误消息 |
| Dropdown 打开 | Focus 到第一个选项；Arrow keys 导航 |

### 2.3 Keyboard Shortcuts

| 快捷键 | 行为 |
|--------|------|
| `Ctrl+K` | 打开搜索框 |
| `Escape` | 关闭 modal / dropdown / SmartDock |
| `Enter` | 确认当前选项 |
| `Space` | Toggle checkbox / button |
| `Arrow Up/Down` | Dropdown / list 导航 |

---

## 3. ARIA Attributes Guide

### 3.1 必须使用 ARIA 的场景

| 组件 | ARIA 属性 | 示例 |
|------|-----------|------|
| 导航侧栏 | `role="navigation"`, `aria-label="Main navigation"` | `<nav aria-label="Main navigation">` |
| Tab 切换 | `role="tablist"`, `role="tab"`, `aria-selected` | Header tabs |
| Modal 对话框 | `role="dialog"`, `aria-modal="true"`, `aria-labelledby` | CloneDialog, PublishDialog |
| Toast 通知 | `role="alert"`, `aria-live="polite"` | Toast.tsx |
| 加载状态 | `aria-busy="true"`, `aria-live="polite"` | Skeleton components |
| 可展开面板 | `aria-expanded`, `aria-controls` | SmartDock, Notification dropdown |
| 图标按钮 | `aria-label` | `<button aria-label="Close">` |
| 表单字段 | `aria-describedby` (error), `aria-invalid` | FormField.tsx |
| 进度条 | `role="progressbar"`, `aria-valuenow`, `aria-valuemin/max` | Onboarding, Task progress |
| 数据表格 | `role="table"`, `aria-sort` | HoldingsTable |

### 3.2 禁止使用 ARIA 的场景

- 原生 HTML 元素已有语义时（`<button>` 不需要 `role="button"`）
- 装饰性图标（使用 `aria-hidden="true"`）
- 冗余 label（`<label for="x">` 已经关联时不需要 `aria-label`）

---

## 4. Color & Contrast

### 4.1 对比度要求

| 元素 | 最小对比度 | 当前状态 |
|------|-----------|----------|
| 正文文字 vs 背景 | 4.5:1 | 待验证 |
| 大字标题 vs 背景 | 3:1 | 待验证 |
| UI 组件边框 | 3:1 | 待验证 |
| 禁用状态文字 | 不要求（但需有其他视觉区分） | — |
| 图表颜色 | 区分度 ≥ 3:1（相邻色块） | 待验证 |

### 4.2 颜色不作为唯一信息载体

| 场景 | 除颜色外的区分方式 |
|------|-------------------|
| 涨/跌 | 颜色 + ↑/↓ 箭头 + 正负号 |
| 状态标签 | 颜色 + 文字标签 |
| 错误字段 | 红色边框 + 错误图标 + 文字描述 |
| 图表数据 | 颜色 + 图案/形状 + tooltip |

---

## 5. Screen Reader Support

### 5.1 测试工具

| 平台 | Screen Reader | 优先级 |
|------|--------------|--------|
| Windows | NVDA (免费) | P0 |
| macOS | VoiceOver | P1 |
| Mobile | TalkBack (Android) / VoiceOver (iOS) | P2 |

### 5.2 关键流程测试清单

- [ ] 登录/注册流程
- [ ] 创建投资目标
- [ ] 查看投资组合
- [ ] AI 对话（streaming 文本播报）
- [ ] 任务完成/跳过
- [ ] 导航切换
- [ ] 通知查看

---

## 6. Images & Icons

| 类型 | 要求 |
|------|------|
| Material Symbols 图标 | `aria-hidden="true"`（装饰性）或 `aria-label`（功能性） |
| 图表 SVG | `role="img"` + `aria-label="图表描述"` |
| 用户头像 | `alt="用户名"` |
| 品牌 Logo | `alt="IntelliInvest"` |

---

## 7. Motion & Animation

| 要求 | 实现 |
|------|------|
| `prefers-reduced-motion` | 所有 CSS transition/animation 需响应此媒体查询 |
| Auto-play 限制 | 无自动播放动画超过 5 秒 |
| 闪烁频率 | 不超过 3 次/秒 |

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## 8. Verification Checklist

在每次发布前，使用以下工具验证：

| 工具 | 用途 | 集成方式 |
|------|------|----------|
| axe-core | 自动 A11Y 检测 | Playwright E2E 测试 |
| Lighthouse | A11Y 评分 | CI pipeline |
| WAVE | 手动页面检查 | 开发者手动 |
| Color Contrast Analyzer | 对比度验证 | 开发者手动 |
