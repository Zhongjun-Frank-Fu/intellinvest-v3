# Strategy Generation via Chat — 工作流设计

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 日期 | 2026-03-20 |
| 作者 | AI Architect |
| 关联 | CC-01 (Chat↔Strategy), M-01 (Strategy), M-06 (Chat) |

---

## 1. 问题分析：当前的断裂

```
当前状态:

Chat 模块                              Strategy 模块
┌──────────────────────┐              ┌──────────────────────┐
│ POST /v3/chat        │              │ POST /v3/strategies  │
│   → chat.respond     │    ✗ 断裂    │   /generate          │
│   → card_data        │ ──────────── │   → strategy.generate│
│     (仅展示数据)      │              │   → 写入DB           │
│   → suggested_actions│              │   → 创建策略+版本     │
│     (仅导航链接)      │              │                      │
└──────────────────────┘              └──────────────────────┘

问题:
1. Chat 返回的 strategy_report card 是静态展示数据，不关联任何 DB 记录
2. Chat 不收集 strategy.generate 所需的结构化参数
3. suggested_actions 仅提供页面跳转，不执行实际操作
4. 用户在 Chat 中说 "帮我生成一个策略" → 得到展示卡片 → 需要手动去 Strategy 页面重新输入
```

---

## 2. 目标架构

```
目标状态:

Chat 模块                                    Strategy 模块
┌──────────────────────────┐                ┌──────────────────────┐
│ POST /v3/chat            │                │ POST /v3/strategies  │
│   ↓                      │   内部调用      │   /generate          │
│ intent = generate-strategy├───────────────→│   → strategy.generate│
│   ↓                      │                │   → 写入DB           │
│ 参数提取(NL → Structured)│                │   → 创建策略+版本     │
│   ↓                      │   内部调用      │                      │
│ 自动创建 Goal (如缺失)   ├───────────────→│ POST /v3/strategies  │
│   ↓                      │                │   /:id/generate-tasks│
│ 调用 strategy.generate   │                │   → 战术+任务生成     │
│   ↓                      │                └──────────────────────┘
│ 返回 strategy_setup card │
│   + 确认按钮             │
│   + 实际 strategy_id     │
└──────────────────────────┘
```

---

## 3. 对话流设计

### 3.1 Happy Path（单轮完成）

```
用户: "帮我为退休基金创建一个策略，目标50万，中等风险，5年期"

AI 提取参数:
  goal.title       = "退休基金"
  goal.target_amount = "500000"
  profile.risk_tolerance = "moderate"
  profile.investment_horizon = "long" (5年 → long)

AI 内部执行:
  1. 创建 Goal → goal_id
  2. 调用 strategy.generate(goal_id, profile, market)
  3. 获得 strategy + version

AI 回复:
  response_text: "我已为您的退休基金生成了投资策略..."
  card_data: { card_type: "strategy_setup_result", ... }  ← 新卡片类型
  suggested_actions: [
    { action_type: "activate_strategy", label: "激活策略", parameters: { strategy_id } },
    { action_type: "generate_tasks",    label: "生成每日任务", parameters: { strategy_id } },
    { action_type: "navigate",          label: "查看详情", parameters: { href: "/strategies" } }
  ]
```

### 3.2 Multi-Turn Path（信息不足）

```
用户: "帮我生成一个投资策略"

AI 检测: intent=generate-strategy, 参数不足
AI 回复:
  response_text: "好的！我需要了解几个关键信息来为您量身定制策略..."
  card_data: {
    card_type: "strategy_setup_form",
    data: {
      fields: [
        { key: "goal_title", label: "投资目标", value: null, required: true },
        { key: "target_amount", label: "目标金额", value: null, required: false },
        { key: "risk_tolerance", label: "风险偏好", value: null, options: ["conservative","moderate","aggressive"] },
        { key: "investment_horizon", label: "投资期限", value: null, options: ["short","medium","long"] }
      ],
      collected: {},
      missing: ["goal_title", "risk_tolerance"]
    }
  }
  follow_ups: ["我想为退休存50万", "中等风险、偏成长", "我是新手，帮我推荐"]

用户: "退休目标，50万，我能承受中等波动"

AI 提取:
  goal_title = "退休"
  target_amount = "500000"
  risk_tolerance = "moderate"

AI 判断: 足够生成 → 执行策略生成
```

### 3.3 从现有 Goal 生成

```
用户: "给我的 Emergency Fund 目标生成一个策略"

AI 内部:
  1. 查询用户 Goals → 匹配 "Emergency Fund" → goal_id
  2. 读取 goal 的 target_amount, target_date
  3. 调用 strategy.generate

AI 回复: 展示生成结果卡片
```

---

## 4. 新增 Prompt Spec: `strategy-setup`

### 4.1 Prompt 设计

```typescript
// packages/ai/src/prompts/strategy-setup.ts

export const strategySetupSpec: PromptSpec = {
  id: 'strategy-setup',
  version: '1.0.0',
  use_case: 'strategy.setup',
  system_prompt: `You are IntelliInvest's strategy setup assistant.

Your job is to extract structured investment parameters from natural language
and determine if enough information exists to generate a strategy.

## Required Parameters (must have at least goal_title + risk_tolerance)

1. goal_title (string) — The investment goal name
   Examples: "退休基金", "Retirement Fund", "Emergency Fund", "子女教育"

2. target_amount (string|null) — Target dollar amount
   Examples: "500000", "50万" → "500000", "1M" → "1000000"

3. target_date (string|null) — Target date in YYYY-MM-DD
   Examples: "5年后" → calculate from today, "2030" → "2030-01-01"

4. risk_tolerance ("conservative"|"moderate"|"aggressive") — Risk preference
   Mapping:
   - 保守/conservative/low risk/稳健 → "conservative"
   - 中等/moderate/balanced/中风险 → "moderate"
   - 激进/aggressive/high risk/高风险 → "aggressive"

5. investment_horizon ("short"|"medium"|"long") — Time horizon
   Mapping:
   - <2年/short term → "short"
   - 2-7年/medium term → "medium"
   - >7年/long term → "long"
   If not stated, infer from target_date. If neither, default to "medium".

6. monthly_budget (string|null) — Monthly investment amount
   Examples: "每月5000" → "5000", "$2k/month" → "2000"

7. experience_level ("beginner"|"intermediate"|"advanced") — Investor experience
   Mapping:
   - 新手/beginner/刚开始 → "beginner"
   - 有经验/intermediate → "intermediate"
   - 专业/advanced/资深 → "advanced"
   Default: "intermediate" if not stated.

8. preferred_assets (string[]|null) — Asset preferences
   Examples: "偏好科技股" → ["technology"], "ETF为主" → ["etf"]

9. existing_goal_id (string|null) — If user references an existing goal by name
   Set this if the user says "for my Retirement goal" or similar.
   The backend will resolve the name to an ID.

## Output Format

{
  "ready": true|false,
  "parameters": {
    "goal_title": "...",
    "target_amount": "...",
    "target_date": "...",
    "risk_tolerance": "...",
    "investment_horizon": "...",
    "monthly_budget": "...",
    "experience_level": "...",
    "preferred_assets": [...],
    "existing_goal_name": "..."
  },
  "missing": ["field1", "field2"],
  "clarification_question": "..." or null,
  "confidence": 0.0-1.0
}

Rules:
- "ready" = true when at least goal_title AND risk_tolerance are present
- Even when ready, set confidence based on how much info you have (0.5 = minimum, 1.0 = all fields)
- "clarification_question" should be concise, natural Chinese/English based on user's language
- Extract amounts in Chinese: 万=10000, 百万=1000000, 亿=100000000
- Relative dates: "5年后" = today + 5 years, "明年底" = next year Dec 31

Respond ONLY with raw JSON. No markdown.`,

  user_template: `Extract strategy parameters from:

Message: {{user_message}}
Previous context: {{conversation_context}}
User's existing goals: {{existing_goals}}

Output the extraction result as JSON.`,

  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 1024,
  temperature: 0.1,
  output_schema_ref: 'ai/strategy-setup-response.schema.json',
};
```

### 4.2 对应 JSON Schema

```jsonc
// packages/contracts/schemas/ai/strategy-setup-response.schema.json
{
  "$id": "ai/strategy-setup-response.schema.json",
  "type": "object",
  "required": ["ready", "parameters", "missing", "confidence"],
  "properties": {
    "ready": { "type": "boolean" },
    "parameters": {
      "type": "object",
      "properties": {
        "goal_title":           { "type": ["string", "null"] },
        "target_amount":        { "type": ["string", "null"] },
        "target_date":          { "type": ["string", "null"] },
        "risk_tolerance":       { "enum": ["conservative", "moderate", "aggressive", null] },
        "investment_horizon":   { "enum": ["short", "medium", "long", null] },
        "monthly_budget":       { "type": ["string", "null"] },
        "experience_level":     { "enum": ["beginner", "intermediate", "advanced", null] },
        "preferred_assets":     { "type": ["array", "null"], "items": { "type": "string" } },
        "existing_goal_name":   { "type": ["string", "null"] }
      }
    },
    "missing": { "type": "array", "items": { "type": "string" } },
    "clarification_question": { "type": ["string", "null"] },
    "confidence": { "type": "number", "minimum": 0, "maximum": 1 }
  }
}
```

---

## 5. 后端改造

### 5.1 Chat Route 增强

在 `chat/routes.ts` 中增加策略生成的「命令执行」能力：

```typescript
// apps/api/src/modules/chat/routes.ts — 新增逻辑

// 在 POST /v3/chat handler 中，chat.respond 返回后:

const output = result.output as Record<string, unknown>;
const intent = output.intent as { category: string; target_module?: string; target_command?: string } | null;

// 检测是否为策略生成命令
if (intent?.category === 'command' && intent.target_module === 'strategy' && intent.target_command === 'generate') {
  // 进入策略生成流程
  return handleStrategyGeneration(request, reply, parsed.data.message, output, container);
}
```

### 5.2 新增 Strategy Generation Handler

```typescript
// apps/api/src/modules/chat/strategy-handler.ts

import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok } from '../../utils/envelope.js';
import { safePublish } from '../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { TASK_GENERATION_PERIOD, TASK_GENERATION_MARKET_DEFAULT } from '@intellinvest/config';

interface SetupParams {
  goal_title: string | null;
  target_amount: string | null;
  target_date: string | null;
  risk_tolerance: string | null;
  investment_horizon: string | null;
  monthly_budget: string | null;
  experience_level: string | null;
  preferred_assets: string[] | null;
  existing_goal_name: string | null;
}

export async function handleStrategyGeneration(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
) {
  const { orchestrator, goalRepo, strategyRepo, tacticRepo, dailyTaskRepo, eventBus } = container;
  if (!orchestrator) return;

  const userId = request.user.sub;

  // ── Step 1: Extract structured parameters ──
  const existingGoals = await goalRepo.findByUserId(userId, 10, 0);
  const goalsContext = existingGoals.map(g =>
    `${g.title} (target: ${g.targetAmount ?? '?'}, date: ${g.targetDate ?? '?'})`
  ).join('; ') || 'no goals yet';

  const setupResult = await orchestrator.execute({
    use_case: 'strategy.setup',
    input: {
      user_message: userMessage,
      conversation_context: JSON.stringify(chatOutput.response_text ?? ''),
      existing_goals: goalsContext,
    },
    user_id: userId,
    trace_id: request.traceId,
  });

  const setup = setupResult.output as {
    ready: boolean;
    parameters: SetupParams;
    missing: string[];
    clarification_question: string | null;
    confidence: number;
  };

  // ── Step 2: If not ready, return clarification card ──
  if (!setup.ready || !setup.parameters.goal_title) {
    return ok(request, {
      response_text: setup.clarification_question
        ?? '请告诉我更多关于您的投资目标，比如目标金额、风险偏好和时间期限。',
      intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 0.8 },
      suggested_actions: [],
      requires_confirmation: false,
      card_data: {
        card_type: 'strategy_setup_form',
        title: 'Strategy Setup',
        data: {
          fields: buildFormFields(setup.parameters),
          collected: setup.parameters,
          missing: setup.missing,
        },
      },
      emotion: 'neutral',
      _setup_state: setup.parameters, // 传递给前端，下一轮可累加
    });
  }

  // ── Step 3: Ready — resolve or create Goal ──
  let goalId: string;

  if (setup.parameters.existing_goal_name) {
    const match = existingGoals.find(g =>
      g.title.toLowerCase().includes(setup.parameters.existing_goal_name!.toLowerCase())
    );
    if (match) {
      goalId = match.id;
    } else {
      // 没找到匹配的 goal，创建新的
      const goal = await goalRepo.create({
        userId,
        title: setup.parameters.goal_title!,
        targetAmount: setup.parameters.target_amount ?? undefined,
        targetDate: setup.parameters.target_date ?? undefined,
      });
      goalId = goal.id;
    }
  } else {
    const goal = await goalRepo.create({
      userId,
      title: setup.parameters.goal_title!,
      targetAmount: setup.parameters.target_amount ?? undefined,
      targetDate: setup.parameters.target_date ?? undefined,
    });
    goalId = goal.id;
  }

  // ── Step 4: Generate Strategy ──
  const goalRecord = await goalRepo.findById(goalId);
  const profile = {
    risk_tolerance: setup.parameters.risk_tolerance ?? 'moderate',
    investment_horizon: setup.parameters.investment_horizon ?? 'medium',
    monthly_budget: setup.parameters.monthly_budget ?? '1000',
    experience_level: setup.parameters.experience_level ?? 'intermediate',
    preferred_assets: setup.parameters.preferred_assets ?? [],
  };

  const strategyResult = await orchestrator.execute({
    use_case: 'strategy.generate',
    input: {
      goal: JSON.stringify({
        title: goalRecord?.title ?? setup.parameters.goal_title,
        target_amount: goalRecord?.targetAmount ?? setup.parameters.target_amount,
        target_date: goalRecord?.targetDate ?? setup.parameters.target_date,
      }),
      profile: JSON.stringify(profile),
      market: 'current market conditions',
      holdings: 'no existing holdings',
    },
    user_id: userId,
    trace_id: request.traceId,
  });

  const stratOutput = strategyResult.output as Record<string, unknown>;
  const stratName = typeof stratOutput.name === 'string' ? stratOutput.name : `AI Strategy for ${setup.parameters.goal_title}`;
  const nextVersion = await strategyRepo.getNextVersionNumber(goalId);

  const strategy = await strategyRepo.create({ userId, goalId, name: stratName });
  const version = await strategyRepo.createVersion({
    strategyId: strategy.id,
    version: nextVersion,
    methodology: String(stratOutput.methodology ?? 'ai-generated'),
    assetAllocation: (stratOutput.asset_allocation as Record<string, unknown>) ?? {},
    riskParameters: (stratOutput.risk_parameters as Record<string, unknown>) ?? {},
    constraints: (stratOutput.constraints as Record<string, unknown>) ?? null,
    rationale: typeof stratOutput.rationale === 'string' ? stratOutput.rationale : undefined,
    aiRunId: strategyResult.ai_run_id,
  });

  await safePublish(eventBus, createDomainEvent({
    event_type: 'strategy.created',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { strategy_id: strategy.id, version_id: version.id, ai_generated: true, source: 'chat' },
  }), request.log);

  // ── Step 5: Return result with actionable card ──
  return ok(request, {
    response_text: buildStrategyResponseText(stratName, stratOutput, profile),
    intent: { category: 'command', target_module: 'strategy', target_command: 'generate', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'activate_strategy', label: '激活策略', parameters: { strategy_id: strategy.id } },
      { action_type: 'generate_tasks', label: '生成每日任务', parameters: { strategy_id: strategy.id } },
      { action_type: 'navigate', label: '查看策略详情', parameters: { href: `/strategies` } },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'strategy_setup_result',
      title: stratName,
      data: {
        strategy_id: strategy.id,
        goal_id: goalId,
        goal_title: setup.parameters.goal_title,
        methodology: stratOutput.methodology,
        asset_allocation: stratOutput.asset_allocation,
        risk_parameters: stratOutput.risk_parameters,
        constraints: stratOutput.constraints,
        rationale: stratOutput.rationale,
        profile,
      },
    },
    emotion: 'neutral',
    ai_run_id: strategyResult.ai_run_id,
    usage: strategyResult.usage,
  });
}

function buildFormFields(params: SetupParams) {
  return [
    { key: 'goal_title', label: '投资目标', value: params.goal_title, required: true, type: 'text' },
    { key: 'target_amount', label: '目标金额', value: params.target_amount, required: false, type: 'currency' },
    { key: 'target_date', label: '目标日期', value: params.target_date, required: false, type: 'date' },
    { key: 'risk_tolerance', label: '风险偏好', value: params.risk_tolerance, required: true, type: 'select',
      options: [
        { value: 'conservative', label: '保守 Conservative' },
        { value: 'moderate', label: '中等 Moderate' },
        { value: 'aggressive', label: '激进 Aggressive' },
      ],
    },
    { key: 'investment_horizon', label: '投资期限', value: params.investment_horizon, required: false, type: 'select',
      options: [
        { value: 'short', label: '短期 (<2年)' },
        { value: 'medium', label: '中期 (2-7年)' },
        { value: 'long', label: '长期 (>7年)' },
      ],
    },
    { key: 'monthly_budget', label: '月投金额', value: params.monthly_budget, required: false, type: 'currency' },
    { key: 'experience_level', label: '投资经验', value: params.experience_level, required: false, type: 'select',
      options: [
        { value: 'beginner', label: '新手 Beginner' },
        { value: 'intermediate', label: '有经验 Intermediate' },
        { value: 'advanced', label: '资深 Advanced' },
      ],
    },
  ];
}

function buildStrategyResponseText(
  name: string,
  output: Record<string, unknown>,
  profile: Record<string, unknown>,
): string {
  const alloc = output.asset_allocation as { allocations?: Array<{ asset_class: string; target_pct: number }> } | null;
  const allocSummary = alloc?.allocations?.map(a => `${a.asset_class} ${a.target_pct}%`).join('、') ?? '';
  return `已成功为您生成投资策略「${name}」！\n\n` +
    `风险等级：${profile.risk_tolerance}\n` +
    `资产配置：${allocSummary}\n\n` +
    `${output.rationale ?? '策略已根据您的目标和风险偏好量身定制。'}\n\n` +
    `您可以激活策略或生成每日执行任务。`;
}
```

### 5.3 Chat Respond Prompt 增强

需要在 `chat-respond` 的 system_prompt 中增加策略生成命令识别：

```
## Command Detection (NEW)

When the user wants to CREATE or GENERATE a strategy (not just view/analyze):
- Set intent.category = "command"
- Set intent.target_module = "strategy"
- Set intent.target_command = "generate"

Trigger keywords:
- "生成策略", "创建策略", "帮我做一个策略", "generate strategy", "create strategy"
- "制定投资计划", "build a portfolio", "make me a plan"
- "给我的XX目标生成策略"

DO NOT trigger for:
- "分析我的策略" → query (analyze existing)
- "优化策略" → strategy-refine (modify existing)
- "策略表现如何" → query (performance review)
```

---

## 6. 前端改造

### 6.1 新增卡片类型

```typescript
// apps/web/src/lib/chat-cards.ts — 新增 2 个卡片

// 1. strategy_setup_form — 参数收集中
function renderStrategySetupForm(data: StrategySetupFormData): string {
  // 展示已收集参数 + 缺失参数提示
  // 每个字段显示为可编辑的 pill 或空白占位
  // 用户可以直接在 Chat 中补充信息
}

// 2. strategy_setup_result — 策略已生成
function renderStrategySetupResult(data: StrategySetupResultData): string {
  // 展示完整策略概览：
  // - 策略名称 + Goal 关联
  // - 资产配置饼图/条形图
  // - 风险参数摘要
  // - Rationale 简述
  // 底部 Action Bar: [激活策略] [生成任务] [查看详情]
}
```

### 6.2 Action 执行

```typescript
// apps/web/src/islands/ChatPanel.tsx — 增强 action button 处理

// 当用户点击 "激活策略" action button:
async function executeAction(action: SuggestedAction) {
  if (action.action_type === 'activate_strategy') {
    await api.strategies.activate(action.parameters.strategy_id);
    showToast('策略已激活！', 'success');
  }
  else if (action.action_type === 'generate_tasks') {
    // 显示 GenerationProgress 组件
    setShowProgress(true);
    const result = await api.strategies.generateTasks(action.parameters.strategy_id);
    showToast(`已生成 ${result.tasks_generated} 个任务`, 'success');
  }
  else if (action.action_type === 'navigate') {
    window.location.href = action.parameters.href;
  }
}
```

### 6.3 Intent 检测更新

```typescript
// apps/web/src/lib/chat-intents.ts — 增强 generate-strategy 检测

// 增加中文关键词
const STRATEGY_GENERATE_KEYWORDS = [
  'generate strategy', 'create strategy', 'build strategy', 'make strategy',
  '生成策略', '创建策略', '制定策略', '做一个策略', '投资策略',
  '帮我规划', '投资计划', '制定计划', '资产配置',
  'build a portfolio', 'create a plan', 'investment plan',
];
```

---

## 7. 数据流序列图

```
User        Frontend         Chat API        strategy.setup      strategy.generate     DB
 │            │                 │                  │                    │                │
 │ "帮我为退休 │                 │                  │                    │                │
 │  生成策略"  │                 │                  │                    │                │
 │────────────→│                 │                  │                    │                │
 │            │ POST /v3/chat   │                  │                    │                │
 │            │────────────────→│                  │                    │                │
 │            │                 │                  │                    │                │
 │            │                 │ 1. chat.respond  │                    │                │
 │            │                 │  → intent=command│                    │                │
 │            │                 │    module=strategy│                   │                │
 │            │                 │    cmd=generate   │                   │                │
 │            │                 │                  │                    │                │
 │            │                 │ 2. strategy.setup│                    │                │
 │            │                 │─────────────────→│                    │                │
 │            │                 │  提取参数         │                    │                │
 │            │                 │←─────────────────│                    │                │
 │            │                 │  ready=true       │                   │                │
 │            │                 │  params={...}     │                   │                │
 │            │                 │                  │                    │                │
 │            │                 │ 3. Create Goal   │                    │ INSERT goal    │
 │            │                 │─────────────────────────────────────→│                │
 │            │                 │                  │                    │                │
 │            │                 │ 4. strategy.generate                 │                │
 │            │                 │───────────────────────────────────→  │                │
 │            │                 │  生成策略          │                   │                │
 │            │                 │←───────────────────────────────────  │                │
 │            │                 │                  │                    │                │
 │            │                 │ 5. Save strategy │                    │ INSERT strategy│
 │            │                 │─────────────────────────────────────→│ + version      │
 │            │                 │                  │                    │                │
 │            │  Response:      │                  │                    │                │
 │            │  card_data +    │                  │                    │                │
 │            │  actions +      │                  │                    │                │
 │            │  strategy_id    │                  │                    │                │
 │            │←────────────────│                  │                    │                │
 │            │                 │                  │                    │                │
 │ 展示策略卡片│                 │                  │                    │                │
 │ + 激活按钮  │                 │                  │                    │                │
 │←────────────│                 │                  │                    │                │
 │            │                 │                  │                    │                │
 │ [点击激活]  │                 │                  │                    │                │
 │────────────→│                 │                  │                    │                │
 │            │ PATCH /:id      │                  │                    │                │
 │            │ /activate       │                  │                    │                │
 │            │────────────────→│                  │                    │ UPDATE status  │
 │            │                 │─────────────────────────────────────→│ = 'active'     │
```

---

## 8. AI 调用链路对比

### 当前（断裂）

```
Chat Flow:
  chat.emotion (AI-1) → chat.respond (AI-2) → memory.extract (AI-8)
  产出: 展示卡片，无 DB 操作

Strategy Flow (独立):
  strategy.generate (AI-3) → tactic.generate (AI-4) → task.generate (AI-5)
  产出: DB 记录，但需要手动触发
```

### 改造后（连通）

```
Chat Flow (策略生成模式):
  chat.emotion (AI-1)
  → chat.respond (AI-2) — 检测 intent=command/strategy/generate
  → strategy.setup (AI-NEW) — 参数提取
  → [如果 ready]:
      → goal.create (DB)
      → strategy.generate (AI-3) — 生成策略
      → strategy.save (DB)
      → 返回 strategy_setup_result 卡片 + action buttons
  → [如果 not ready]:
      → 返回 strategy_setup_form 卡片 + clarification
  → memory.extract (AI-8)

后续交互 (用户点击 action):
  → [激活策略]: PATCH /strategies/:id/activate (HTTP)
  → [生成任务]: POST /strategies/:id/generate-tasks (HTTP)
      → tactic.generate (AI-4) → task.generate (AI-5)
```

### Token 消耗估算

| 步骤 | Prompt | 预计 Tokens |
|------|--------|------------|
| chat.emotion | chat-emotion | ~300 |
| chat.respond | chat-respond v1.2 | ~2000 |
| strategy.setup | strategy-setup v1.0 | ~800 |
| strategy.generate | strategy-generate v1.0 | ~3000 |
| **单轮总计** | | **~6100** |
| tactic.generate (按需) | tactic-generate | ~2500 |
| task.generate (按需) | task-generate | ~2000 |
| **含任务生成总计** | | **~10600** |

---

## 9. 实现路线图

### Phase 1: 基础连通（~2d）

| 任务 | 文件 | 预估 |
|------|------|------|
| 创建 `strategy-setup` PromptSpec | `packages/ai/src/prompts/strategy-setup.ts` | 0.25d |
| 创建 JSON Schema | `packages/contracts/schemas/ai/strategy-setup-response.schema.json` | 0.25d |
| 注册到 PromptRegistry | `packages/ai/src/prompts/registry.ts` | 0.1d |
| 实现 `strategy-handler.ts` | `apps/api/src/modules/chat/strategy-handler.ts` | 0.5d |
| 增强 `chat/routes.ts` 命令分发 | `apps/api/src/modules/chat/routes.ts` | 0.25d |
| 增强 `chat-respond` Prompt 命令检测 | `packages/ai/src/prompts/chat-respond.ts` | 0.25d |
| 集成测试 | `apps/api/src/__tests__/chat-strategy.test.ts` | 0.5d |

### Phase 2: 前端卡片（~1.5d）

| 任务 | 文件 | 预估 |
|------|------|------|
| `strategy_setup_form` 卡片渲染 | `apps/web/src/lib/chat-cards.ts` | 0.5d |
| `strategy_setup_result` 卡片渲染 | `apps/web/src/lib/chat-cards.ts` | 0.5d |
| ChatPanel action 执行逻辑 | `apps/web/src/islands/ChatPanel.tsx` | 0.25d |
| Intent 检测中文关键词 | `apps/web/src/lib/chat-intents.ts` | 0.25d |

### Phase 3: 多轮 + 优化（~1d）

| 任务 | 文件 | 预估 |
|------|------|------|
| 会话状态累加（multi-turn 参数合并） | `strategy-handler.ts` | 0.5d |
| 从现有 Goal 生成（名称匹配） | `strategy-handler.ts` | 0.25d |
| GenerationProgress 嵌入 Chat | `ChatPanel.tsx` | 0.25d |

### 总计: ~4.5d

---

## 10. 风险与注意事项

| 风险 | 缓解 |
|------|------|
| 参数提取错误（金额单位、日期格式） | strategy-setup prompt 包含详细的单位映射规则 + AJV 校验 |
| Token 消耗过高（4-5 个 AI 调用串联） | BudgetChecker 限制 + 前端显示消耗量 |
| 多轮对话状态丢失 | conversation_id 关联 + 前端 _setup_state 回传 |
| 并发重复创建 Goal/Strategy | 创建前检查 countByGoalId + 幂等性设计 |
| chat.respond 无法可靠检测 command intent | 双重检测：chat.respond + 前端 detectIntent() 作为 fallback |

---

## 11. 前端 Intent 与 Action 映射更新

```typescript
// chat-intents.ts 新增/修改

// ACTION_MAP['generate-strategy'] — 改造前后对比
// 改造前:
//   [{ label: "Go to Goals", href: "/goals" }]
// 改造后:
//   动态生成 — 由后端 suggested_actions 返回
//   [
//     { action_type: "activate_strategy", label: "激活策略", parameters: { strategy_id } },
//     { action_type: "generate_tasks",    label: "生成任务", parameters: { strategy_id } },
//     { action_type: "navigate",          label: "查看详情", parameters: { href: "/strategies" } }
//   ]

// FOLLOW_UP_MAP['generate-strategy'] — 更新
// [
//   "帮我激活这个策略",
//   "生成每日执行任务",
//   "调整风险参数",
//   "对比其他策略方案"
// ]
```

---

## 12. 关键设计决策

### D1: 为什么不直接在 chat.respond 中生成策略？

`chat.respond` 是通用对话 prompt，加入策略生成逻辑会导致 system_prompt 过长（已有 ~4K tokens）。
分离 `strategy.setup` 为专用参数提取 prompt：
- 更精确的结构化输出
- 更低的 temperature (0.1 vs 0.5)
- 更小的 max_tokens (1024 vs 4096)
- 更易测试和调优

### D2: 为什么 Chat 内自动创建 Goal 而不是要求用户先去 Goals 页面？

用户体验优先。对话式交互的核心价值是**一站式完成**：
- 用户不应该被弹出到另一个页面再回来
- Goal 是 Strategy 的前置依赖，Chat 可以自动创建最小化 Goal
- 用户后续可以在 Goals 页面编辑和完善

### D3: 为什么不自动链式执行 generate-tasks？

任务生成消耗额外 ~4500 tokens，且用户可能想先审核策略再决定是否生成任务。
通过 `suggested_actions` 提供按需执行选项，让用户掌控节奏。
