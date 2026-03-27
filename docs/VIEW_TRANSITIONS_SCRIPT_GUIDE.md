# View Transitions Script Survival Guide

## Problem

Astro 使用 ClientRouter (View Transitions) 进行页面导航时，页面 DOM 被整体替换，但脚本的执行行为取决于类型：

| Script 类型 | 首次加载 | View Transition 导航 | 结果 |
|------------|---------|-------------------|------|
| `<script>` (module) | 执行 | **不再执行**（去重） | 事件监听器丢失，DOM 引用过时 |
| `<script is:inline>` | 执行 | **不再执行**（内容相同则去重） | 同上 |
| `<script is:inline data-astro-rerun>` | 执行 | **每次执行** | 正确 |

## 症状

页面通过侧边栏导航后出现：
- **空白页面**：所有 `style="display:none"` 元素保持隐藏（初始化脚本未运行）
- **按钮失效**：事件监听器未绑定到新 DOM 元素
- **数据不刷新**：状态读取逻辑（如 localStorage）未重新触发

## 解决方案

### 方案 A：`data-astro-rerun`（推荐用于页面级初始化脚本）

```html
<script is:inline data-astro-rerun>
  // 每次导航到此页面都会重新执行
  (function() {
    var el = document.getElementById('my-element');
    if (!el) return; // guard: 不在目标页面
    // ... 初始化逻辑
  })();
</script>
```

**适用场景**：
- 页面需要根据 localStorage/URL 参数动态显示不同内容
- `display:none` 元素需要脚本决定可见性
- Tab 切换、模式选择等 JS 驱动的 UI 状态

### 方案 B：`astro:page-load` 事件（推荐用于全局/布局级脚本）

```html
<script>
  document.addEventListener('astro:page-load', () => {
    var el = document.getElementById('my-element');
    if (!el) return;
    // ... 初始化逻辑
  });
</script>
```

**适用场景**：
- 布局组件中的脚本（ProdLayout, BaseLayout）
- 需要在任何页面加载后运行的全局逻辑
- 注意：监听器会累积，需要 guard 或 cleanup

### 方案 C：React Island（无需特殊处理）

React islands (`client:load`, `client:visible`) 由 Astro 自动管理生命周期，View Transitions 后会正确重新挂载。

## 检查清单

添加含 `display:none` 初始状态或 DOM 操作的脚本时：

1. [ ] 脚本是否使用了 `data-astro-rerun`？
2. [ ] 是否有 guard（`if (!el) return`）防止在其他页面执行？
3. [ ] 是否通过侧边栏导航测试（离开→返回）验证？
4. [ ] 事件监听器是否会重复绑定？（IIFE 包裹可避免）

## 已知修复记录

| 日期 | 页面 | 问题 | 修复 |
|------|------|------|------|
| 2026-03-22 | `portfolio.astro` | Paper Trading/Broker tab 切换脚本在 View Transition 后不执行，页面空白 | `<script is:inline>` → `<script is:inline data-astro-rerun>` |

## 参考

- [Astro View Transitions Scripts](https://docs.astro.build/en/guides/view-transitions/#script-behavior-with-view-transitions)
- ProdLayout 使用 `astro:page-load` 模式：`layouts/ProdLayout.astro:777`
- Chat 页面使用 `astro:page-load` 模式：`pages/chat.astro:440`
