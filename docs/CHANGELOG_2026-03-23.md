# Changelog — 2026-03-23

> 今日变更总结文档。Chat v2 HSM 管线、Streaming 包、Conversation/Eval 模块、卡片渲染架构重构。

---

## 一、后端 API 变更 (`apps/api/`)

### 1.1 Chat v2 HSM 管线 — 全新架构

| 文件 | 描述 |
|------|------|
| `chat/chat-handler-v2.ts` | 6 步 HSM v2 管线: 加载会话状态 → 语义评估 → 转换引擎 → 指令执行 → 状态持久化 → 响应 |
| `chat/command-dispatcher.ts` | 统一命令路由表: intent.category=command → HANDLER_MAP[target_module] |
| `chat/goal-handler.ts` | Chat→Goal 桥接: 6 子意图 (create/list/progress/update/advise/refine) + 多轮参数合并 |
| `chat/routes.ts` | v2 功能开关 (HSM_V2_ENABLED)；新增 system-entry 端点；会话持久化 |

**HSM v2 关键特性：**
- 功能开关 `HSM_V2_ENABLED` 环境变量控制
- 语义评估 → intent miss 日志记录 → 模式补充数据集
- 情绪检测 (带超时、非阻塞、降级为 neutral)
- 记忆上下文注入 (最近用户记忆)
- 中断栈恢复 (暂停会话 resume 提示)
- 优雅降级链: v2 → v1 → 静态响应
- 双语支持 (CJK 检测 > 20% → 中文模式)
- 情绪驱动语调修饰 (anxious/frustrated/confident/curious)

### 1.2 Conversation 模块 — 全新

| 端点 | 方法 | 描述 |
|------|------|------|
| `/v3/conversations` | POST | 创建会话 |
| `/v3/conversations` | GET | 列表 (分页) |
| `/v3/conversations/:id` | GET | 获取单条 |
| `/v3/conversations/:id/messages` | GET | 消息列表 (分页, max 100) |
| `/v3/conversations/:id` | PATCH | 更新标题/归档 |
| `/v3/conversations/:id` | DELETE | 删除会话+所有消息 |

### 1.3 Eval 模块 — 全新

| 端点 | 方法 | 描述 |
|------|------|------|
| `/v3/eval/runs` | GET | 评估运行列表 (分页, 按 mode 筛选) |
| `/v3/eval/runs/:runId` | GET | 单次运行详情 |
| `/v3/eval/runs/:runId/results` | GET | 详细结果 (按 dimension/passed 筛选) |
| `/v3/eval/dashboard` | GET | 聚合仪表板 (最新运行、维度分数、趋势) |
| `/v3/eval/compare/:runA/:runB` | GET | 两次运行对比 (per-dimension delta, 回归检测) |

### 1.4 Strategy Subscribers 增强

| 事件 | 行为 |
|------|------|
| `goal.updated` | 有意义字段变更 → 失效关联策略 fitness_score + 通知 |
| `strategy.created` | 日志记录 (未来 auto-evaluation) |
| `strategy.refined` | 版本转换日志 + fitness 重置 |

### 1.5 模块注册更新

- 总模块数: 12 → **14** (+conversation, +eval)
- 总端点数: 77 → **88+** (+6 conversation + 5 eval)

---

## 二、共享包变更 (`packages/`)

### 2.1 `packages/ai/` — 4 新 Prompt + Vercel 适配 + 上下文压缩

| 文件 | 描述 |
|------|------|
| `prompts/chat-compress.ts` | 会话历史压缩 (gpt-4o-mini, max 300 tokens) |
| `prompts/goal-setup.ts` | NL→Goal 参数提取 (6 子意图, 5 字段, 中文金额解析) |
| `prompts/intent-confirm.ts` | 轻量 intent 分类 (regex 置信度 < 0.6 时启用, ~155 tokens) |
| `prompts/strategy-evaluate.ts` | 策略适配度评估 (5 加权维度, fitness_score 0-100, A-F 等级) |
| `grammar/client.ts` | Python Outlines Grammar Service 客户端 (JSON/Regex 约束生成) |
| `context/sliding-window.ts` | StreamingLLM 上下文压缩 (128K 窗口 70% 阈值, 保留 6 条 anchor) |
| `budget/checker.ts` | 多级 token 预算 (日 100K/月 2M + per-use-case 限制) |
| `providers/vercel-adapter.ts` | Vercel AI SDK 桥接 (streaming + non-streaming, OpenAI + Anthropic) |
| `prompts/defaults.ts` | PromptRegistry 扩展至 20+ specs |

### 2.2 `packages/domain/` — 3 新 Schema + Repository 扩展

| 表名 | 描述 |
|------|------|
| `conversations` | 会话: id, userId, title, context, status (active/archived) |
| `conversationMessages` | 消息: role, content, cardData, emotion, setupState, sessionState |
| `evalRuns` | 评估运行: mode (ci/nightly/prompt_diff), status, dataset_version, token 使用 |
| `evalResults` | 评估结果: dimension, metricName, score (0-1), passed, reason |
| `intentMisses` | Intent 检测失败: rawMessage, detectedIntent, confidence, actualIntent, userFeedback |
| `strategies` (更新) | 新增 fitnessScore, fitnessEvaluatedAt 字段 |

**新 Repository**: `ConversationRepository` (create, findByUser, addMessage, getMessages, delete)

### 2.3 `packages/streaming/` — 全新包

| 文件 | 描述 |
|------|------|
| `adapters/types.ts` | StreamBus 接口: publish/subscribe/createStream/disconnect/isHealthy |
| `adapters/memory.ts` | 开发环境: EventEmitter, 最近 1000 条/topic |
| `adapters/kafka.ts` | 生产环境: KafkaJS, 幂等 producer, consumer groups, 7 天保留 |
| `topics/chat-input.ts` | 用户消息 schema: userId, message, conversationId, language |
| `topics/chat-responses.ts` | AI 响应 schema: text/emotion/card_partial/card_done/state/done/error + 指标 topic |
| `index.ts` | Factory: `createStreamBus('memory'|'kafka')` |

### 2.4 `packages/config/` — 新功能开关

| 变量 | 描述 |
|------|------|
| `HSM_V2_ENABLED` | Chat v2 HSM 管线开关 |
| `FF_STREAMING_ENABLED` | Streaming 包启用开关 |
| `EVENT_BUS_IMPL` | 事件总线实现 (in-process / queue) |

---

## 三、前端变更 (`apps/web/`)

### 3.1 卡片基础设施 — 全新架构

| 组件/文件 | 描述 |
|-----------|------|
| `CardAction.tsx` | 按钮组件: icon + label + variant (primary/ghost) |
| `CardShell.tsx` | 卡片包装器: accent 色、header (icon+title+subtitle)、footer action bar |
| `useCardActions.ts` | Hook: sendMessage/navigate/showToast 桥接 ChatPanel |
| `CardRenderer.tsx` | 双路径渲染: React CARD_MAP (20+) → HTML renderCardData() fallback |

### 3.2 新 Lib 层

| 文件 | 描述 |
|------|------|
| `action-handlers.ts` | 25+ 操作注册表: 导航、策略激活、任务完成、目标创建、组合优化 |
| `card-data-store.ts` | LRU 缓存 (20 条) 保留完整 CardData (gaps/recommendations/trades) |
| `chat-state-machine.ts` | Layer 1: UI 状态机 + 服务端状态镜像 (ClientPhase, ServerStateMirror) |
| `stream-normalizer.ts` | Layer 2: SSE → NormalizedEvent (emotion/chunk/done/error/state/tool) |
| `incremental-card-renderer.ts` | v0.13 StructStream: 渐进式卡片渲染 + skeleton 占位符 |

### 3.3 Card Renderers — 8 模块 40+ 卡片类型

| 模块 | 卡片类型数 | 关键类型 |
|------|-----------|---------|
| `chart.ts` | 6 | candlestick, ohlc, renko, heikin_ashi, footprint, kagi |
| `goal.ts` | 7 | setup_form, created, list, progress, updated, advice, refine_preview |
| `market.ts` | 7 | analysis, risk, sector, stock, momentum, earnings, news_impact |
| `portfolio.ts` | 6 | review, created, position_added/removed, optimize, strategy_linked |
| `report.ts` | 4 | performance, generated, list, comparison |
| `strategy.ts` | 5 | report, setup_form, setup_result, fitness, refine |
| `task.ts` | 7 | today, generated, completed, summary, plan, compliance, rebalance |
| `types.ts` | — | 共享工具: cardShellHtml(), formatPct(), escapeHtml() |

### 3.4 更新的 Islands 和页面

| 文件 | 变更 |
|------|------|
| `ChatPanel.tsx` | useReducer 集成 CardRenderer + cardDataStore + 会话管理 |
| `GoalDetail.tsx` | 目标详情 + 关联策略 + fitness 展示 + advice chips |
| `chat.astro` | 最小包装: meta[api-base-url] + ChatPanel client:load |
| `ProdLayout.astro` | Chat sessions 列表 + 7 工作流快捷方式 |

---

## 四、文档变更

| 文件 | 类型 | 描述 |
|------|------|------|
| `test-reports/chat-api-scenario-test.md` | 新建 | 14 场景测试 (13/14 pass, 92.9%) |
| `evals/reports/results/eval-nightly-*.md` | 新建 | 5 份 nightly eval 报告 |

---

## 五、架构亮点

1. **HSM v2 管线**: 6 步结构化状态机替代 v1 inline 逻辑; 功能开关渐进式推出
2. **三层流处理**: Layer 2 (StreamNormalizer) → Layer 1 (ChatStateMachine) → Layer 0 (ChatPanel reducer)
3. **上下文压缩**: 128K 窗口 70% 阈值触发，保留最近 6 条 anchor，压缩历史为摘要
4. **渐进式卡片渲染**: StructStream partial data → skeleton → field 逐步出现 → CSS transition
5. **统一命令路由**: dispatchCommand() 替代 per-module if-chain，HANDLER_MAP 扩展不改 routes.ts
6. **Intent Miss 追踪**: 检测失败自动记录 → 模式补充 → 数据集自动生成
7. **策略适配度评估**: 5 维加权评分 → fitness_score (0-100) → A-F 等级 → 改进建议

---

## 六、影响矩阵

| 文档类别 | 需同步文档 | 同步原因 |
|----------|-----------|---------|
| Status | IMPLEMENTATION_STATUS.md | 模块 12→14, 端点 77→88+, 新包 streaming, 新 prompts +4 |
| Sprint | SPRINT_PLAN.md | FEAT-8 (Chat v2) 部分完成; FEAT-9 (Streaming) 新增 |
| Tech | TECH_SPEC_v3.md | §19 Chat v2 HSM, §20 Streaming, §21 Card Rendering |
| Module | module-ai-orchestration.md | 4 新 prompt + Vercel adapter + sliding window |
| Module | (新建) module-conversation.md | Conversation 模块规格 |
| CC | CC_SPEC_INDEX.md | 无新 CC，但交叉引用更新 |
| CC | cc-chat-intent-routing.md | intent-confirm AI fallback 补充 |
| CC | cc-chat-structured-output.md | 7 goal 卡片 + 5 strategy 卡片 + action-handler 协议 |
| SSOT | SSOT_MATRIX.md | +3 新域: Conversation, EvalRun, IntentMiss |
