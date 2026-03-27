# 聊天页面实现骨架

> 最后更新: 2026-03-15

---

## 通用结构

所有 chat 页面共享以下三层结构：

```
<DemoV1Layout title="AI Chat — ..." activeTab="chat" activeNav="chat">
  ┌─────────────────────────────────────────────┐
  │ Chat Sub-header                              │
  │ ┌─ Label ─────────────┐ ┌─ Meta ──────────┐ │
  │ │ Title + Engine Badge │ │ Date + Share btn│ │
  │ └─────────────────────┘ └─────────────────┘ │
  ├─────────────────────────────────────────────┤
  │ Messages Area (flex-1, overflow-y-auto)      │
  │                                              │
  │   [User Bubble]  → 右对齐 gradient avatar    │
  │   [AI Response]  → 左对齐 primary avatar     │
  │   [User Bubble]  → ...                       │
  │   [AI Response]  → ...                       │
  │                                              │
  ├─────────────────────────────────────────────┤
  │ Input Area                                   │
  │ ┌ attach ┐ ┌ textarea ───────────┐ ┌ send ┐ │
  │ │  📎    │ │ placeholder...      │ │  ➤   │ │
  │ └────────┘ └─────────────────────┘ └──────┘ │
  │         context hint text                    │
  └─────────────────────────────────────────────┘
</DemoV1Layout>
```

### 共享脚本 (所有 chat 页面底部)

```typescript
// Textarea auto-resize + send button enable/disable
const textarea = document.querySelector('#chat-send-btn')
  ?.closest('.relative')?.querySelector('textarea');
const sendBtn = document.getElementById('chat-send-btn');

// updateSendState(): toggle opacity-50 + cursor-not-allowed
// sendMessage(): showToast('Message sent!') + clear textarea
// Enter key: send (no Shift) | Shift+Enter: newline
// Input event: auto-resize height (max 128px)
```

### 消息气泡模式

| Element | User Bubble | AI Bubble |
|---|---|---|
| Avatar | gradient circle, initials "DU" | solid primary, auto_awesome icon |
| Bubble | `bg-surface`, `rounded-tl-none` | `bg-surface`, `rounded-tl-none` |
| Width | `max-w-2xl` | `max-w-2xl` (content cards may be wider) |
| Timestamp | 底部 10px muted | 底部 10px muted + engine version |

---

## Business Domain Coverage

### D1: Strategy / Portfolio / Tasks (5 pages)

| Page | CC-13 Format | Key Render Components |
|---|---|---|
| chat.astro | §1 Strategy | 策略卡片、合规检查清单 |
| chat-portfolio.astro | §1 Portfolio | 持仓表、扇形图、基准对比 |
| chat-trade.astro | §1 Execution | 买卖订单卡、执行时间线 |
| chat-risk.astro | §1 Risk | VaR/CVaR gauge、压力测试、相关性热图 |
| chat-tasks.astro | §1 Tasks/Goals | 任务清单、目标模板、策略修订对比 |

### D2: Reports (1 page)

| Page | CC-13 Format | Key Render Components |
|---|---|---|
| chat-reports.astro | §3 Reports | 评分环、KPI 行、优劣分栏、日收益柱图 |

### D3: Community (1 page)

| Page | CC-13 Format | Key Render Components |
|---|---|---|
| chat-community.astro | §4 Community | 社区统计、发布列表、排行榜、评价 |

### D4: Market Intelligence (1 page)

| Page | CC-13 Format | Key Render Components |
|---|---|---|
| chat-market.astro | §2 Market | 事件日历、板块热力图、财报预览、新闻摘要 |

### D5: App Help (1 page)

| Page | CC-13 Format | Key Render Components |
|---|---|---|
| chat-help.astro | §5 Help | 功能矩阵、入门步骤、快捷键、券商指南、fallback |

### Cross-Cutting: Emotion-Adaptive (1 page)

| Page | CC Spec | Key Render Components |
|---|---|---|
| chat-emotion.astro | CC-15 + CC-11 + CC-13 | 情绪识别指示器、温馨提示块、自适应按钮过滤、suggested_prompts、跨域路由标签、二次确认协议 |

---

## 通用增强: Suggested Prompts + Intent Tags

所有 chat 页面在最后一个 AI 响应后追加 **suggested_prompts 快捷按钮**（0-3个）：

```
  ┌─ AI Response (last) ───────────────────────┐
  │ ... content ...                             │
  └─────────────────────────────────────────────┘

  [再换一个方案] [更保守一点] [查看持仓变化]
  ↑ suggested_prompts 胶囊按钮
```

所有 AI 响应的 sub-header 展示 **intent tag**（domain:sub_intent）：

```
  ┌─ Sub-header ───────────────────────────────┐
  │ 🔄 Trade Proposal  [D1:trade_propose]      │
  └─────────────────────────────────────────────┘
```

---

## 各页面详细骨架

### 1. Strategy & Compliance (`demov1.1-chat.astro`)

**Domain**: D1 | **Engine Badge**: Strategy AI

```
User Message 1: "Analyze my portfolio and suggest a new strategy"
AI Response 1:
  ┌─ Strategy Card ─────────────────────────────┐
  │ Strategy Name + Risk Level Badge            │
  │ Description text                            │
  │ ┌─ Allocation Table ──────────────────────┐ │
  │ │ Asset | Weight | Rationale               │ │
  │ │ VOO   | 40%    | Core large-cap         │ │
  │ │ QQQ   | 25%    | Tech growth            │ │
  │ │ ...   | ...    | ...                    │ │
  │ └─────────────────────────────────────────┘ │
  │ [Activate Strategy] [Modify]                │
  └─────────────────────────────────────────────┘

User Message 2: "Check compliance"
AI Response 2:
  ┌─ Compliance Check ──────────────────────────┐
  │ Checklist with ✅/⚠️ icons                   │
  │ - Position limits: ✅ PASS                   │
  │ - Concentration: ⚠️ WARNING                  │
  │ - Leverage: ✅ PASS                          │
  │ AI Analysis paragraph                       │
  └─────────────────────────────────────────────┘
```

---

### 2. Portfolio Analysis (`demov1.1-chat-portfolio.astro`)

**Domain**: D1 | **Engine Badge**: Portfolio Analyzer

```
AI Response 1 — Holdings Analysis:
  ┌─ Holdings Table ────────────────────────────┐
  │ 8 rows × 6 cols: Symbol|Shares|Price|Value| │
  │                  Weight(progress bar)|P&L   │
  │ Footer: Total value                         │
  └─────────────────────────────────────────────┘
  ┌─ Sector Allocation ────────────────────────┐
  │ SVG Donut Chart (5 sectors)                │
  │ Legend: Tech 42% / Health 18% / Finance 15%│
  │         Consumer 13% / Bond 12%            │
  └────────────────────────────────────────────┘
  ┌─ Concentration Alert ──────────────────────┐
  │ ⚠️ Warning card (yellow border)             │
  │ "Top 3 = 58% of portfolio"                 │
  │ [Rebalance Now] [View Details]             │
  └────────────────────────────────────────────┘

AI Response 2 — Benchmark Comparison:
  ┌─ Performance Attribution ──────────────────┐
  │ Waterfall chart: sector-level contribution │
  │ Horizontal bars (green=positive, red=neg)  │
  └────────────────────────────────────────────┘
  ┌─ Benchmark Comparison ────────────────────┐
  │ Monthly bar chart: Portfolio vs S&P vs QQQ │
  │ 6 months of data                          │
  └────────────────────────────────────────────┘
  ┌─ Outperformance Callout ──────────────────┐
  │ 🏆 "+0.9% alpha this month"               │
  └────────────────────────────────────────────┘
```

---

### 3. Trade Execution (`demov1.1-chat-trade.astro`)

**Domain**: D1 | **Engine Badge**: Execution Engine

```
AI Response 1 — Order Preview:
  ┌─ Buy Order Card (green accent) ────────────┐
  │ BUY AAPL · 50 shares · Market              │
  │ Current: $189.42 · Est. Cost: $9,471       │
  │ ┌─ Order Book Depth (5 levels) ──────────┐ │
  │ │ Bid side (green bars) | Ask side (red) │ │
  │ └────────────────────────────────────────┘ │
  └────────────────────────────────────────────┘
  ┌─ Sell Order Card (red accent) ─────────────┐
  │ SELL NVDA · 20 shares · Limit $875         │
  │ Avg Cost: $842 · Realized P&L: +$660      │
  │ Tax Impact: ~$99                           │
  └────────────────────────────────────────────┘
  ┌─ Net Impact Summary (4 cols) ──────────────┐
  │ Cash Change | Tech Weight | AAPL Wt | Risk │
  │ -$3,721    | 38%→36%    | 0%→5%  | 72→71 │
  └────────────────────────────────────────────┘
  [Confirm Both Orders] [Cancel]

AI Response 2 — Execution Result:
  ┌─ Execution Timeline ───────────────────────┐
  │ ✅ Order Received    09:30:01.234           │
  │ ✅ Validation Passed 09:30:01.256           │
  │ ✅ Sent to Broker    09:30:01.289           │
  │ ✅ Filled            09:30:01.445           │
  └────────────────────────────────────────────┘
  ┌─ Execution Summary ───────────────────────┐
  │ Latency: 211ms | Slippage: -0.02%         │
  │ Commission: $0 | Net Cash: -$9,468.50     │
  └────────────────────────────────────────────┘
  [Download Receipt] [View Portfolio]
```

---

### 4. Risk Assessment (`demov1.1-chat-risk.astro`)

**Domain**: D1 | **Engine Badge**: Risk Engine

```
AI Response 1 — Risk Metrics:
  ┌─ Risk Gauges (2×2 grid) ───────────────────┐
  │ VaR (95%): $4,200      │ CVaR (99%): $7,100│
  │ gradient bar green→red  │ gradient bar      │
  │ Volatility: 14.2%      │ Beta: 1.24        │
  │ vs S&P 12.1%           │ explanation text   │
  └────────────────────────────────────────────┘

AI Response 2 — Stress Test:
  ┌─ Scenario Grid (6 scenarios) ──────────────┐
  │ Each: name + impact% + severity bar        │
  │ COVID Crash    | -18.5% | ████████ red     │
  │ Rate Hike      | -8.2%  | █████ yellow     │
  │ Tech -30%      | -22.1% | ██████████ red   │
  │ Recession      | -14.7% | ███████ orange   │
  │ Rate +200bps   | -6.8%  | ████ yellow      │
  │ USD +10%       | -3.2%  | ██ green         │
  └────────────────────────────────────────────┘
  ┌─ Correlation Heatmap (6×6) ────────────────┐
  │ Color scale: negative=green, high=red      │
  │ AAPL NVDA MSFT AMZN JPM BND               │
  └────────────────────────────────────────────┘
  ┌─ Hedging Options (3 ranked) ───────────────┐
  │ #1 Put Options [Recommended] cost:$1,200   │
  │    VaR reduction: -35% | Pros/Cons         │
  │ #2 Bond Increase       cost:$0             │
  │    VaR reduction: -20%                     │
  │ #3 Sector Diversify    cost:$50            │
  │    VaR reduction: -15%                     │
  └────────────────────────────────────────────┘
```

---

### 5. Tasks & Goals (`demov1.1-chat-tasks.astro`)

**Domain**: D1 | **Engine Badge**: Task Planner

```
AI Response 1 — Daily Tasks:
  ┌─ Task List + Progress (40%, 2/5) ──────────┐
  │ Progress bar (accent color)                │
  │                                            │
  │ ✅ Review AAPL position (done, strikethrough)│
  │ ✅ Check bond allocation (done)             │
  │ 🔵 Execute NVDA trade (active, highlighted)│
  │    [Done] [Skip]                           │
  │ ⚪ Sector analysis (pending)               │
  │ ⚪ Update watchlist (pending)              │
  │                                            │
  │ Priority badges: 🔴high 🟡medium ⚪low     │
  └────────────────────────────────────────────┘

AI Response 2 — Goal Templates:
  ┌─ Goal Template Grid (2×2) ─────────────────┐
  │ 🏖️ Retirement    │ 🏠 Property              │
  │ 20-year horizon  │ 5-year horizon           │
  │ [Create Goal]    │ [Create Goal]            │
  │ 📚 Education     │ 💰 Financial Freedom     │
  │ 10-year horizon  │ 15-year horizon          │
  │ [Create Goal]    │ [Create Goal]            │
  └────────────────────────────────────────────┘

AI Response 3 — Strategy Revision:
  ┌─ Before/After Comparison (2 cols) ─────────┐
  │ Current Allocation  │ Proposed Allocation   │
  │ VOO 40%            │ VOO 35% ↓            │
  │ QQQ 25%            │ QQQ 20% ↓            │
  │ BND 15%            │ BND 25% ↑            │
  │ AAPL 10%           │ AAPL 10% →           │
  │ Cash 10%           │ Cash 10% →           │
  ├────────────────────────────────────────────┤
  │ Expected Impact:                           │
  │ Return: +8.2% (vs +9.1% current)          │
  │ Max DD: -12% (vs -18% current) ✅ better   │
  │ Sharpe: 1.45 (vs 1.32 current) ✅ better   │
  ├────────────────────────────────────────────┤
  │ ⚠️ Risk Evaluation (CC-12 compliant):      │
  │ Risk Level: MODERATE                       │
  │ Risk Type: Allocation Change               │
  │ Rationale: text...                         │
  ├────────────────────────────────────────────┤
  │ [Apply Changes] [Try Another Revision]     │
  └────────────────────────────────────────────┘
```

---

### 6. Reports (`demov1.1-chat-reports.astro`)

**Domain**: D2 | **Engine Badge**: Report Engine

```
AI Response — Weekly Report:
  ┌─ Score Ring ────────────────────────────────┐
  │ SVG circle (82/100, A- grade)              │
  │ "Top 15% of historical weekly performance" │
  │ +6 points vs last week ↑                   │
  └────────────────────────────────────────────┘
  ┌─ KPI Row (3 cols) ─────────────────────────┐
  │ Total Return │ Task Completion │ Strategy   │
  │ +2.7%       │ 85% (17/20)    │ 78/100     │
  │ vs +1.8%    │                │ +4 vs last │
  └────────────────────────────────────────────┘
  ┌─ Strengths / Improvements (2 cols) ────────┐
  │ ✅ What Went Well   │ ⚠️ Areas to Improve   │
  │ - AMZN +5.1%       │ - NVDA no stop-loss   │
  │ - Bond rebalance OK│ - Skipped 3 research  │
  │ - Task 72%→85%     │ - Tech 56% over-conc. │
  └────────────────────────────────────────────┘
  ┌─ Daily Return Breakdown ───────────────────┐
  │ Mon: ████  +0.8% | 4/4 | Productive       │
  │ Tue: █████ +1.2% | 3/4 | Strong           │
  │ Wed: ██   -0.5%  | 4/4 | Volatile         │
  │ Thu: ████  +0.9% | 3/4 | Steady           │
  │ Fri: ██   +0.3%  | 3/4 | Cautious         │
  └────────────────────────────────────────────┘
  [View Full Report] [Export]

  AI Analysis insight card (psychology icon)
```

---

### 7. Community (`demov1.1-chat-community.astro`)

**Domain**: D3 | **Engine Badge**: Community AI

```
AI Response 1 — My Published:
  ┌─ Community Stats (4 cols) ─────────────────┐
  │ Published: 3 │ Clones: 142 │ Rating: 4.6  │
  │              │             │ Rank: #24    │
  └────────────────────────────────────────────┘
  ┌─ Published Strategy List (3 items) ────────┐
  │ Each: name + clones + ★ rating + trend     │
  │ #1 has "Top 10" badge                      │
  └────────────────────────────────────────────┘

AI Response 2 — Trending:
  ┌─ Leaderboard (4 ranked) ───────────────────┐
  │ Each: rank + name + author + match% + tags │
  │ + clone count + ★ rating                   │
  │ #1: 91% match → "Clone This Strategy" CTA │
  └────────────────────────────────────────────┘
  ┌─ Recent Reviews ──────────────────────────┐
  │ Each: ★★★★☆ + reviewer avatar + comment  │
  └────────────────────────────────────────────┘
```

---

### 8. Market Intelligence (`demov1.1-chat-market.astro`)

**Domain**: D4 | **Engine Badge**: Market Intel

```
AI Response 1 — Weekly Events:
  ┌─ Events Timeline (Mon-Fri) ────────────────┐
  │ Mon: ● CPI Release [Economic] [High Impact]│
  │ Tue: ● FOMC Minutes [Fed] [High]           │
  │ Wed: ● Retail Sales [Economic] [Medium]    │
  │ Thu: ● AAPL Earnings [Earnings] [High]     │
  │      ● Jobless Claims [Economic] [Low]     │
  │ Fri: ● Options Expiry [Options] [Medium]   │
  └────────────────────────────────────────────┘
  ┌─ Sector Momentum Heatmap (3×3) ───────────┐
  │ 9 sectors with dynamic bg intensity        │
  │ Green = positive, Red = negative           │
  │ Tech +2.1% | Health +0.8% | Finance +1.5% │
  │ Energy -1.2%| Consumer +0.3%| Indust. +0.6%│
  │ Util. -0.4% | Real Est -0.9%| Mater. +0.1%│
  └────────────────────────────────────────────┘

AI Response 2 — Earnings Preview:
  ┌─ Earnings Cards (2: AAPL, NVDA) ──────────┐
  │ Each: symbol + date + logo                 │
  │ EPS Est. / Revenue Est. / Whisper Number   │
  │ Options Implied Move: ±X.X%               │
  └────────────────────────────────────────────┘
  ┌─ News Digest (4 articles) ────────────────┐
  │ Each: source + impact tag + sentiment      │
  │ headline + summary                         │
  └────────────────────────────────────────────┘
  ┌─ AI Market Thesis ────────────────────────┐
  │ psychology icon + analysis paragraph       │
  └────────────────────────────────────────────┘
```

---

### 9. App Help (`demov1.1-chat-help.astro`)

**Domain**: D5 | **Engine Badge**: Help Assistant

```
AI Response 1 — Welcome & Capabilities:
  ┌─ Welcome Card ─────────────────────────────┐
  │ "Welcome to IntelliInvest!"                │
  │ ┌─ Capability Grid (2×4) ────────────────┐ │
  │ │ 📊 Strategy Gen   │ 📋 Task Management │ │
  │ │ 💼 Portfolio      │ 📈 Market Intel    │ │
  │ │ ⚡ Trade Exec     │ 🛡️ Risk Assessment │ │
  │ │ 📄 Reports        │ 👥 Community       │ │
  │ └────────────────────────────────────────┘ │
  └────────────────────────────────────────────┘
  ┌─ Getting Started (5 steps) ────────────────┐
  │ ① Set your investment goals                │
  │ │                                          │
  │ ② Generate AI strategy                     │
  │ │                                          │
  │ ③ Review daily tasks                       │
  │ │                                          │
  │ ④ Execute trades                           │
  │ │                                          │
  │ ⑤ Track performance                        │
  └────────────────────────────────────────────┘
  ┌─ Keyboard Shortcuts ──────────────────────┐
  │ Ctrl+K: Search | Ctrl+/: Chat             │
  │ Ctrl+D: Dashboard | Ctrl+T: Tasks         │
  │ Ctrl+P: Portfolio | D/L: Theme toggle     │
  └────────────────────────────────────────────┘

AI Response 2 — Brokerage Guide:
  ┌─ Broker Connection ───────────────────────┐
  │ Alpaca      ✅ Available  [Connect]        │
  │ IBKR        🔜 Coming Soon                 │
  │ TD Ameritr. 🔜 Coming Soon                 │
  └────────────────────────────────────────────┘

AI Response 3 — General Fallback:
  ┌─ Polite Redirect ─────────────────────────┐
  │ "I specialize in investment advice..."     │
  │ Suggested prompts:                         │
  │ [Analyze my portfolio]                     │
  │ [Generate a strategy]                      │
  │ [Show market overview]                     │
  │ [Check my tasks]                           │
  └────────────────────────────────────────────┘
```

---

### 10. Emotion-Adaptive Pipeline (`demov1.1-chat-emotion.astro`)

**Domain**: D1→D4 跨域 | **Engine Badge**: Emotion AI | **CC Spec**: CC-15 + CC-11 + CC-13

本页展示情绪识别 + 意图识别 + 自适应响应的完整管线。

```
Scenario: 市场大跌日，用户焦虑地要求全部卖出

User Message 1 (anxious+impulsive):
  "完了！！市场崩了！我要把所有股票都卖掉！赶紧帮我操作！！"
  → CC-11: D1:trade_propose
  → CC-15: impulsive, intensity=strong, confidence=high

AI Response 1 (calming tone, trade_propose HIDDEN):
  ┌─ border-l-2 danger + emotion indicator ────┐
  │ ⚡ Adaptive Response                        │
  │                                             │
  │ 跨域路由: D1:trade_propose → [filtered]     │
  │ Intent: D1:trade_propose [STRONG IMPULSIVE] │
  │                                             │
  │ (calming tone 正文)                         │
  │ 理解您现在非常担心市场下跌...               │
  │                                             │
  │ ┌─ 持仓影响分析 ──────────────────────────┐ │
  │ │ Portfolio -3.2% today                    │ │
  │ │ vs S&P 500 -4.1% (outperforming)       │ │
  │ │ vs Your 最大回撤阈值 -15% (远未触及)    │ │
  │ └──────────────────────────────────────────┘ │
  │                                             │
  │ ┌─ CC-12 风险评估 (升级后) ───────────────┐ │
  │ │ 原始: LOW → 升级: HIGH (impulsive +2)   │ │
  │ │ Type: Panic Selling                      │ │
  │ │ Rationale: 恐慌性全仓卖出...            │ │
  │ └──────────────────────────────────────────┘ │
  │                                             │
  │ ChatActions (filtered):                     │
  │ ❌ trade_propose — HIDDEN (impulsive)       │
  │ ✅ [📊 View Holdings Detail] (navigate)     │
  │ ✅ [📈 View Market Analysis] (navigate)     │
  │                                             │
  │ ┌─ 💡 温馨提示 ───────────────────────────┐ │
  │ │ 投资决策建议在冷静状态下做出。您可以先   │ │
  │ │ 收藏当前方案，稍后再确认。               │ │
  │ └──────────────────────────────────────────┘ │
  │                                             │
  │ 5:32 PM · Emotion AI v1.0                   │
  └─────────────────────────────────────────────┘

  Suggested Prompts:
  [查看整体资产配置] [了解今日市场分析] [查看止损设置]

User Message 2 (calming down → moderate anxious):
  "好吧...那帮我看看现在的持仓情况，哪些在跌？"
  → CC-11: D1:task_query (portfolio query)
  → CC-15: anxious, intensity=moderate, confidence=high

AI Response 2 (calming tone, buttons restored):
  ┌─ border-l-2 warning + emotion indicator ───┐
  │ 😟 Adaptive Response                        │
  │                                             │
  │ Intent: D1:task_query [MODERATE ANXIOUS]    │
  │                                             │
  │ ┌─ Holdings Status ──────────────────────┐ │
  │ │ AAPL  -2.1% today   ⚠️ within range     │ │
  │ │ NVDA  -5.3% today   ⚠️ approaching SL   │ │
  │ │ MSFT  -1.8% today   ✅ normal            │ │
  │ │ VOO   -3.5% today   ✅ tracking index    │ │
  │ │ BND   +0.4% today   ✅ hedge working     │ │
  │ └──────────────────────────────────────────┘ │
  │                                             │
  │ ChatActions:                                │
  │ ✅ [⚠️ Set Stop-Loss for NVDA] (warning)    │
  │ ✅ [📊 View Full Portfolio] (navigate)      │
  │                                             │
  │ ┌─ 💡 温馨提示 ───────────────────────────┐ │
  │ │ 建议您先查看整体资产配置，而非关注单一   │ │
  │ │ 标的的短期波动。                         │ │
  │ └──────────────────────────────────────────┘ │
  └─────────────────────────────────────────────┘

  Suggested Prompts:
  [设置 NVDA 止损] [查看本周报告] [调整策略风险参数]

User Message 3 (neutral → rational):
  "嗯，帮我给 NVDA 设个止损价在 $820 吧"
  → CC-11: D1:trade_propose
  → CC-15: neutral, intensity=mild, confidence=high

AI Response 3 (standard tone, normal buttons):
  ┌─ 无情绪指示器（neutral） ──────────────────┐
  │ Intent: D1:trade_propose                    │
  │                                             │
  │ ┌─ Stop-Loss Order Preview ──────────────┐ │
  │ │ NVDA Stop-Loss @ $820.00               │ │
  │ │ Current: $845.20 | Distance: -2.97%    │ │
  │ │ Est. Loss if triggered: -$504          │ │
  │ └──────────────────────────────────────────┘ │
  │                                             │
  │ ┌─ CC-12 Risk Evaluation ────────────────┐ │
  │ │ Risk: LOW | Type: Protective order      │ │
  │ └──────────────────────────────────────────┘ │
  │                                             │
  │ ChatActions:                                │
  │ [✅ Confirm Stop-Loss] (trade_propose, req_confirm)│
  │ [❌ Cancel]                                 │
  │                                             │
  │ → 二次确认展开:                             │
  │ ┌─ Confirmation Bar ────────────────────┐   │
  │ │ "确认: NVDA Stop-Loss @ $820?"        │   │
  │ │ [✅ Confirm] [❌ Cancel]               │   │
  │ └───────────────────────────────────────┘   │
  └─────────────────────────────────────────────┘

  Suggested Prompts:
  [查看其他持仓风险] [生成本周报告]
```
