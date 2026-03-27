#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════
# T15-01: API Performance Baseline — autocannon benchmark suite
#
# Usage:
#   1. Start the API server: cd apps/api && pnpm dev
#   2. Run this script:      ./benchmarks/run-baseline.sh
#
# Output: benchmarks/baseline-v0.14.json
# ═══════════════════════════════════════════════════════════════════

set -euo pipefail

API_BASE="${API_BASE:-http://localhost:3001}"
DURATION="${DURATION:-10}"        # seconds per endpoint (30 for full run)
CONNECTIONS="${CONNECTIONS:-50}"   # concurrent connections (100 for full run)
OUTPUT_DIR="$(cd "$(dirname "$0")" && pwd)"
OUTPUT_FILE="$OUTPUT_DIR/baseline-v0.14.json"

echo "╔══════════════════════════════════════════════╗"
echo "║  IntelliInvest v0.14 — API Benchmark Suite   ║"
echo "╠══════════════════════════════════════════════╣"
echo "║  Target:      $API_BASE"
echo "║  Duration:    ${DURATION}s per endpoint"
echo "║  Connections: $CONNECTIONS"
echo "╚══════════════════════════════════════════════╝"
echo ""

# Check server is running
if ! curl -sf "$API_BASE/v3/health" > /dev/null 2>&1; then
  echo "ERROR: API server not running at $API_BASE"
  echo "Start it with: cd apps/api && pnpm dev"
  exit 1
fi

RESULTS="{"

# ─── 1. GET /v3/health ───────────────────────────────────────────
echo "▶ [1/5] GET /v3/health (target: p95 < 5ms, RPS > 10K)"
HEALTH=$(npx autocannon -d "$DURATION" -c "$CONNECTIONS" -j "$API_BASE/v3/health" 2>/dev/null)
HEALTH_P95=$(echo "$HEALTH" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.latency.p95)")
HEALTH_RPS=$(echo "$HEALTH" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.requests.average)")
echo "  p95: ${HEALTH_P95}ms | avg RPS: $HEALTH_RPS"
RESULTS="$RESULTS\"health\":{\"p95_ms\":$HEALTH_P95,\"avg_rps\":$HEALTH_RPS,\"target_p95\":5,\"target_rps\":10000},"

# ─── 2. POST /v3/identity/login (invalid creds — measures validation path) ───
echo "▶ [2/5] POST /v3/identity/login (target: p95 < 50ms, RPS > 500)"
LOGIN=$(npx autocannon -d "$DURATION" -c "$CONNECTIONS" -m POST \
  -H "Content-Type=application/json" \
  -b '{"email":"bench@test.com","password":"benchmarkpassword123"}' \
  -j "$API_BASE/v3/identity/login" 2>/dev/null)
LOGIN_P95=$(echo "$LOGIN" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.latency.p95)")
LOGIN_RPS=$(echo "$LOGIN" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.requests.average)")
echo "  p95: ${LOGIN_P95}ms | avg RPS: $LOGIN_RPS"
RESULTS="$RESULTS\"login\":{\"p95_ms\":$LOGIN_P95,\"avg_rps\":$LOGIN_RPS,\"target_p95\":50,\"target_rps\":500},"

# ─── 3. GET /v3/strategies (unauthenticated — measures 401 path) ─────────
echo "▶ [3/5] GET /v3/strategies (target: p95 < 30ms, RPS > 1K)"
STRAT=$(npx autocannon -d "$DURATION" -c "$CONNECTIONS" -j "$API_BASE/v3/strategies" 2>/dev/null)
STRAT_P95=$(echo "$STRAT" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.latency.p95)")
STRAT_RPS=$(echo "$STRAT" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.requests.average)")
echo "  p95: ${STRAT_P95}ms | avg RPS: $STRAT_RPS"
RESULTS="$RESULTS\"strategies\":{\"p95_ms\":$STRAT_P95,\"avg_rps\":$STRAT_RPS,\"target_p95\":30,\"target_rps\":1000},"

# ─── 4. POST /v3/chat/stream (unauthenticated — measures 401 path) ──────
echo "▶ [4/5] POST /v3/chat/stream (target: p95 < 200ms, RPS > 100)"
CHAT=$(npx autocannon -d "$DURATION" -c "$CONNECTIONS" -m POST \
  -H "Content-Type=application/json" \
  -b '{"message":"hello"}' \
  -j "$API_BASE/v3/chat/stream" 2>/dev/null)
CHAT_P95=$(echo "$CHAT" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.latency.p95)")
CHAT_RPS=$(echo "$CHAT" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.requests.average)")
echo "  p95: ${CHAT_P95}ms | avg RPS: $CHAT_RPS"
RESULTS="$RESULTS\"chat_stream\":{\"p95_ms\":$CHAT_P95,\"avg_rps\":$CHAT_RPS,\"target_p95\":200,\"target_rps\":100},"

# ─── 5. GET /v3/market/quotes (unauthenticated — measures 401 path) ──────
echo "▶ [5/5] GET /v3/market/quotes?symbols=AAPL (target: p95 < 100ms, RPS > 500)"
MARKET=$(npx autocannon -d "$DURATION" -c "$CONNECTIONS" -j "$API_BASE/v3/market/quotes?symbols=AAPL" 2>/dev/null)
MARKET_P95=$(echo "$MARKET" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.latency.p95)")
MARKET_RPS=$(echo "$MARKET" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.requests.average)")
echo "  p95: ${MARKET_P95}ms | avg RPS: $MARKET_RPS"
RESULTS="$RESULTS\"market_quotes\":{\"p95_ms\":$MARKET_P95,\"avg_rps\":$MARKET_RPS,\"target_p95\":100,\"target_rps\":500},"

# ─── Finalize JSON ────────────────────────────────────────────────
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
RESULTS="$RESULTS\"meta\":{\"version\":\"0.14.0\",\"timestamp\":\"$TIMESTAMP\",\"duration_s\":$DURATION,\"connections\":$CONNECTIONS}}"

echo "$RESULTS" | node -e "process.stdout.write(JSON.stringify(JSON.parse(require('fs').readFileSync(0,'utf8')),null,2))" > "$OUTPUT_FILE"

echo ""
echo "═══════════════════════════════════════════════"
echo "Baseline saved to: $OUTPUT_FILE"
echo "═══════════════════════════════════════════════"
