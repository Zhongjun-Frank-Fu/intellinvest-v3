# IntelliInvest v3 — Motion Design Guide

> **关联文档**: [design-tokens-v2.css](../../apps/web/src/styles/design-tokens-v2.css) · [VIEW_TRANSITIONS_SCRIPT_GUIDE.md](../VIEW_TRANSITIONS_SCRIPT_GUIDE.md) · [.impeccable.md](../../.impeccable.md)

## 1. Design Principles

1. **Purpose over decoration** — 动效服务于信息传递，不做纯装饰
2. **Calm authority** — 与品牌调性一致，动效应优雅克制，非花哨
3. **Performance first** — 仅动画 `transform` 和 `opacity`（GPU 加速），避免 `width/height/top/left`
4. **Respect user preference** — 始终检查 `prefers-reduced-motion`

---

## 2. Timing Tokens

| Token | 值 | 用途 |
|-------|-----|------|
| `--transition-fast` | 150ms | 微交互：hover, focus, toggle |
| `--transition-base` | 200ms | 标准过渡：card expand, dropdown |
| `--transition-slow` | 300ms | 页面级：modal enter, page transition |
| `--ease-default` | `cubic-bezier(0.4, 0, 0.2, 1)` | 标准缓动 |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | 弹性效果（按钮按压） |

---

## 3. Micro-Interactions

### 3.1 Button Press

```css
.btn-press {
  transition: transform var(--transition-fast) var(--ease-spring);
}
.btn-press:active {
  transform: scale(0.97);
}
```

### 3.2 Card Hover

```css
.card-interactive {
  transition: border-color var(--transition-base), box-shadow var(--transition-base);
}
.card-interactive:hover {
  border-color: var(--color-border-hover);
  box-shadow: 0 4px 12px rgba(0,0,0,0.08);
}
```

### 3.3 Card Lift (CTA cards)

```css
.card-lift:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0,0,0,0.12);
}
```

---

## 4. Page Transitions

### 4.1 Astro View Transitions

使用 Astro `<ViewTransitions />` 实现页面间过渡：

```astro
<!-- BaseLayout.astro -->
<ViewTransitions />
```

默认行为：crossfade (200ms)

### 4.2 Page Enter Animation

```css
.page-enter {
  animation: pageEnter var(--transition-slow) var(--ease-default);
}
@keyframes pageEnter {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
```

---

## 5. Component Animations

### 5.1 Modal / Dialog

| 阶段 | 动画 | 时长 |
|------|------|------|
| Enter | `opacity: 0→1` + `scale(0.95)→(1)` | 200ms |
| Backdrop | `opacity: 0→0.5` | 150ms |
| Exit | `opacity: 1→0` + `scale(1)→(0.95)` | 150ms |

### 5.2 Dropdown / Popover

| 阶段 | 动画 | 时长 |
|------|------|------|
| Open | `opacity: 0→1` + `translateY(-4px)→(0)` | 150ms |
| Close | `opacity: 1→0` + `translateY(0)→(-4px)` | 100ms |

### 5.3 Toast Notification

| 阶段 | 动画 | 时长 |
|------|------|------|
| Enter | `translateX(100%)→(0)` | 300ms ease-out |
| Exit | `translateX(0)→(100%)` | 200ms ease-in |
| Auto-dismiss | 5s 后触发 exit | — |

### 5.4 Skeleton Shimmer

```css
.skeleton {
  background: linear-gradient(90deg, var(--color-surface) 25%, var(--color-surface-inset) 50%, var(--color-surface) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}
@keyframes shimmer {
  0%   { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

### 5.5 Task Completion

```css
/* 任务完成时的退出动画 */
.task-exit {
  animation: taskExit 350ms var(--ease-default) forwards;
}
@keyframes taskExit {
  to {
    opacity: 0;
    transform: translateX(20px);
    height: 0;
    margin: 0;
    padding: 0;
  }
}
```

---

## 6. AI Streaming Animation

### 6.1 Text Streaming

AI 回复逐字出现，无需额外动画 — 流式文本自然呈现即可。

### 6.2 Card Rendering

AI 返回 `card_data` 时：
1. 文字流停止
2. Card 以 `page-enter` 动画（fade + slide up）出现
3. Card 内数据即时填充（不做逐字段动画）

### 6.3 Generation Progress

多步骤 AI 生成（策略→战术→任务）：

```
[✓ Analyzing goals    ] → [✓ Generating strategy ] → [◉ Creating tactics...] → [○ Generating tasks ]
```

每步完成时：check mark fade-in (150ms) + 下一步 pulse 开始

---

## 7. Scroll-Triggered Animations

使用 `IntersectionObserver` 实现懒加载动画（已在 MarketDashboard 中使用）：

```typescript
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { threshold: 0.08 },
    );
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return { ref, visible };
}
```

规则：
- `threshold: 0.08`（元素 8% 可见时触发）
- 只触发一次（`obs.disconnect()`）
- 延迟递增：列表中第 N 个元素延迟 `N * 50ms`

---

## 8. Reduced Motion

所有动画必须响应用户偏好：

```css
@media (prefers-reduced-motion: reduce) {
  .page-enter, .task-exit, .skeleton, .card-lift, .btn-press {
    animation: none !important;
    transition: none !important;
  }
}
```

---

## 9. 不应使用动效的场景

| 场景 | 原因 |
|------|------|
| 数据表格行 | 数据密集，动效分散注意力 |
| 错误消息 | 需立即可见，不应延迟 |
| 金融数据更新 | 实时数据频繁变化，闪烁会造成焦虑 |
| 表单验证反馈 | 需即时响应 |
