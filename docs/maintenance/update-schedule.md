# Data Update Schedule

Standalone CLI script for periodic market data refresh, independent of the Fastify API server.

## Refresh Tasks

### `quotes` — Stock Quote Refresh

Refreshes cached stock quotes for all symbols that have OHLCV data in 2026.

- Reads distinct symbols from `ohlcv_bars` where `bar_date >= 2026-01-01`
- Fetches quotes in batches of 5 via `MarketAdapterManager.fetchQuotes()`
- Upserts results into `stock_quotes` (keyed by `symbol`)
- Reports: updated count, failed count, elapsed time

```bash
pnpm data:refresh --task=quotes
```

**When to run**: Every 15-60 minutes during market hours (9:30-16:00 ET weekdays).

---

### `ohlcv` — Daily OHLCV Bar Append

Appends today's daily OHLCV bars for the top 50 most-traded symbols.

- Ranks symbols by total volume in 2026 data, takes top 50
- Skips symbols that already have today's bar
- Fetches missing bars via `MarketAdapterManager.fetchHistoricalBars()`
- Upserts into `ohlcv_bars` (unique on `symbol + bar_date + timeframe`)
- Reports: new bars added, already-existed count, symbols checked

```bash
pnpm data:refresh --task=ohlcv
```

**When to run**: Once daily after market close (17:00-18:00 ET weekdays).

---

### `health` — Data Freshness Check

Quick diagnostic that checks the latest timestamps across key tables.

- Checks: `stock_quotes.updated_at`, `ohlcv_bars.bar_date`, `news_items.published_at`
- Reports row counts for each table
- Flags any data older than 24 hours as stale
- Returns exit code 1 if any critical data is stale (useful for monitoring alerts)

```bash
pnpm data:refresh --task=health
```

**When to run**: Every 4-6 hours, or as a post-condition after other refresh tasks.

---

## Recommended Cron Schedule

| Task | Schedule (cron) | Description |
|------|----------------|-------------|
| `quotes` | `*/30 9-16 * * 1-5` | Every 30 min, Mon-Fri 9 AM - 4 PM ET |
| `ohlcv` | `0 17 * * 1-5` | 5 PM ET weekdays (after market close) |
| `health` | `0 */6 * * *` | Every 6 hours, every day |

All times assume the server is set to US Eastern timezone, or you adjust the cron expressions accordingly.

---

## Setup: Linux / macOS (crontab)

```bash
# Edit crontab
crontab -e

# Add these lines (adjust path to your project root):
PROJECT=/home/deploy/intellinvest-v3

# Quotes refresh — every 30 min during market hours (ET)
*/30 9-16 * * 1-5  cd $PROJECT && pnpm data:refresh --task=quotes >> /var/log/intellinvest/quotes.log 2>&1

# OHLCV daily bars — 5 PM ET after market close
0 17 * * 1-5  cd $PROJECT && pnpm data:refresh --task=ohlcv >> /var/log/intellinvest/ohlcv.log 2>&1

# Health check — every 6 hours
0 */6 * * *  cd $PROJECT && pnpm data:refresh --task=health >> /var/log/intellinvest/health.log 2>&1
```

Create the log directory first:

```bash
sudo mkdir -p /var/log/intellinvest
sudo chown $(whoami) /var/log/intellinvest
```

---

## Setup: Windows (Task Scheduler)

1. Open **Task Scheduler** (`taskschd.msc`)
2. Click **Create Task** (not Basic Task)
3. Configure each task:

### Quotes Refresh Task

- **General**: Name = `IntelliInvest-QuoteRefresh`, Run whether user is logged on or not
- **Trigger**: Daily, repeat every 30 minutes for 7 hours, start at 9:30 AM
- **Action**: Start a program
  - Program: `cmd.exe`
  - Arguments: `/c cd /d C:\path\to\intellinvest-v3 && pnpm data:refresh --task=quotes >> logs\quotes.log 2>&1`

### OHLCV Refresh Task

- **General**: Name = `IntelliInvest-OHLCVRefresh`
- **Trigger**: Weekly, Mon-Fri at 5:00 PM
- **Action**: Same pattern, `--task=ohlcv`

### Health Check Task

- **General**: Name = `IntelliInvest-HealthCheck`
- **Trigger**: Daily, repeat every 6 hours for 24 hours
- **Action**: Same pattern, `--task=health`

---

## Data Source Priority and Fallback

The script uses `MarketAdapterManager` which implements priority-based failover with circuit breakers:

| Priority | Provider | Capabilities | Rate Limit |
|----------|----------|-------------|------------|
| 1 | Finnhub | Quotes, historical bars, news, sentiment | 60 req/min |
| 2 | FMP | Quotes, sectors, movers, historical OHLCV | 250 req/day (free) |
| 3 | Alpha Vantage | Sectors, movers | 25 req/day |
| 4 | TwelveData | Quotes (fallback), indicators, historical | 800 req/day |
| 5 | Massive | Quotes (last resort, delayed) | 5 req/min |
| fallback | Mock | All operations (synthetic data) | unlimited |

**Failover behavior**:

- Adapters are tried in priority order (lowest number first)
- If an adapter fails, the circuit breaker tracks consecutive failures
- After 5 consecutive failures, the circuit opens for 60 seconds (requests skip that adapter)
- A health check success (`runHealthChecks()`) resets the circuit
- Mock adapter is always registered as the last fallback, ensuring the script never hard-crashes on API outages

**Environment variables** used by adapters:

```env
MARKET_DATA_PROVIDER=live     # 'live' or 'mock'
FMP_API_KEY=your_key
TWELVE_DATA_API_KEY=your_key
FINNHUB_API_KEY=your_key
ALPHA_VANTAGE_API_KEY=your_key
MASSIVE_API_KEY=your_key
MARKETAUX_API_KEY=your_key
NEWSDATA_API_KEY=your_key
SQLITE_PATH=./dev.db          # path to SQLite database file
```

---

## Monitoring

The `health` task returns exit code 1 when data is stale, making it easy to integrate with monitoring:

```bash
# Example: alert via webhook on failure
pnpm data:refresh --task=health || curl -X POST https://hooks.example.com/alert -d '{"text":"IntelliInvest data stale!"}'
```

For production deployments, consider piping health check output to your observability stack (Datadog, Grafana, etc.).
