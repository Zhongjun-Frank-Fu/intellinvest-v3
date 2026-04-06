# CC-01: System Context

> **关联文档**: [Charter §8](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [Module Spec Index](../modules/MODULE_SPEC_INDEX.md) · [CC Spec Index](CC_SPEC_INDEX.md) · [ADR-001 Deployment Topology](../adr/ADR-001-deployment-topology.md)

> 本文档定义 IntelliInvestment v3 的系统上下文边界，包括所有外部系统交互与内部模块拓扑。

---

## 1. 系统上下文图（Level 0）

```
                            ┌──────────────┐
                            │   End User   │
                            │  (Browser)   │
                            └──────┬───────┘
                                   │ HTTPS
                                   ▼
┌──────────────────────────────────────────────────────────────────┐
│                    Cloudflare Edge Layer                         │
│                                                                  │
│  ┌──────────────────┐    ┌───────────────────┐                  │
│  │ Cloudflare Pages │    │ Cloudflare Workers │                  │
│  │ (Static + SSR)   │    │ (Edge Logic)       │                  │
│  └────────┬─────────┘    └────────┬──────────┘                  │
│           └──────────┬───────────┘                              │
│                      │                                           │
├──────────────────────┼───────────────────────────────────────────┤
│                      ▼                                           │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              IntelliInvestment Platform                    │  │
│  │                                                           │  │
│  │  ┌─────────┐ ┌─────────┐ ┌────────┐ ┌──────────────┐    │  │
│  │  │ Web App │ │ API/BFF │ │  AI    │ │  Business    │    │  │
│  │  │ (Astro  │ │(Fastify)│ │ Orch.  │ │  Modules     │    │  │
│  │  │ +React) │ │         │ │        │ │              │    │  │
│  │  └─────────┘ └─────────┘ └────────┘ └──────────────┘    │  │
│  │                                                           │  │
│  │  ┌──────────────────────────────────────────────────┐    │  │
│  │  │              Data Layer                           │    │  │
│  │  │  Database · Cache · Audit Store                   │    │  │
│  │  └──────────────────────────────────────────────────┘    │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
         │              │              │              │
         ▼              ▼              ▼              ▼
  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐
  │ LLM APIs   │ │ Broker APIs│ │Market Data │ │ Messaging  │
  │ (OpenAI,   │ │ (Alpaca,   │ │ APIs       │ │ APIs       │
  │  Anthropic)│ │  future)   │ │            │ │ (Gmail,    │
  └────────────┘ └────────────┘ └────────────┘ │  WhatsApp) │
                                ┌────────────┐ └────────────┘
                                │ News APIs  │
                                └────────────┘
```

---

## 2. 外部系统接口清单

### 2.1 用户端

| 接口         | 协议    | 方向     | 说明                     |
| ------------ | ------- | -------- | ------------------------ |
| Browser      | HTTPS   | 双向     | Web App 的唯一用户入口   |

### 2.2 AI Provider

| 接口         | 协议    | 方向     | 说明                               |
| ------------ | ------- | -------- | ---------------------------------- |
| OpenAI API   | HTTPS   | 出站     | GPT-4o / GPT-4o-mini              |
| Anthropic API| HTTPS   | 出站     | Claude Sonnet / Opus               |
| (扩展)       | HTTPS   | 出站     | 未来 provider                      |

**适配方式**：通过 AI Orchestration Module 的 Provider Adapter 层统一适配。

### 2.3 Broker API

| 接口         | 协议    | 方向     | 说明                               |
| ------------ | ------- | -------- | ---------------------------------- |
| Alpaca API   | HTTPS   | 双向     | Paper/Live trading，账户同步       |
| (扩展)       | HTTPS   | 双向     | 未来 broker                        |

**适配方式**：通过 Connector Hub Module 的 Broker Adapter 统一适配。

### 2.4 Market Data API

| 接口             | 协议    | 方向     | 说明                           |
| ---------------- | ------- | -------- | ------------------------------ |
| Alpha Vantage    | HTTPS   | 入站     | 市场价格、技术指标             |
| Yahoo Finance    | HTTPS   | 入站     | 备选数据源                     |
| (扩展)           | HTTPS   | 入站     | 未来数据源                     |

### 2.5 News API

| 接口             | 协议    | 方向     | 说明                           |
| ---------------- | ------- | -------- | ------------------------------ |
| NewsAPI          | HTTPS   | 入站     | 财经新闻                       |
| (扩展)           | HTTPS   | 入站     | 未来新闻源                     |

### 2.6 Messaging API

| 接口             | 协议    | 方向     | 说明                           |
| ---------------- | ------- | -------- | ------------------------------ |
| Gmail API        | HTTPS   | 出站     | 邮件通知                       |
| WhatsApp API     | HTTPS   | 出站     | 消息通知                       |
| (扩展)           | HTTPS   | 出站     | 未来通知渠道                   |

---

## 3. 内部模块拓扑图（Level 1）

```
┌─────────────────────────────────────────────────────────────────────┐
│                        apps/web (Astro + React)                     │
│                                                                     │
│  Landing · Education · Dashboard · Chat · Strategy · Tasks          │
│  Portfolio · Reports · Community · Settings                         │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ HTTP API calls
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        apps/api (Fastify)                           │
│                                                                     │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐              │
│  │ Identity │ │ Strategy │ │ Tactic & │ │Portfolio │              │
│  │ & Access │ │          │ │ Task     │ │& Exec.   │              │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────┬─────┘              │
│       │            │            │            │                      │
│  ┌────▼────┐ ┌─────▼────┐ ┌────▼─────┐ ┌───▼──────┐              │
│  │ Market  │ │Reporting │ │Community │ │Connector │              │
│  │ Intel.  │ │          │ │          │ │Hub       │              │
│  └────┬────┘ └────┬─────┘ └────┬─────┘ └───┬──────┘              │
│       │           │            │            │                      │
│  ┌────▼───────────▼────────────▼────────────▼──────┐               │
│  │              Audit & Ops                         │               │
│  └──────────────────────────────────────────────────┘               │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
                    ┌───────────▼───────────┐
                    │   packages/ai         │
                    │   (AI Orchestrator)    │
                    └───────────┬───────────┘
                                │
                    ┌───────────▼───────────┐
                    │   packages/domain     │
                    │   packages/contracts  │
                    │   packages/connectors │
                    └───────────────────────┘
```

---

## 4. 通信矩阵

### 4.1 Web → API 通信

| 通信       | 协议     | 认证           | 数据格式         |
| ---------- | -------- | -------------- | ---------------- |
| REST API   | HTTPS    | JWT Bearer     | JSON (typed)     |
| WebSocket  | WSS      | JWT on connect | JSON events      |

### 4.2 API 内部模块间通信

| 通信             | 协议          | 说明                         |
| ---------------- | ------------- | ---------------------------- |
| 同步调用         | 直接函数调用  | 同一进程内，通过 typed interface |
| 异步事件         | EventEmitter  | 初期；后续可迁移到持久队列   |

### 4.3 API → External 通信

| 通信         | 协议    | 认证              | 超时   | 重试     |
| ------------ | ------- | ----------------- | ------ | -------- |
| LLM API      | HTTPS   | API Key (header)  | 30s    | 2次      |
| Broker API   | HTTPS   | OAuth2 / API Key  | 10s    | 3次      |
| Market Data  | HTTPS   | API Key           | 5s     | 2次      |
| News API     | HTTPS   | API Key           | 5s     | 1次      |
| Messaging    | HTTPS   | OAuth2 / API Key  | 10s    | 2次      |

---

## 5. 安全边界

```
┌─────────────────────────────────────────────┐
│            Public Zone (Internet)            │
│                                             │
│  User Browser ◄──► Cloudflare Edge          │
└─────────────────────┬───────────────────────┘
                      │ (TLS termination)
┌─────────────────────▼───────────────────────┐
│          DMZ (Edge Functions)                │
│                                             │
│  Rate limiting · CORS · JWT validation      │
│  Static asset serving                       │
└─────────────────────┬───────────────────────┘
                      │
┌─────────────────────▼───────────────────────┐
│         Private Zone (API + Data)            │
│                                             │
│  Fastify API · Business Logic · Database    │
│  AI Orchestrator · Connector Hub            │
│                                             │
│  Secrets: env vars, never in frontend       │
│  DB: not directly accessible from internet  │
└─────────────────────────────────────────────┘
```

### 安全规则

| 规则                               | 边界                     |
| ---------------------------------- | ------------------------ |
| API Keys (LLM, Broker, etc.)      | 仅 Private Zone          |
| JWT Secret                         | 仅 Private Zone          |
| Database credentials               | 仅 Private Zone          |
| User JWT token                     | DMZ + Private Zone       |
| 静态资产                           | Public Zone              |

---

## 6. 数据流向概览

### 6.1 写入方向（用户动作 → 持久化）

```
Browser → Cloudflare Edge → Fastify API → Business Module → Database
                                              │
                                              └──> Audit Module → Audit Store
```

### 6.2 读取方向（持久化 → 用户展示）

```
Database → Business Module → Fastify API → Cloudflare Edge → Browser
```

### 6.3 AI 调用方向

```
Business Module → AI Orchestrator → Provider Adapter → LLM API
                                                          │
LLM API response → Provider Adapter → Schema Validator → AI Orchestrator
                                                              │
                                          AIRun trace → Audit Store
                                          typed output → Business Module
```

### 6.4 外部同步方向

```
Scheduler / User trigger → Connector Hub → External API
                                               │
External API response → Connector Hub → Business Module → Database
                              │
                              └──> ConnectorAction → Audit Store
```
