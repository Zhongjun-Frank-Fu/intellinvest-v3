/**
 * Chat Diagnostics — Lightweight diagnostic logger & symptom→cause mapping.
 *
 * Integrated with Chat Guardian for systematic issue triage.
 * Each symptom maps to a ranked list of probable causes with diagnostic commands.
 *
 * Usage:
 *   import { chatDiag } from './diagnostics';
 *   chatDiag.log('STREAM_FAIL', { traceId, userId, detail: err.message });
 *   chatDiag.diagnose('no-ai-response'); // returns DiagnosticResult
 */

// ─── Symptom → Cause Mapping ────────────────────────────────────────────────

export type SymptomId =
  | 'no-ai-response'
  | 'generic-fallback'
  | 'stream-stuck'
  | 'cards-missing'
  | 'cards-not-persisted'
  | 'sidebar-empty'
  | 'sidebar-crash'
  | 'auth-loop'
  | 'intent-miss'
  | 'state-stuck'
  | 'slow-response'
  | 'api-503'
  | 'api-401'
  | 'budget-exceeded';

export interface ProbableCause {
  rank: number;
  cause: string;
  category: DiagCategory;
  check: string;          // CLI command or API call to verify
  fix: string;            // Quick fix or mitigation
  severity: 'critical' | 'high' | 'medium' | 'low';
}

export type DiagCategory =
  | 'auth'
  | 'budget'
  | 'streaming'
  | 'intent'
  | 'cards'
  | 'state-machine'
  | 'api'
  | 'frontend'
  | 'infra';

export interface DiagnosticResult {
  symptom: SymptomId;
  description: string;
  causes: ProbableCause[];
  quickCheck: string;     // Single fastest diagnostic command
}

const SYMPTOM_MAP: Record<SymptomId, DiagnosticResult> = {

  'no-ai-response': {
    symptom: 'no-ai-response',
    description: 'AI returns no response or "How can I help you?" for all inputs',
    quickCheck: 'curl -s http://localhost:3001/v3/health/budget | python3 -c "import sys,json; d=json.load(sys.stdin); print(d)"',
    causes: [
      {
        rank: 1,
        cause: 'Token budget exceeded (use_case_daily_limit_exceeded)',
        category: 'budget',
        check: 'curl http://localhost:3001/v3/health/budget',
        fix: 'Increase AI_BUDGET_DAILY_TOKENS in .env or wait for daily reset',
        severity: 'critical',
      },
      {
        rank: 2,
        cause: 'OpenAI API key invalid or expired',
        category: 'api',
        check: 'grep OPENAI_API_KEY .env | head -1',
        fix: 'Rotate API key in .env and restart API',
        severity: 'critical',
      },
      {
        rank: 3,
        cause: 'AI provider not configured (orchestrator undefined)',
        category: 'api',
        check: 'curl http://localhost:3001/v3/health',
        fix: 'Set AI_PROVIDER and corresponding API key in .env',
        severity: 'high',
      },
      {
        rank: 4,
        cause: 'Intent not detected → no handler dispatched',
        category: 'intent',
        check: 'curl -X POST http://localhost:3001/v3/chat -H "Content-Type: application/json" -d \'{"message":"test"}\'',
        fix: 'Check semantic-evaluator.ts pattern coverage; add missing regex',
        severity: 'medium',
      },
    ],
  },

  'generic-fallback': {
    symptom: 'generic-fallback',
    description: 'Chat returns canned demo text instead of AI-generated response',
    quickCheck: 'Check browser console for "[auth] ensureAuth" status',
    causes: [
      {
        rank: 1,
        cause: 'apiReady=false — user not authenticated, auto-login failed',
        category: 'auth',
        check: 'Browser console: look for "[auth] ensureAuth: not authenticated"',
        fix: 'Verify demo account exists; check CORS cookies; restart API',
        severity: 'critical',
      },
      {
        rank: 2,
        cause: 'Stale closure — apiReadyRef not updated after auth completes',
        category: 'frontend',
        check: 'React DevTools: check ChatPanel state.apiReady',
        fix: 'Verify apiReadyRef.current = state.apiReady is in render path',
        severity: 'high',
      },
      {
        rank: 3,
        cause: 'API call failed → catch block returns demo fallback',
        category: 'api',
        check: 'Browser console: look for "[chat] API error, falling back to demo"',
        fix: 'Check API server logs; verify /v3/chat endpoint responds',
        severity: 'high',
      },
    ],
  },

  'stream-stuck': {
    symptom: 'stream-stuck',
    description: 'Chat shows "Thinking..." indefinitely, never completes',
    quickCheck: 'Browser console: look for "[chat] StreamNormalizer event:" entries',
    causes: [
      {
        rank: 1,
        cause: 'SSE fetch failed (CORS or network) — "Failed to fetch"',
        category: 'streaming',
        check: 'Browser console: "[chat] Stream error: Failed to fetch"',
        fix: 'In dev: expected (cross-origin); fallback to api.chat.send() should trigger. If not, check STREAM_CANCEL dispatch',
        severity: 'high',
      },
      {
        rank: 2,
        cause: 'STREAM_CANCEL not dispatched after stream error',
        category: 'frontend',
        check: 'React state: streaming=true but no SSE events flowing',
        fix: 'Verify STREAM_CANCEL action exists in reducer and is dispatched in stream.error handler',
        severity: 'high',
      },
      {
        rank: 3,
        cause: 'Budget exceeded during stream — SSE returns STREAM_ERROR',
        category: 'budget',
        check: 'curl http://localhost:3001/v3/health/budget | grep chat.respond',
        fix: 'Increase budget limit or wait for reset',
        severity: 'medium',
      },
      {
        rank: 4,
        cause: 'AI provider timeout (>30s response)',
        category: 'api',
        check: 'API logs: check for timeout errors',
        fix: 'Increase timeout or retry; check OpenAI status page',
        severity: 'medium',
      },
    ],
  },

  'cards-missing': {
    symptom: 'cards-missing',
    description: 'AI responds with text but no rich card is rendered',
    quickCheck: 'curl -X POST http://localhost:3001/v3/chat -d \'{"message":"Analyze AAPL"}\' | python3 -c "import sys,json; print(json.load(sys.stdin)[\'data\'].get(\'card_data\'))"',
    causes: [
      {
        rank: 1,
        cause: 'AI response JSON missing card_data field',
        category: 'api',
        check: 'Check API response for card_data presence',
        fix: 'Verify prompt spec includes card_data in output schema',
        severity: 'high',
      },
      {
        rank: 2,
        cause: 'Card type not registered in CardRenderer CARD_MAP',
        category: 'cards',
        check: 'grep card_type apps/web/src/islands/cards/CardRenderer.tsx',
        fix: 'Register new card type in CARD_MAP and create component',
        severity: 'medium',
      },
      {
        rank: 3,
        cause: 'card_data present but card_type not in CardData union type',
        category: 'cards',
        check: 'Check @intellinvest/contracts CardData type definition',
        fix: 'Add new card_type to contracts type + update CardRenderer',
        severity: 'medium',
      },
    ],
  },

  'cards-not-persisted': {
    symptom: 'cards-not-persisted',
    description: 'Cards render in active chat but disappear on page reload',
    quickCheck: 'SELECT card_data FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 5',
    causes: [
      {
        rank: 1,
        cause: 'addMessage() call missing cardData parameter',
        category: 'api',
        check: 'grep "addMessage" apps/api/src/modules/chat/routes.ts | grep -v cardData',
        fix: 'Add cardData: JSON.stringify(result.card_data) to all addMessage calls',
        severity: 'critical',
      },
      {
        rank: 2,
        cause: 'Streaming path does not persist messages (only SSE transport)',
        category: 'streaming',
        check: 'Verify /v3/chat/stream calls addMessage after stream completes',
        fix: 'Add persistence after SSE done event',
        severity: 'high',
      },
    ],
  },

  'sidebar-empty': {
    symptom: 'sidebar-empty',
    description: 'Chat sidebar shows no conversations',
    quickCheck: 'curl http://localhost:3001/v3/conversations?page=1&page_size=5 -b cookie.txt',
    causes: [
      {
        rank: 1,
        cause: 'Not authenticated — GET /conversations returns 401',
        category: 'auth',
        check: 'Browser network tab: check /v3/conversations response status',
        fix: 'Ensure auto-login completes before sidebar loads',
        severity: 'high',
      },
      {
        rank: 2,
        cause: 'API response format mismatch (data.conversations vs data[])',
        category: 'api',
        check: 'Check ChatSidebar.tsx parsing logic vs API response shape',
        fix: 'Use direct fetch + json.data array parsing',
        severity: 'medium',
      },
    ],
  },

  'sidebar-crash': {
    symptom: 'sidebar-crash',
    description: 'Chat sidebar renders then disappears or shows blank',
    quickCheck: 'Browser console: look for React error boundaries or uncaught exceptions',
    causes: [
      {
        rank: 1,
        cause: 'CSS visibility override (inline style beats Tailwind)',
        category: 'frontend',
        check: 'Inspect <aside> element: check for inline visibility/transform styles',
        fix: 'Remove inline styles; use Tailwind responsive classes only',
        severity: 'medium',
      },
      {
        rank: 2,
        cause: 'Field name mismatch (camelCase vs snake_case)',
        category: 'frontend',
        check: 'Console: check for "undefined" property access errors',
        fix: 'Align TypeScript types with API response field names',
        severity: 'medium',
      },
    ],
  },

  'auth-loop': {
    symptom: 'auth-loop',
    description: 'Page redirects to /login repeatedly or flickers between chat and login',
    quickCheck: 'Browser network: count redirects between /chat and /login',
    causes: [
      {
        rank: 1,
        cause: 'Auth guard races with auto-login — guard redirects before login completes',
        category: 'auth',
        check: 'Check if window.__authPromise is awaited by auth guard script',
        fix: 'Auth guard must await __authPromise before redirecting to /login',
        severity: 'critical',
      },
      {
        rank: 2,
        cause: 'Cookie not set (SameSite/Secure mismatch)',
        category: 'auth',
        check: 'curl -v /v3/identity/login 2>&1 | grep Set-Cookie',
        fix: 'Ensure SameSite=Lax for same-site dev; SameSite=None+Secure for cross-site',
        severity: 'high',
      },
    ],
  },

  'intent-miss': {
    symptom: 'intent-miss',
    description: 'User message not matched to any intent; AI gives generic response',
    quickCheck: 'curl http://localhost:3001/v3/health/intent-misses?days=1',
    causes: [
      {
        rank: 1,
        cause: 'Regex patterns in semantic-evaluator.ts insufficient coverage',
        category: 'intent',
        check: 'Check intent-patterns.json for message pattern match',
        fix: 'Add new pattern to intent-patterns.json; re-run eval',
        severity: 'medium',
      },
      {
        rank: 2,
        cause: 'Language mismatch (CJK input not matched by English patterns)',
        category: 'intent',
        check: 'curl /v3/health/intent-misses?days=1 | check language_breakdown',
        fix: 'Add CJK patterns to semantic-evaluator.ts detectIntentServer()',
        severity: 'medium',
      },
    ],
  },

  'state-stuck': {
    symptom: 'state-stuck',
    description: 'HSM state machine stuck in non-idle state; subsequent messages fail',
    quickCheck: 'Check _session_state.core_state in API response',
    causes: [
      {
        rank: 1,
        cause: 'completeResponse() not called — trail not archived',
        category: 'state-machine',
        check: 'Check _state_trail.completed in response',
        fix: 'Verify transition-engine.ts completeResponse() is called for all paths',
        severity: 'high',
      },
      {
        rank: 2,
        cause: 'Tool execution timeout — state stuck in WAITING_TOOL',
        category: 'state-machine',
        check: 'Check sessionState.pending_tool_call in DB',
        fix: 'Tool executor should timeout and reset to IDLE after max wait',
        severity: 'medium',
      },
    ],
  },

  'slow-response': {
    symptom: 'slow-response',
    description: 'AI takes >10s to respond',
    quickCheck: 'curl http://localhost:3001/v3/health/budget (check latency field)',
    causes: [
      {
        rank: 1,
        cause: 'OpenAI API latency spike',
        category: 'infra',
        check: 'Check https://status.openai.com/',
        fix: 'Wait or switch to fallback provider',
        severity: 'medium',
      },
      {
        rank: 2,
        cause: 'SlidingWindow compression adding latency (extra AI call)',
        category: 'streaming',
        check: 'API logs: check for compress_history calls',
        fix: 'Disable FF_V013_SLIDING_WINDOW temporarily',
        severity: 'low',
      },
    ],
  },

  'api-503': {
    symptom: 'api-503',
    description: 'API returns 503 Service Unavailable',
    quickCheck: 'curl http://localhost:3001/v3/health',
    causes: [
      {
        rank: 1,
        cause: 'AI orchestrator not initialized (no API keys)',
        category: 'api',
        check: 'grep AI_PROVIDER .env && grep OPENAI_API_KEY .env',
        fix: 'Set valid API keys in .env and restart',
        severity: 'critical',
      },
    ],
  },

  'api-401': {
    symptom: 'api-401',
    description: 'API returns 401 Unauthorized',
    quickCheck: 'curl -v http://localhost:3001/v3/identity/me -b cookie.txt',
    causes: [
      {
        rank: 1,
        cause: 'JWT token expired or missing',
        category: 'auth',
        check: 'Check cookie expiry; try re-login',
        fix: 'Re-authenticate; verify JWT_SECRET in .env',
        severity: 'high',
      },
    ],
  },

  'budget-exceeded': {
    symptom: 'budget-exceeded',
    description: 'Budget check blocks AI calls',
    quickCheck: 'curl http://localhost:3001/v3/health/budget',
    causes: [
      {
        rank: 1,
        cause: 'Per-use-case daily limit reached (chat.respond: 5M)',
        category: 'budget',
        check: 'curl /v3/health/budget | check use_cases[].usage_pct',
        fix: 'Increase limit in checker.ts or wait for midnight reset',
        severity: 'critical',
      },
      {
        rank: 2,
        cause: 'Global daily limit reached',
        category: 'budget',
        check: 'curl /v3/health/budget | check global.usage_pct',
        fix: 'Increase AI_BUDGET_DAILY_TOKENS in .env',
        severity: 'critical',
      },
    ],
  },
};

// ─── Diagnostic Event Log ───────────────────────────────────────────────────

export type DiagEventType =
  | 'AUTH_FAIL'
  | 'AUTH_AUTO_LOGIN'
  | 'BUDGET_WARN'
  | 'BUDGET_EXCEEDED'
  | 'STREAM_START'
  | 'STREAM_FAIL'
  | 'STREAM_FALLBACK'
  | 'INTENT_MISS'
  | 'INTENT_LOW_CONF'
  | 'CARD_RENDER_FAIL'
  | 'CARD_PERSIST_FAIL'
  | 'STATE_STUCK'
  | 'STATE_TRANSITION'
  | 'API_ERROR'
  | 'API_TIMEOUT'
  | 'TOOL_TIMEOUT'
  | 'HEALTH_CHECK_FAIL';

interface DiagEvent {
  ts: number;
  type: DiagEventType;
  traceId?: string;
  userId?: string;
  detail?: string;
  metadata?: Record<string, unknown>;
}

const MAX_LOG_SIZE = 500;
const diagLog: DiagEvent[] = [];

// ─── Public API ─────────────────────────────────────────────────────────────

export const chatDiag = {
  /**
   * Log a diagnostic event. Non-blocking, in-memory ring buffer.
   */
  log(type: DiagEventType, ctx?: Partial<Omit<DiagEvent, 'ts' | 'type'>>) {
    const event: DiagEvent = { ts: Date.now(), type, ...ctx };
    diagLog.push(event);
    if (diagLog.length > MAX_LOG_SIZE) diagLog.shift();
  },

  /**
   * Look up a symptom and return ranked probable causes.
   */
  diagnose(symptom: SymptomId): DiagnosticResult | null {
    return SYMPTOM_MAP[symptom] ?? null;
  },

  /**
   * Get all symptoms for a category.
   */
  byCategory(category: DiagCategory): DiagnosticResult[] {
    return Object.values(SYMPTOM_MAP).filter(d =>
      d.causes.some(c => c.category === category),
    );
  },

  /**
   * Get recent diagnostic events, optionally filtered.
   */
  getLog(filter?: { type?: DiagEventType; since?: number; limit?: number }): DiagEvent[] {
    let result = diagLog;
    if (filter?.type) result = result.filter(e => e.type === filter.type);
    if (filter?.since) { const s = filter.since; result = result.filter(e => e.ts >= s); }
    if (filter?.limit) result = result.slice(-filter.limit);
    return result;
  },

  /**
   * Get a summary of recent diagnostic events grouped by type.
   */
  summary(windowMs = 3600_000): Record<DiagEventType, number> {
    const since = Date.now() - windowMs;
    const counts = {} as Record<string, number>;
    for (const e of diagLog) {
      if (e.ts >= since) counts[e.type] = (counts[e.type] ?? 0) + 1;
    }
    return counts as Record<DiagEventType, number>;
  },

  /**
   * Auto-diagnose based on recent events — returns top 3 likely symptoms.
   */
  autoDiagnose(): Array<{ symptom: SymptomId; confidence: number; recentEvents: number }> {
    const summary = this.summary(600_000); // 10 min window
    const signals: Array<{ symptom: SymptomId; confidence: number; recentEvents: number }> = [];

    if (summary.BUDGET_EXCEEDED) {
      signals.push({ symptom: 'budget-exceeded', confidence: 0.95, recentEvents: summary.BUDGET_EXCEEDED });
    }
    if (summary.AUTH_FAIL && !summary.AUTH_AUTO_LOGIN) {
      signals.push({ symptom: 'auth-loop', confidence: 0.9, recentEvents: summary.AUTH_FAIL });
    }
    if (summary.STREAM_FAIL) {
      signals.push({ symptom: 'stream-stuck', confidence: 0.85, recentEvents: summary.STREAM_FAIL });
    }
    if (summary.INTENT_MISS && summary.INTENT_MISS > 3) {
      signals.push({ symptom: 'intent-miss', confidence: 0.7, recentEvents: summary.INTENT_MISS });
    }
    if (summary.STATE_STUCK) {
      signals.push({ symptom: 'state-stuck', confidence: 0.8, recentEvents: summary.STATE_STUCK });
    }
    if (summary.API_ERROR) {
      signals.push({ symptom: 'no-ai-response', confidence: 0.75, recentEvents: summary.API_ERROR });
    }
    if (summary.CARD_PERSIST_FAIL) {
      signals.push({ symptom: 'cards-not-persisted', confidence: 0.9, recentEvents: summary.CARD_PERSIST_FAIL });
    }

    return signals.sort((a, b) => b.confidence - a.confidence).slice(0, 3);
  },

  /** All known symptoms */
  get symptoms(): SymptomId[] {
    return Object.keys(SYMPTOM_MAP) as SymptomId[];
  },
};
