# Strategy Symbol Universe — Iteration Roadmap

## Current State (v2.0.0)

The symbol universe for each strategy is derived from the AI-generated `asset_allocation.allocations[].symbols` array. The tactic generation system enforces that every buy/sell/monitor tactic maps to a concrete ticker from this universe.

### How Symbols Flow Through the System

```
User Profile (risk, horizon, preferences)
  → AI Strategy Generation (selects strategy_type + symbols per allocation bucket)
    → asset_allocation.allocations[].symbols = ["VTI", "SPY", "BND", ...]
      → extractSymbolUniverse() extracts all tickers into a flat set
        → Tactic Generation receives symbol_universe as input
          → Each tactic.target_asset must reference a symbol from this universe
            → Tasks inherit target_asset from their parent tactic
```

### Current Symbol Selection Logic

- AI selects symbols based on asset class and user profile
- Typical universe: 5-15 symbols across ETFs and individual stocks
- No validation against a master symbol list (Phase 1 limitation)
- Primary ticker in backtest_config must be from the largest allocation bucket

---

## Phase 1: Broad ETF Universe (Current)

**Scope**: Major US-listed ETFs and large-cap stocks

**Typical outputs by strategy type**:

| Strategy Type | Conservative | Moderate | Aggressive |
|---|---|---|---|
| sma_crossover | VTI, BND, VXUS | SPY, QQQ, BND | QQQ, ARKK, TQQQ |
| macd | SPY, AGG, VEA | SPY, QQQ, EFA | QQQ, SOXX, SMH |
| rsi | VTI, BND, GLD | SPY, IWM, TLT | QQQ, ARKK, MSTR |
| bollinger | VTI, BND, VNQ | SPY, QQQ, XLF | QQQ, NVDA, TSLA |
| momentum | SPY, VGT, BND | QQQ, SOXX, XLK | TQQQ, SOXL, UPRO |
| mean_reversion | VTI, AGG, GLD | SPY, XLF, XLE | QQQ, MSTR, COIN |
| dual_thrust | SPY, QQQ | QQQ, IWM | TQQQ, SOXL |
| turtle | SPY, QQQ, GLD | SPY, QQQ, CL=F | QQQ, BTC-USD, GLD |

**Limitations**:
- No real-time symbol validation
- AI may hallucinate tickers
- No sector/market-cap constraints enforced

---

## Phase 2: Validated Symbol Registry (Planned)

**Goal**: Introduce a server-side symbol registry that validates AI outputs

### Changes
1. Add `symbol_registry` table: `(ticker, name, asset_class, sector, market_cap_tier, exchange, is_etf, is_active)`
2. Seed with ~500 most liquid US ETFs + top 200 stocks by market cap
3. Post-process AI output: validate every symbol against registry, replace unknowns with closest match
4. Add API endpoint: `GET /v3/symbols/search?q=tech&class=etf` for frontend autocomplete

### Benefits
- Eliminates hallucinated tickers
- Enables symbol search in refine UI
- Foundation for real market data integration

---

## Phase 3: User-Customizable Universe (Planned)

**Goal**: Let users override AI-selected symbols

### Changes
1. Add `strategy_symbol_overrides` table: `(strategy_version_id, ticker, action: 'include'|'exclude')`
2. Frontend: Symbol Universe editor in strategy detail page (add/remove tickers)
3. On override: re-trigger tactic generation with updated universe
4. Preserve user overrides across refinements

### Benefits
- Users can add stocks they already own
- Users can exclude sectors (ESG, sin stocks)
- Personalized tactical recommendations

---

## Phase 4: Dynamic Universe Expansion (Future)

**Goal**: Auto-expand universe based on market signals

### Ideas
- Screener integration: add symbols matching strategy criteria (e.g., RSI < 30 for mean_reversion)
- Sector rotation: swap sector ETFs based on macro signals
- Earnings calendar: temporarily add stocks with upcoming catalysts
- Peer comparison: suggest similar tickers to user's favorites

---

## Key Design Decisions

1. **Symbols live in `asset_allocation`, not a separate field** — they are part of the allocation structure, not a standalone concept. This ensures consistency: if you change allocation, symbols update too.

2. **Tactics are per-symbol** — every actionable tactic targets a specific ticker. Portfolio-level actions (rebalance, research) have `target_asset: null`.

3. **Refinement preserves or updates symbols** — when refining, the AI may change symbols if allocation changes. The `extractSymbolUniverse()` function always re-derives the universe from the latest allocation.

4. **Backtest primary_ticker must be in the universe** — this is enforced by the prompt, not by code (Phase 1). Phase 2 will add server-side validation.
