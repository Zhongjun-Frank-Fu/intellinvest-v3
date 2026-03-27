# 共享 UI 模式与约定

> 最后更新: 2026-03-15

---

## 1. 设计 Token 使用约定

所有页面使用 CSS 自定义属性，**不硬编码颜色值**。

### 常用 Token

| Token | 用途 | Dark | Light |
|---|---|---|---|
| `--color-bg` | 页面背景 | #0a0e17 | #f8fafc |
| `--color-surface` | 卡片/面板表面 | #111827 | #ffffff |
| `--color-surface-alt` | 输入框/侧边栏背景 | #0d1321 | #f1f5f9 |
| `--color-surface-inset` | 内嵌区域 | #1a2332 | #f1f5f9 |
| `--color-heading` | 标题文字 | #ffffff | #1e293b |
| `--color-text` | 正文文字 | #cbd5e1 | #475569 |
| `--color-text-muted` | 次要文字 | #64748b | #94a3b8 |
| `--color-primary` | 主色（品牌蓝） | #6366f1 | #4f46e5 |
| `--color-accent` | 强调色（绿） | #10b981 | #059669 |
| `--color-warning` | 警告（黄） | #f59e0b | #d97706 |
| `--color-danger` | 危险（红） | #ef4444 | #dc2626 |
| `--color-border` | 边框 | #1e293b | #e2e8f0 |

### 颜色语义规则

| 场景 | Token |
|---|---|
| 正向指标（+收益, ✅通过, 完成） | `--color-accent` |
| 负向指标（-亏损, ❌失败, 危险） | `--color-danger` |
| 警告/注意 | `--color-warning` |
| AI 内容/品牌 | `--color-primary` |
| 辅助标签 | `--color-secondary` |

---

## 2. 按钮交互模式

### 三种按钮类型

| Type | Style | 使用场景 |
|---|---|---|
| Primary | `bg-primary text-white btn-press btn-glow` | 核心 CTA（Confirm, Apply, Activate） |
| Secondary | `bg-surface-raised border text-heading btn-press` | 次要操作（Export, Cancel, View Details） |
| Ghost | `text-muted hover:text-heading hover:bg-surface btn-press` | 图标按钮（Share, Close, More） |

### 按钮反馈方式

| 目标页面存在 | 行为 |
|---|---|
| ✅ 有对应页面 | `href="/demov1.1-xxx"` 直接导航 |
| ❌ 无对应页面 | `onclick="window.showToast('...', 'info')"` toast 反馈 |
| ⚙️ 功能性操作 | `onclick="window.showToast('...', 'success')"` 操作确认 toast |

---

## 3. Chat 消息渲染模式

### User Message Bubble

```html
<div class="flex items-start gap-4 max-w-4xl mx-auto msg-enter">
  <!-- Avatar: gradient circle with initials -->
  <div class="w-10 h-10 rounded-full bg-gradient-to-br
    from-[var(--color-primary)] to-[var(--color-secondary)]
    flex items-center justify-center shrink-0
    text-white font-bold text-xs shadow-sm">DU</div>
  <!-- Bubble -->
  <div class="bg-[var(--color-surface)] p-4 rounded-xl rounded-tl-none
    border border-[var(--color-border)] shadow-sm max-w-2xl">
    <p class="text-sm leading-relaxed">...</p>
    <span class="text-[10px] text-muted mt-2 block">5:00 PM</span>
  </div>
</div>
```

### AI Response Container

```html
<div class="flex items-start gap-4 max-w-4xl mx-auto msg-enter">
  <!-- Avatar: solid primary with icon -->
  <div class="w-10 h-10 rounded-full bg-[var(--color-primary)]
    flex items-center justify-center shrink-0 text-white
    shadow-lg shadow-[var(--color-primary)]/20">
    <span class="material-symbols-outlined">auto_awesome</span>
  </div>
  <!-- Content stack -->
  <div class="flex-1 space-y-4">
    <!-- Card 1: main response -->
    <div class="bg-surface p-5 rounded-xl rounded-tl-none border shadow-sm max-w-2xl">
      <!-- Sub-header: icon + category label (10px uppercase tracking-widest) -->
      <!-- Content blocks... -->
      <!-- Action buttons -->
      <!-- Timestamp + engine version -->
    </div>
    <!-- Card 2: AI Analysis (optional) -->
    <div class="bg-surface p-4 rounded-xl border shadow-sm max-w-2xl">
      <span class="material-symbols-outlined text-primary">psychology</span>
      <!-- Analysis text -->
    </div>
  </div>
</div>
```

---

## 4. 响应卡片子组件模式

### KPI 行 (Metric Row)

```html
<div class="grid grid-cols-{N} gap-3">
  <div class="bg-surface-inset rounded-lg p-3 text-center border">
    <p class="text-[10px] text-muted uppercase">Label</p>
    <p class="text-lg font-bold text-{color}">Value</p>
    <p class="text-[10px] text-{color}">vs comparison</p>
  </div>
  <!-- repeat -->
</div>
```

### 表格 (Data Table)

```html
<div class="overflow-x-auto rounded-lg border">
  <table class="w-full text-xs">
    <thead class="bg-surface-inset">
      <tr>
        <th class="px-3 py-2 text-left font-semibold text-muted uppercase text-[10px]">
          Column
        </th>
      </tr>
    </thead>
    <tbody class="divide-y divide-border">
      <tr class="hover:bg-surface-inset/50">
        <td class="px-3 py-2.5">...</td>
      </tr>
    </tbody>
  </table>
</div>
```

### 警告/提醒卡 (Alert Card)

```html
<div class="p-3 rounded-lg bg-{color}/5 border border-{color}/20">
  <p class="text-[10px] font-bold text-{color} uppercase mb-2 flex items-center gap-1">
    <span class="material-symbols-outlined text-xs">icon</span>
    Title
  </p>
  <div class="space-y-1.5">
    <!-- items with icon + text -->
  </div>
</div>
```

### Progress Bar

```html
<div class="flex-1 h-2 bg-surface-inset rounded-full overflow-hidden">
  <div class="h-full bg-accent rounded-full transition-all duration-500"
    style={`width: ${percent}%`}></div>
</div>
```

### SVG Gauge / Ring Chart

```html
<svg viewBox="0 0 36 36" class="w-20 h-20 -rotate-90">
  <circle cx="18" cy="18" r="15.5" fill="none"
    stroke="var(--color-surface-inset)" stroke-width="3" />
  <circle cx="18" cy="18" r="15.5" fill="none"
    stroke="var(--color-accent)" stroke-width="3"
    stroke-dasharray="{value} {100-value}"
    stroke-linecap="round" />
</svg>
<!-- Centered label overlay -->
```

---

## 5. 排版约定

| Element | Size | Weight | Color |
|---|---|---|---|
| 页面标题 | `text-xl` | `font-bold` | `--color-heading` |
| 卡片标题 | `text-sm` | `font-semibold` | `--color-heading` |
| 子标题/标签 | `text-[10px]` | `font-bold uppercase tracking-widest` | `--color-secondary` or muted |
| 正文 | `text-sm` or `text-xs` | normal | `--color-text` |
| 辅助文字 | `text-[10px]` | normal | `--color-text-muted` |
| 时间戳 | `text-[10px]` | normal | `--color-text-muted` |
| Badge | `text-[10px]` | `font-bold px-2 py-0.5 rounded-full uppercase` | varies |

---

## 6. 响应式断点

| Breakpoint | Behavior |
|---|---|
| `lg:` (1024px+) | Sidebar 显示, 全宽内容 |
| `max-lg:` (<1024px) | Sidebar 隐藏, 汉堡菜单触发 |
| Grid: `grid-cols-2 sm:grid-cols-3` | 卡片网格自适应 |
| Chat: `max-w-4xl mx-auto` | 消息居中对齐 |

---

## 7. 动画约定

| Animation | Class | Usage |
|---|---|---|
| 按钮按压 | `.btn-press` → `active:scale-95` | 所有按钮 |
| 按钮发光 | `.btn-glow` | Primary CTA |
| 消息入场 | `.msg-enter` | Chat 消息气泡 |
| Toast 入场 | `@keyframes toast-in` | Toast 组件 |
| 进度条过渡 | `transition-all duration-500` | Progress bars |
| 卡片 hover | `transition-all duration-200` | 可交互卡片 |

---

## 8. ChatAction 按钮协议 (CC-13 §8-9)

> 来源: CC-05 §8.2 ChatAction schema + CC-13 §9 Button Protocol

### ChatAction 类型注册

| action_type | 允许域 | 用途 |
|---|---|---|
| `strategy_generate` | D1, D2(跨域), D3(跨域) | 生成新策略 |
| `strategy_revise` | D1, D2(跨域), D4(跨域) | 修改现有策略 |
| `goal_create` | D1 | 创建投资目标 |
| `trade_propose` | D1, D4(跨域) | 提议交易（需确认） |
| `task_modify` | D1 | 修改任务 |
| `navigate` | 全域 | 页面导航 |

### 按钮 Severity 样式

```html
<!-- severity: info — 默认蓝色 -->
<button class="bg-[var(--color-primary)] text-white ...">
  <span class="material-symbols-outlined text-sm">icon</span> Label
</button>

<!-- severity: warning — 黄色边框 + 二次确认 -->
<button class="bg-[var(--color-warning)]/10 text-[var(--color-warning)]
  border border-[var(--color-warning)]/30 ...">
  <span class="material-symbols-outlined text-sm">warning</span> Label
</button>

<!-- severity: critical — 红色 + 必须二次确认 -->
<button class="bg-[var(--color-danger)] text-white ...">
  <span class="material-symbols-outlined text-sm">error</span> Label
</button>

<!-- navigate — link-style，区别于 action 按钮 -->
<a href="..." class="text-[var(--color-primary)] text-xs font-medium
  flex items-center gap-1 hover:underline">
  <span class="material-symbols-outlined text-sm">open_in_new</span> Label
</a>
```

### 二次确认协议 (`requires_confirmation: true`)

初始状态: `[📊 Execute Trade]` 按钮
点击后展开确认条: `⚠️ "确认执行?" [✅ Confirm] [❌ Cancel]`

### 按钮数量规则

- 每个 AI 响应最多 **3 个 ChatAction** 按钮
- 超出时按优先级截断: `trade_propose` > `strategy_*`/`goal_create` > `task_modify` > `navigate`
- `navigate` 渲染为 link-style（区别于 action button）

---

## 9. Suggested Prompts 快捷入口 (CC-05 §8.2)

> 来源: ChatResponse.suggested_prompts[] (0-3 items)

AI 每次响应可附带 0-3 个后续建议提示，渲染为可点击的胶囊按钮。

### 渲染模式

```html
<!-- 位于最后一个 AI 响应之后 -->
<div class="flex flex-wrap gap-2 max-w-4xl mx-auto mt-4 px-14">
  <button onclick="..." class="text-xs px-3 py-1.5 rounded-full
    border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5
    text-[var(--color-primary)] hover:bg-[var(--color-primary)]/15
    transition-colors btn-press">
    再换一个方案
  </button>
</div>
```

### 使用场景示例

| 上下文 | suggested_prompts |
|---|---|
| 策略生成后 | "再换一个", "更保守一点", "比较两个方案" |
| 交易执行后 | "查看持仓变化", "下一笔交易建议" |
| 风险评估后 | "执行对冲建议", "详细解释 VaR" |
| 报告查看后 | "生成月度报告", "调整任务安排" |
| 情绪自适应后 | "查看整体资产配置", "了解更多" |

---

## 10. 情绪识别与自适应 UI (CC-15)

> 来源: CC-15 EmotionSignal + 四维适应（语气/风险/按钮/提示）

### EmotionSignal 数据模型

```typescript
interface EmotionSignal {
  primary_emotion: 'neutral' | 'anxious' | 'euphoric' | 'frustrated' | 'impulsive' | 'confused';
  intensity: 'mild' | 'moderate' | 'strong';
  confidence: 'low' | 'medium' | 'high';
  triggers: string[];
  recommended_tone: 'standard' | 'calming' | 'grounding' | 'encouraging' | 'pedagogical';
}
```

### 情绪→色彩映射

| Emotion | 色彩 Token | 图标 | 气泡指示器 |
|---|---|---|---|
| neutral | — | — | 无 |
| anxious | `--color-warning` | `sentiment_worried` | 左边框黄色 |
| euphoric | `--color-accent` | `mood` | 左边框绿色 |
| frustrated | `--color-secondary` | `sentiment_dissatisfied` | 左边框紫色 |
| impulsive | `--color-danger` | `bolt` | 左边框红色 |
| confused | `--color-primary` | `help` | 左边框蓝色 |

### 消息气泡情绪指示器

```html
<!-- 带情绪识别的 AI 响应：左边框 2px 着色 + 小标签 -->
<div class="bg-[var(--color-surface)] p-5 rounded-xl rounded-tl-none
  border border-[var(--color-border)] shadow-sm max-w-2xl
  border-l-2 border-l-[var(--color-warning)]">
  <div class="flex items-center gap-1.5 mb-3">
    <span class="material-symbols-outlined text-xs text-[var(--color-warning)]">
      sentiment_worried
    </span>
    <span class="text-[10px] text-[var(--color-warning)] font-medium">
      Adaptive Response
    </span>
  </div>
  <!-- 正文内容 (calming tone) -->
</div>
```

### 温馨提示块 (Warmth Tip) — intensity ≥ moderate

```html
<div class="mt-4 p-3 rounded-lg bg-[var(--color-primary)]/5
  border border-[var(--color-primary)]/15">
  <p class="text-[10px] font-semibold text-[var(--color-primary)]
    flex items-center gap-1.5 mb-1">
    <span class="material-symbols-outlined text-sm">lightbulb</span>
    温馨提示
  </p>
  <p class="text-xs text-[var(--color-text-muted)] leading-relaxed">
    建议您先查看整体资产配置，而非关注单一标的的短期波动。
  </p>
</div>
```

### 情绪→行为适应规则总结

| intensity | 语气适应 | 风险调整 | 按钮过滤 | 温馨提示 |
|---|---|---|---|---|
| mild | ✅ 轻微 | ❌ | ❌ | ❌ |
| moderate | ✅ 明显 | ✅ euphoric/impulsive +1 tier | ❌ (加提示文字) | ✅ |
| strong | ✅ 明显 | ✅ +1 tier | ✅ 按规则过滤 | ✅ |

### 强情绪按钮过滤 (intensity=strong)

| Emotion | trade_propose | strategy_revise | navigate |
|---|---|---|---|
| impulsive | ❌ 隐藏 | → navigate | ✅ |
| anxious | → navigate(holdings) | ✅ | ✅ |
| euphoric | ✅ + 二次确认 | ✅ | ✅ |
| confused | max 2 buttons | max 2 | ✅ 优先 |
| frustrated | ✅ 不过滤 | ✅ | ✅ |

---

## 11. 意图识别展示 (CC-11)

> 来源: CC-11 §5 Sub-Intent Registry

### Sub-header 意图标签

```html
<h4 class="... flex items-center gap-2">
  <span class="material-symbols-outlined text-sm">icon</span>
  Domain Label
  <span class="bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]
    text-[8px] font-medium px-1.5 py-0.5 rounded ml-1">
    D1:strategy_revise
  </span>
</h4>
```

### 跨域路由指示

```html
<div class="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]
  mb-3 pb-2 border-b border-[var(--color-border)]">
  <span class="material-symbols-outlined text-xs">route</span>
  <span>D4:market_overview</span>
  <span class="material-symbols-outlined text-[10px]">arrow_forward</span>
  <span class="text-[var(--color-primary)]">D1:trade_propose</span>
  <span class="text-[8px] bg-[var(--color-primary)]/10 text-[var(--color-primary)]
    px-1.5 py-0.5 rounded-full">Cross-Domain</span>
</div>
```
