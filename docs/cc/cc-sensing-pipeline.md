# CC-23: Market-Driven Sensing Pipeline

> **关联文档**: [M-06 Market Intelligence](../modules/module-market-intelligence.md) · [M-04 Task](../modules/module-tactic-task.md) · [CC-22 Task Generation](cc-task-generation-orchestration.md)

## 1. Purpose

定义从市场数据采集到触发任务生成的感知管线，包括各 sensor 的职责、触发条件和延迟 SLA。

## 2. Pipeline Architecture

```
External APIs (FMP, Finnhub, AlphaVantage, ...)
    ↓ (L3 Adapter)
Market Module (marketAdapters.fetch*)
    ↓ (upsert to DB)
Market Sensor (buildMarketContext)
    ↓
Portfolio Sensor (buildPortfolioContext)
    ↓
User Context Sensor (buildUserContext)
    ↓
Trigger Evaluator (shouldGenerateTasks?)
    ↓ (if yes)
Task Generation Orchestrator V2
    ↓
DailyTask creation → domain event
```

## 3. Sensors

| Sensor | File | 输入 | 输出 | SLA |
|--------|------|------|------|-----|
| Market Sensor | `services/sensors/market-sensor.ts` | MarketSnapshot, News, Sentiment | MarketContext | < 5s |
| Portfolio Sensor | `services/sensors/portfolio-sensor.ts` | Portfolios, Positions | PortfolioContext (drift, concentration) | < 2s |
| User Context Sensor | `services/sensors/user-context-sensor.ts` | User tasks, intents, memory | UserContext (completion rate, recent activity) | < 2s |
| Snapshot Manager | `services/sensors/snapshot-manager.ts` | All contexts | Persisted snapshot for replay | < 1s |

## 4. Trigger Conditions

| Trigger | 条件 | 冷却期 |
|---------|------|--------|
| Portfolio Drift | 任何资产偏离目标 > PORTFOLIO_DRIFT_THRESHOLD_PCT (5%) | 5 min |
| Market Regime Change | volatility_regime 变更 | 15 min |
| Earnings Event | earningsDate within 3 days | 24h |
| Concentration Alert | 单一股票 > PORTFOLIO_SINGLE_STOCK_ALERT_PCT (15%) | 24h |

## 5. Event Integration

- **Subscribes to**: `portfolio.updated`, `portfolio.position_added`, `portfolio.position_removed`, `market.regime.changed`, `strategy.activated`, `goal.updated`
- **Publishes**: `task.generated` (via orchestrator)
- **Feature Gate**: `feature_flag: task_generation_v2`

## 6. Code Location

| Component | Path |
|-----------|------|
| All sensors | `apps/api/src/services/sensors/` |
| Trigger evaluator | `apps/api/src/services/sensors/trigger-evaluator.ts` |
| Subscriber registration | `apps/api/src/events/sensing-subscribers.ts` |
