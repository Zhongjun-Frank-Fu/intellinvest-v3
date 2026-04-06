# IntelliInvest Database Maintenance Audit Report

**Date:** 2026-04-05
**Database:** `intellinvest-v3/dev.db` (SQLite)
**File Size:** 387.1 MB

---

## Table Inventory

### Large Tables

| Table | Rows | Date Range | Notes |
|-------|------|------------|-------|
| `ohlcv_bars` | 1,641,696 | 2010-01-04 ~ 2026-04-02 | 99%+ of DB size |
| `ai_runs` | 911 | 2026-03-18 ~ 2026-04-05 | AI telemetry |
| `domain_events` | 900 | 2026-03-25 ~ 2026-04-06 | 878 api_request |
| `stock_quotes` | 686 | 2026-03-24 ~ 2026-04-06 | 17 stale |
| `company_profiles` | 655 | 2026-04-05 | No duplicates |
| `conversation_messages` | 611 | 2026-03-24 ~ 2026-04-05 | No orphans |
| `conversations` | 109 | All active | 75 stale (>5 days) |
| `market_movers` | 126 | 2026-03-24 ~ 2026-03-31 | Missing April |

### Empty Tables (19)

ai_task_runs, analyst_ratings, connector_accounts, connector_actions,
earnings_calendar, economic_indicators, embeddings, eval_results, eval_runs,
feature_flags, financial_statements, portfolio_snapshots, prompt_versions,
published_strategies, reports, semantic_context_snapshots,
semantic_feedback_signals, strategy_clones, strategy_reviews

### Missing Schema Tables (9)

form_cages, user_behavior_events, strategy_feature_vectors,
user_preference_vectors, user_memory_profiles, task_generation_runs,
candidate_tasks, task_evidence_refs, constraint_violations

---

## OHLCV Source Breakdown

| Source | Rows | % | Date Range | Symbols |
|--------|------|---|------------|---------|
| kaggle:nyse | 851,264 | 52% | 2010 ~ 2016 | 501 |
| kaggle:sp500-daily | 575,605 | 35% | 2020 ~ 2026 | 499 |
| kaggle:sp500 | 213,332 | 13% | 2020 ~ 2024 | 172 |
| metric_engine | 810 | <1% | 2025 ~ 2026 | 4 |
| backtest_api | 250 | <1% | 2025 ~ 2026 | 1 |
| strategy_backtest | 249 | <1% | 2025 ~ 2026 | 1 |
| fmp | 186 | <1% | 2026 | 3 |

---

## Archival Plan

### OHLCV kaggle:nyse (851K rows, ~201 MB)
- 345 symbols have newer data from other sources -> safe to archive
- 156 symbols exist only in kaggle:nyse -> archive with medium risk
- Export to archive_ohlcv_2010_2016.db, DELETE + VACUUM
- Expected savings: 387 MB -> ~186 MB

### Conversations
- 75 conversations inactive >5 days -> set status='archived'

### Retention Policies
- ai_runs: 90-day retention
- domain_events (audit.api_request): 30-day retention
- conversation_messages: archive with parent conversation

---

## Update Strategy

### Recommended Frequencies

| Data Type | Source | Frequency |
|-----------|--------|-----------|
| Stock Quotes | FMP/TwelveData | 15 min (market hours) |
| OHLCV Bars | FMP / kaggle sync | Daily after close |
| News Items | Finnhub/FMP | 30 min (market hours) |
| Market Movers | FMP | Daily after close |
| Sector Performance | FMP | Daily after close |
| Market Snapshots | Composite | 2x daily |
| Company Profiles | FMP | Weekly (Sunday) |
| Technical Indicators | TwelveData | Daily after close |

### Cron Schedule

```
# Market hours (Mon-Fri 9:30-16:00 ET)
*/15 9-16 * * 1-5    stock-quotes-refresh
*/30 9-16 * * 1-5    news-refresh

# After close (Mon-Fri)
30 18 * * 1-5         ohlcv-daily-append
35 18 * * 1-5         market-movers-refresh
40 18 * * 1-5         sector-performance-refresh
45 18 * * 1-5         market-snapshot-close
50 18 * * 1-5         technical-indicators-refresh
55 18 * * 1-5         sentiment-snapshot

# Market open
35 9 * * 1-5          market-snapshot-open

# Weekly (Sunday)
0 8 * * 0             company-profiles-refresh
0 9 * * 0             analyst-ratings-refresh

# Maintenance (Sunday night)
0 2 * * 0             conversation-archive
0 3 * * 0             domain-events-prune
0 4 * * 0             ai-runs-prune
```

---

## Priority Actions

### Immediate
1. Archive kaggle:nyse OHLCV -> -201 MB
2. Refresh sector_performance (12 days stale)
3. Refresh market_movers (5 days stale)
4. Archive 75 old conversations
5. Expand technical_indicators coverage

### Short-term
6. Daily OHLCV append automation
7. Stock quote 15-min refresh
8. Fill 2017-2019 OHLCV gap
9. Create 9 missing schema tables
10. Populate empty tables (analyst_ratings, earnings_calendar, etc.)
