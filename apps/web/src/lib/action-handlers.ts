/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ACTION HANDLER REGISTRY — IntelliInvest AI Chat
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Centralized registry for handling data-action-type button clicks in chat
 * card responses. To add a new action type, call registerActionHandler().
 *
 * Usage from chat.astro:
 *   import { handleAction } from '../lib/action-handlers';
 *   chatContainer.addEventListener('click', (e) => {
 *     const btn = e.target.closest('[data-action-type]');
 *     if (btn) handleAction(btn.dataset.actionType, { btn, apiUrl, ... });
 *   });
 */

import type { CardPayload } from './card-data-store.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ActionContext {
  /** The button element that was clicked */
  btn: HTMLButtonElement;
  /** Base API URL (e.g., 'http://localhost:3001') */
  apiUrl: string;
  /** Headers for API calls (includes Authorization) */
  headers: Record<string, string>;
  /** Send a chat message (triggers AI response) */
  sendMessage?: (msg: string) => void;
  /** Show a toast notification */
  showToast?: (msg: string, type: 'success' | 'error' | 'info') => void;
  /** Full card_data from the card this button belongs to (from CardDataStore) */
  cardData?: CardPayload | null;
}

type ActionHandler = (ctx: ActionContext) => Promise<void>;

// ─── Registry ───────────────────────────────────────────────────────────────

const handlers = new Map<string, ActionHandler>();

/**
 * Register a handler for a data-action-type value.
 * To add a new action: call this at module load time.
 */
export function registerActionHandler(type: string, handler: ActionHandler): void {
  handlers.set(type, handler);
}

/**
 * Execute the handler for the given action type.
 * Returns a resolved promise if no handler is registered (no-op).
 */
export async function handleAction(type: string, ctx: ActionContext): Promise<void> {
  const handler = handlers.get(type);
  if (!handler) {
    console.warn(`[action-handlers] No handler for action type: ${type}`);
    ctx.btn.textContent = ctx.btn.dataset.originalText ?? '';
    ctx.btn.disabled = false;
    return;
  }
  return handler(ctx);
}

// ─── Helper ─────────────────────────────────────────────────────────────────

/** Extract text from nearby card header for context-aware messages */
function cardTitle(btn: HTMLElement): string {
  return btn.closest('[role="region"]')?.querySelector('h4')?.textContent?.replace(/.*—\s*/, '').trim() ?? '';
}

// ─── Built-in Handlers ──────────────────────────────────────────────────────

// Navigation
registerActionHandler('navigate', async (ctx) => {
  const href = ctx.btn.dataset.href;
  if (href && /^\/[^/]/.test(href)) {
    window.location.href = href;
  }
});

// Strategy: Activate
registerActionHandler('activate_strategy', async (ctx) => {
  const strategyId = ctx.btn.dataset.strategyId;
  if (!strategyId) return;
  const res = await fetch(`${ctx.apiUrl}/v3/strategies/${strategyId}/activate`, {
    method: 'PATCH', credentials: 'include', headers: ctx.headers,
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  ctx.btn.textContent = '\u2713 \u5DF2\u6FC0\u6D3B';
  ctx.btn.classList.add('opacity-70');
  ctx.showToast?.('\u7B56\u7565\u5DF2\u6FC0\u6D3B\uFF01', 'success');
});

// Strategy: Generate Tasks
registerActionHandler('generate_tasks', async (ctx) => {
  const strategyId = ctx.btn.dataset.strategyId;
  ctx.btn.textContent = '\u6B63\u5728\u751F\u6210...';
  ctx.btn.classList.add('opacity-70');

  // Use v2 pipeline (Context → Decompose → Validate → Score → Materialize)
  const res = await fetch(`${ctx.apiUrl}/v3/tasks/daily/generate-v2`, {
    method: 'POST', credentials: 'include', headers: ctx.headers,
    body: JSON.stringify({
      strategy_id: strategyId || undefined,
      trigger: 'user_chat_request',
      enable_llm: true,
    }),
  });
  if (!res.ok) {
    // Fallback to v1 if v2 fails
    if (strategyId) {
      const v1 = await fetch(`${ctx.apiUrl}/v3/strategies/${strategyId}/generate-tasks`, {
        method: 'POST', credentials: 'include', headers: ctx.headers,
      });
      if (!v1.ok) throw new Error(`API ${v1.status}`);
      const r1 = await v1.json();
      ctx.btn.textContent = `\u2713 ${r1.data?.tasks_generated ?? 0} tasks`;
      ctx.showToast?.(`\u5DF2\u751F\u6210 ${r1.data?.tasks_generated ?? 0} \u4E2A\u4EFB\u52A1`, 'success');
      return;
    }
    throw new Error(`API ${res.status}`);
  }
  const result = await res.json();
  const total = result.data?.total_tasks_created ?? 0;
  const runs = result.data?.runs?.length ?? 0;
  ctx.btn.textContent = `\u2713 ${total} tasks`;
  ctx.showToast?.(`V2 \u7BA1\u7EBF\u5DF2\u751F\u6210 ${total} \u4E2A\u4EFB\u52A1\uFF08${runs} runs\uFF09`, 'success');
});

// Task: Complete
registerActionHandler('complete_task', async (ctx) => {
  const taskId = ctx.btn.dataset.taskId;
  const taskTitle = ctx.btn.dataset.taskTitle ?? '\u4EFB\u52A1';
  if (!taskId) return;
  const res = await fetch(`${ctx.apiUrl}/v3/tasks/daily/${taskId}/complete`, {
    method: 'PATCH', credentials: 'include', headers: ctx.headers,
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  ctx.btn.textContent = '\u2713';
  ctx.btn.classList.add('opacity-70');
  const skipBtn = ctx.btn.parentElement?.querySelector('[data-action-type="skip_task"]') as HTMLButtonElement | null;
  if (skipBtn) { skipBtn.disabled = true; skipBtn.classList.add('opacity-30'); }
  const row = ctx.btn.closest('.flex.items-center');
  if (row) row.classList.add('opacity-60');
  ctx.showToast?.(`\u5DF2\u5B8C\u6210\u300C${taskTitle}\u300D\u2713`, 'success');
});

// Task: Skip
registerActionHandler('skip_task', async (ctx) => {
  const taskId = ctx.btn.dataset.taskId;
  const taskTitle = ctx.btn.dataset.taskTitle ?? '\u4EFB\u52A1';
  if (!taskId) return;
  const res = await fetch(`${ctx.apiUrl}/v3/tasks/daily/${taskId}/skip`, {
    method: 'PATCH', credentials: 'include', headers: ctx.headers,
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  ctx.btn.textContent = '\u23ED\uFE0F';
  ctx.btn.classList.add('opacity-70');
  const completeBtn = ctx.btn.parentElement?.querySelector('[data-action-type="complete_task"]') as HTMLButtonElement | null;
  if (completeBtn) { completeBtn.disabled = true; completeBtn.classList.add('opacity-30'); }
  const row = ctx.btn.closest('.flex.items-center');
  if (row) row.classList.add('opacity-60');
  ctx.showToast?.(`\u5DF2\u8DF3\u8FC7\u300C${taskTitle}\u300D\u23ED\uFE0F`, 'success');
});

// Strategy: Generate Tasks for Strategy (from task cards) — uses v2 pipeline
registerActionHandler('generate_tasks_for_strategy', async (ctx) => {
  const sId = ctx.btn.dataset.strategyId;
  if (!sId) return;
  ctx.btn.textContent = '\u6B63\u5728\u751F\u6210...';
  ctx.btn.classList.add('opacity-70');
  const res = await fetch(`${ctx.apiUrl}/v3/tasks/daily/generate-v2`, {
    method: 'POST', credentials: 'include', headers: ctx.headers,
    body: JSON.stringify({ strategy_id: sId, trigger: 'user_chat_request', enable_llm: true }),
  });
  if (!res.ok) {
    // Fallback to v1
    const v1 = await fetch(`${ctx.apiUrl}/v3/strategies/${sId}/generate-tasks`, {
      method: 'POST', credentials: 'include', headers: ctx.headers,
    });
    if (!v1.ok) throw new Error(`API ${v1.status}`);
    const r1 = await v1.json();
    ctx.btn.textContent = `\u2713 ${r1.data?.tasks_generated ?? 0} tasks`;
    ctx.showToast?.(`\u5DF2\u751F\u6210 ${r1.data?.tasks_generated ?? 0} \u4E2A\u4EFB\u52A1`, 'success');
    return;
  }
  const result = await res.json();
  const total = result.data?.total_tasks_created ?? 0;
  ctx.btn.textContent = `\u2713 ${total} tasks`;
  ctx.showToast?.(`\u5DF2\u751F\u6210 ${total} \u4E2A\u4EFB\u52A1`, 'success');
});

// Goal: Generate Strategy for Goal
registerActionHandler('generate_strategy_for_goal', async (ctx) => {
  const goalId = ctx.btn.dataset.goalId;
  if (!goalId) return;
  const goalTitle = cardTitle(ctx.btn);
  const msg = goalTitle
    ? `\u7ED9\u6211\u7684\u201C${goalTitle}\u201D\u76EE\u6807\u751F\u6210\u7B56\u7565`
    : '\u7ED9\u6211\u7684\u76EE\u6807\u751F\u6210\u7B56\u7565';
  ctx.btn.textContent = '\u6B63\u5728\u751F\u6210...';
  ctx.btn.classList.add('opacity-70');
  if (ctx.sendMessage) {
    ctx.sendMessage(msg);
  } else {
    ctx.showToast?.('\u8BF7\u5728\u8F93\u5165\u6846\u4E2D\u53D1\u9001\uFF1A' + msg, 'info');
  }
});

// Goal: Mark Achieved
registerActionHandler('mark_goal_achieved', async (ctx) => {
  const goalId = ctx.btn.dataset.goalId;
  if (!goalId) return;
  const title = cardTitle(ctx.btn) || '\u76EE\u6807';
  const msg = `\u6807\u8BB0\u201C${title}\u201D\u5B8C\u6210`;
  if (ctx.sendMessage) {
    ctx.sendMessage(msg);
  }
  ctx.btn.textContent = '\u2713 \u5DF2\u6807\u8BB0';
  ctx.btn.classList.add('opacity-70');
});

// Goal: View Goals
registerActionHandler('view_goals', async () => {
  window.location.href = '/goals';
});

// Goal: Edit Goal
registerActionHandler('edit_goal', async (ctx) => {
  const goalTitle = cardTitle(ctx.btn);
  if (goalTitle && ctx.sendMessage) {
    ctx.sendMessage(`\u4FEE\u6539\u201C${goalTitle}\u201D\u76EE\u6807`);
  }
});

// Goal: Check Progress
registerActionHandler('check_goal_progress', async (ctx) => {
  const goalTitle = cardTitle(ctx.btn);
  if (goalTitle && ctx.sendMessage) {
    ctx.sendMessage(`\u67E5\u770B\u201C${goalTitle}\u201D\u76EE\u6807\u7684\u8FDB\u5EA6`);
  }
});

// Report: View
registerActionHandler('view_report', async (ctx) => {
  const reportId = ctx.btn.dataset.reportId;
  window.location.href = reportId ? `/reports?id=${reportId}` : '/reports';
});

// Report: Export
registerActionHandler('export_report', async (ctx) => {
  ctx.btn.textContent = '\u5373\u5C06\u4E0A\u7EBF';
  ctx.btn.classList.add('opacity-70');
  ctx.showToast?.('PDF \u5BFC\u51FA\u529F\u80FD\u5373\u5C06\u4E0A\u7EBF', 'info');
});

// Report: Compare
registerActionHandler('compare_reports', async (ctx) => {
  ctx.btn.textContent = '\u6B63\u5728\u5BF9\u6BD4...';
  ctx.btn.classList.add('opacity-70');
  if (ctx.sendMessage) {
    ctx.sendMessage('\u5BF9\u6BD4\u6700\u8FD1\u7684\u62A5\u544A');
  }
});

// Report: Regenerate
registerActionHandler('regenerate_report', async (ctx) => {
  const reportType = ctx.btn.dataset.reportType ?? '\u5468\u62A5';
  ctx.btn.textContent = '\u6B63\u5728\u751F\u6210...';
  ctx.btn.classList.add('opacity-70');
  if (ctx.sendMessage) {
    ctx.sendMessage(`\u91CD\u65B0\u751F\u6210${reportType}`);
  }
});

// Chat: Reply (used by goal_refine_preview and similar cards)
registerActionHandler('chat_reply', async (ctx) => {
  const message = ctx.btn.dataset.message;
  if (message && ctx.sendMessage) {
    ctx.sendMessage(message);
  }
  ctx.btn.textContent = '\u2713';
  ctx.btn.classList.add('opacity-70');
});

// Goal: Detail (navigate to goal detail page)
registerActionHandler('goal_detail', async (ctx) => {
  const goalId = ctx.btn.dataset.goalId;
  if (goalId) {
    window.location.href = `/goals/detail?id=${goalId}`;
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// SMART ACTION HANDLERS — Use cardData from CardDataStore
// These handlers read structured data from the cached card payload to
// perform targeted API mutations without losing context.
// ═══════════════════════════════════════════════════════════════════════════

// Strategy Fitness → Apply Refinement (uses gap fixes as instructions)
registerActionHandler('apply_fitness_refinement', async (ctx) => {
  const strategyId = ctx.btn.dataset.strategyId;
  if (!strategyId) return;

  if (!ctx.cardData) {
    // Fallback: navigate to chat for manual refinement
    window.location.href = `/chat?intent=strategy-refine&strategy_id=${strategyId}`;
    return;
  }

  const gaps = (ctx.cardData.data.gaps ?? []) as Array<{ issue: string; fix: string; severity: string }>;
  const instructions = gaps.map(g => g.fix).join('; ');

  if (!instructions) {
    ctx.showToast?.('No refinement instructions found', 'info');
    return;
  }

  const res = await fetch(`${ctx.apiUrl}/v3/strategies/${strategyId}/refine`, {
    method: 'POST',
    credentials: 'include',
    headers: ctx.headers,
    body: JSON.stringify({
      instructions,
      risk_tolerance: 'unchanged',
      market_context: 'current market conditions',
    }),
  });

  if (!res.ok) throw new Error(`API ${res.status}`);

  ctx.btn.textContent = '\u2713 Refined';
  ctx.btn.classList.add('opacity-70');
  ctx.showToast?.('\u7B56\u7565\u5DF2\u6839\u636E fitness gaps \u7CBE\u5316', 'success');
});

// Goal Refine Preview → Apply Refinement (enriched confirmation)
registerActionHandler('apply_goal_refinement', async (ctx) => {
  if (!ctx.cardData) {
    // Fallback: send generic confirmation via chat
    ctx.sendMessage?.('\u786E\u8BA4\uFF0C\u5E94\u7528\u8FD9\u4E9B\u7CBE\u5316\u5EFA\u8BAE');
    ctx.btn.textContent = '\u2713';
    ctx.btn.classList.add('opacity-70');
    return;
  }

  const recommendations = (ctx.cardData.data.recommendations ?? []) as Array<{ title: string; description: string }>;
  const recSummary = recommendations.map((r) => r.title).join(', ');

  const message = recSummary
    ? `\u786E\u8BA4\uFF0C\u5E94\u7528\u8FD9\u4E9B\u7CBE\u5316\u5EFA\u8BAE: ${recSummary}`
    : '\u786E\u8BA4\uFF0C\u5E94\u7528\u8FD9\u4E9B\u7CBE\u5316\u5EFA\u8BAE';

  ctx.sendMessage?.(message);
  ctx.btn.textContent = '\u2713';
  ctx.btn.classList.add('opacity-70');
});

// Portfolio Optimize → Apply Trades (execute buy/sell from optimization)
registerActionHandler('apply_portfolio_optimization', async (ctx) => {
  const portfolioId = ctx.btn.dataset.portfolioId;
  if (!portfolioId || !ctx.cardData) {
    ctx.showToast?.('Optimization data not available', 'error');
    return;
  }

  const trades = (ctx.cardData.data.trades ?? ctx.cardData.data.target_trades ?? []) as Array<{
    action: string;
    ticker: string;
    shares: number;
  }>;

  if (trades.length === 0) {
    ctx.showToast?.('No trades to execute', 'info');
    return;
  }

  let successCount = 0;
  for (const trade of trades) {
    const endpoint = trade.action === 'buy'
      ? `${ctx.apiUrl}/v3/portfolios/${portfolioId}/positions`
      : `${ctx.apiUrl}/v3/portfolios/${portfolioId}/positions/${trade.ticker}`;

    const method = trade.action === 'buy' ? 'POST' : 'DELETE';
    const body = trade.action === 'buy'
      ? JSON.stringify({ symbol: trade.ticker, shares: trade.shares })
      : JSON.stringify({ shares: trade.shares });

    const res = await fetch(endpoint, {
      method,
      credentials: 'include',
      headers: ctx.headers,
      body,
    });

    if (res.ok) successCount++;
  }

  ctx.btn.textContent = `\u2713 ${successCount}/${trades.length}`;
  ctx.btn.classList.add('opacity-70');
  ctx.showToast?.(`Executed ${successCount} of ${trades.length} trades`, 'success');
});

// Form Submit: Collect form data from HTML card and dispatch as structured form submission
registerActionHandler('submit_form', async (ctx) => {
  const formType = ctx.btn.dataset.formType;
  if (!formType) return;

  const card = ctx.btn.closest('[role="region"]') ?? ctx.btn.closest('[data-card-id]');
  if (!card) return;

  const formData: Record<string, unknown> = { _form_type: formType };

  // Collect all input/select/textarea values within the card
  card.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea').forEach((el) => {
    const key = el.name || el.dataset.fieldKey;
    if (key && el.value) {
      formData[key] = el.value;
    }
  });

  // Dispatch through the card:form-submit event pipeline
  window.dispatchEvent(new CustomEvent('card:form-submit', {
    detail: { card_type: formType, form_data: formData },
  }));

  ctx.btn.textContent = '\u2713 Submitted';
  ctx.btn.classList.add('opacity-70');
  ctx.btn.disabled = true;
});

// Tactic → Regenerate tasks for a single tactic
registerActionHandler('regenerate_tactic_tasks', async (ctx) => {
  const strategyId = ctx.btn.dataset.strategyId;
  const tacticId = ctx.btn.dataset.tacticId;
  if (!strategyId || !tacticId) return;

  const res = await fetch(`${ctx.apiUrl}/v3/strategies/${strategyId}/tactics/${tacticId}/generate-tasks`, {
    method: 'POST',
    credentials: 'include',
    headers: ctx.headers,
  });

  if (!res.ok) throw new Error(`API ${res.status}`);
  const result = await res.json();
  const count = result.data?.tasks_generated ?? 0;

  ctx.btn.textContent = `\u2713 ${count} tasks`;
  ctx.btn.classList.add('opacity-70');
  ctx.showToast?.(`${count} \u4EFB\u52A1\u5DF2\u91CD\u65B0\u751F\u6210`, 'success');
});

// Goal Advice → Act on specific recommendation
registerActionHandler('apply_advice_action', async (ctx) => {
  if (!ctx.cardData) return;

  const recommendations = (ctx.cardData.data.recommendations ?? []) as Array<{
    title: string;
    action_type?: string;
    description: string;
  }>;

  const recIndex = parseInt(ctx.btn.dataset.recIndex ?? '0', 10);
  const rec = recommendations[recIndex];
  if (!rec) return;

  // Map recommendation action_type to a targeted chat message
  const actionMessages: Record<string, string> = {
    adjust_allocation: `\u8C03\u6574\u8D44\u4EA7\u914D\u7F6E: ${rec.description}`,
    change_timeline: `\u8C03\u6574\u76EE\u6807\u65F6\u95F4\u7EBF: ${rec.description}`,
    add_strategy: `\u6839\u636E\u5EFA\u8BAE\u751F\u6210\u7B56\u7565: ${rec.title}`,
    rebalance: `\u518D\u5E73\u8861\u6295\u8D44\u7EC4\u5408: ${rec.description}`,
    increase_contribution: `\u589E\u52A0\u6295\u5165: ${rec.description}`,
    review: `\u8BE6\u7EC6\u5206\u6790: ${rec.title}`,
  };

  const message = actionMessages[rec.action_type ?? ''] ?? `\u6267\u884C\u5EFA\u8BAE: ${rec.title} - ${rec.description}`;

  if (ctx.sendMessage) {
    ctx.sendMessage(message);
  }

  ctx.btn.textContent = '\u2713';
  ctx.btn.classList.add('opacity-70');
});
