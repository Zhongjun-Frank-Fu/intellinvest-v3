# ADR-007: AI 流式响应（Streaming）架构

**状态**: Accepted
**日期**: 2026-03-13
**关联**: [ADR-002](ADR-002-ai-platform-boundary.md) §10, [CC-04](../cc/cc-sync-protocols.md) §1.4, [CC-05](../cc/cc-ai-orchestration-flow.md) §4, [M-08](../modules/module-ai-orchestration.md) §6, [M-01](../modules/module-web-experience.md) §6.2

---

## 1. 上下文

M-08 AI Orchestration 的 `generate` 命令等待 LLM 完整响应后才返回（请求-响应模式），在大型输出（如 report.generate ~9,000 tokens）时用户等待时间可达 10-15 秒。PROJECT_CHARTER_v3.md 要求 AI 生成 p95 < 15s。

现有部分支持：
- CC-04 §1.4 定义了 SSE streaming 的 HTTP 约定（`text/event-stream`，60s 超时，10s 心跳）
- M-08 §6.1 定义了 `stream` 命令接口
- M-01 §6.2 的 GenerationProgress Island 已预留 SSE 消费能力
- Provider Adapter 有 `stream(): AsyncIterable<ProviderChunk>` 接口

**缺失**：
- Chunk 格式未标准化
- 结构化输出（ChatResponse JSON）与流式的冲突未解决
- 客户端断连处理、并发锁策略、错误恢复未规范化

---

## 2. 决策

### 2.1 协议：SSE（Server-Sent Events）

选择 SSE over HTTP，不使用 WebSocket。

**理由**：
- 单向流（服务端→客户端）即满足需求
- 基于 HTTP，与现有 Fastify API 层兼容
- 自动重连机制（浏览器原生支持）
- Cloudflare Workers 支持 SSE

**否决 WebSocket**：双向通信在 AI 生成场景中不需要；增加连接管理复杂度。
**否决 Polling**：延迟高（每次 poll ≥ 1s），token-level streaming 不可行。

### 2.2 Chunk 粒度：Token-level + 语义标记

流式输出以 token 为最小单位，在关键语义边界插入标记事件：

```
[stream_start] → [token]...[token] → [section_break] → [token]...[token] → [stream_end]
```

### 2.3 结构化输出策略：先流内容，后发结构

对于需要 JSON schema 校验的 use case（如 chat.respond），采用**两阶段输出**：
1. 流式阶段：输出 AI 生成的文本内容（Markdown），供 UI 即时渲染
2. 完成阶段：发送完整的结构化 JSON（经 schema 校验），供业务逻辑消费

---

## 3. SSE 协议细节

### 3.1 Endpoint

```
POST /api/ai/stream
Content-Type: application/json  (request)
Accept: text/event-stream       (client)
→ Content-Type: text/event-stream (response)
```

### 3.2 Event 格式

```
event: stream_start
data: {"trace_id":"xxx","use_case":"chat.respond","model":"claude-sonnet-4-6"}

event: chunk
data: {"content":"根据您的","index":0}

event: chunk
data: {"content":"风险偏好","index":1}

event: section
data: {"type":"risk_evaluation","preview":true}

event: chunk
data: {"content":"建议配置...","index":42}

event: heartbeat
data: {}

event: stream_end
data: {"total_tokens":1287,"duration_ms":3420,"structured_response":{...}}

event: error
data: {"code":"E5803","message":"Provider timeout","retry":false}
```

### 3.3 心跳与超时

| 参数 | 值 | 说明 |
|------|-----|------|
| 心跳间隔 | 10s | 防止代理/CDN 关闭空闲连接 |
| 客户端超时 | 60s | 覆盖默认 15s |
| 服务端最大流时长 | 120s | 硬上限，超时强制关闭 |

---

## 4. 流式处理流程

```
Client: POST /api/ai/stream { use_case, context, ... }
  │
  ▼
API Layer: 校验请求 + 认证
  │
  ▼
AI Orchestrator:
  ├─ 1. Validate input schema
  ├─ 2. Resolve PromptSpec (by use_case + version)
  ├─ 3. Assemble prompt
  ├─ 4. Acquire streaming lock (per-user, per-use_case)
  │     └─ Lock exists → 429 E5810
  ├─ 5. Select provider → call provider.stream()
  │     ├─ emit stream_start
  │     ├─ for each chunk → emit chunk
  │     ├─ on section boundary → emit section
  │     └─ on heartbeat interval → emit heartbeat
  ├─ 6. Stream complete → assemble full response
  ├─ 7. Validate against output schema
  │     ├─ Pass → emit stream_end with structured_response
  │     └─ Fail → emit stream_end with fallback + warning
  ├─ 8. Record AIRun (trace data, tokens)
  └─ 9. Release streaming lock
```

---

## 5. 错误处理

### 5.1 流式阶段错误

| 场景 | 处理 | 客户端行为 |
|------|------|-----------|
| Provider 超时（mid-stream） | emit `error` event + 关闭流 | 显示已接收内容 + 错误提示 |
| Provider 返回异常（mid-stream） | 尝试 fallback provider（一次）；失败则 emit `error` | 如 fallback 成功则无感；否则显示错误 |
| Schema 校验失败（stream_end 阶段） | emit `stream_end` 含 `fallback_schema: true` | 降级渲染（纯文本，无结构化 action） |

### 5.2 客户端断连

```
客户端关闭 SSE 连接
  │
  ├─ Orchestrator 检测到连接中断
  ├─ 取消上游 LLM 请求（provider.abort()）
  ├─ 释放 streaming lock
  ├─ 记录 AIRun(status: 'cancelled', tokens_consumed: N)
  └─ 不发送通知（用户主动取消）
```

### 5.3 客户端重连协议

SSE 连接可能因网络抖动非用户主动断开。客户端重连行为：

```
客户端检测到 SSE 连接断开（非用户取消）
  │
  ├─ 1. 浏览器 EventSource 自动重连（默认行为）
  │     ├─ 携带 Last-Event-ID header（= 最后收到的 chunk index）
  │     └─ 重连间隔：浏览器默认（通常 3s）
  │
  ├─ 2. 服务端收到重连请求
  │     ├─ 检查 streaming lock 是否仍持有
  │     │   ├─ 是 → LLM 仍在生成中
  │     │   │   ├─ 缓存命中（Last-Event-ID 之后的 chunk 仍在 buffer 中）
  │     │   │   │   → 从 Last-Event-ID + 1 开始重发缓存 chunk，然后继续实时流
  │     │   │   └─ 缓存未命中（chunk 已被清理）
  │     │   │       → 从当前位置继续流式传输（客户端丢失中间内容）
  │     │   │       → 在 stream_end 的 structured_response 中包含完整内容
  │     │   │
  │     │   └─ 否 → 流已结束（正常完成或已超时）
  │     │       → 返回 stream_end 事件（含 structured_response）
  │     │       → 客户端用 structured_response 补全 UI
  │     │
  │     └─ 3. 缓存策略
  │           ├─ 服务端维护最近 N 个 chunk 的环形缓冲区（N = 50）
  │           ├─ 每个 chunk 以 SSE id 字段标记（= chunk index）
  │           └─ 缓冲区在 stream_end 后 30s 清理
  │
  └─ 4. 去重保障
        ├─ 客户端基于 chunk.index 去重（已渲染的 index 不重复渲染）
        └─ 重连不创建新 AIRun（复用同一 trace_id + streaming lock）
```

**v3 简化实现**：
- EventSource 自动重连 + Last-Event-ID 是浏览器原生支持，无额外开发
- 服务端 chunk 缓冲区使用 in-memory（单实例足够）
- 如重连时流已结束，客户端直接使用 `stream_end.structured_response` 渲染完整内容
- 不支持跨请求 resume（断连后 LLM 已取消则需重新发起请求）

---

## 6. 并发控制

### 6.1 Streaming Lock

每个用户同一时间只允许**一个** streaming 请求（防止 LLM 资源浪费）：

- Lock key: `stream:{user_id}:{use_case}`
- Lock TTL: 120s（与最大流时长一致）
- 冲突响应: 429 E5810 "Streaming 请求冲突，请等待当前生成完成"

### 6.2 不同 use_case 并行

同一用户的不同 use_case 可并行（如一边 chat.respond 一边 report.generate），因 lock key 包含 use_case。

---

## 7. 性能目标

| 指标 | 目标 | 说明 |
|------|------|------|
| First Byte Time | < 500ms | 从请求到第一个 chunk |
| Token throughput | ≥ 30 tokens/s | 与 Provider 能力匹配 |
| Total latency | < 15s p95 | 对标 Charter 要求 |
| Memory per stream | < 512 KB | 避免 unbounded buffer |

---

## 8. 非流式 use case

以下 use case 不使用 streaming（output 较短，整体延迟 < 3s）：

| Use Case | Tokens | 延迟 | 模式 |
|----------|--------|------|------|
| community.review_content | 800 | < 2s | request-response |
| task.generate | 2,500 | < 3s | request-response |

仅 `strategy.generate`、`report.generate`、`chat.respond`、`market.interpret` 使用 streaming。

---

## 9. 后果

**正面**：
- 用户感知延迟从 10-15s 降低到 < 500ms（首 token）
- 与现有 SSE 基础设施（CC-04）和前端 Island 架构（M-01）对齐
- 并发锁防止资源浪费

**负面**：
- 增加了客户端复杂度（需处理 stream 重组、错误恢复、部分内容渲染）
- Schema 校验延迟到流结束（无法实时验证）
- Provider fallback 在 mid-stream 场景下体验可能不平滑

---

## 10. Open Questions

| OQ-ID | 问题 | 当前立场 | 预计评估时间 |
|---|------|------|------|
| OQ-07-01 | 是否需要支持客户端"继续生成"（resume interrupted stream） | v3 不支持；断连后需重新请求 | M3+ |
| OQ-07-02 | Streaming lock 是否需要持久化（Redis）还是 in-memory 足够 | v3 单实例 in-memory；多实例部署时需 Redis | M2+ |
