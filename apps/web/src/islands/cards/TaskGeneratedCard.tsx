import { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { api, ApiError } from '../../lib/api-client.js';

/** Proposal shape returned by chat AI generation (S2 two-phase) */
interface TaskProposal {
  proposal_id: string;
  title: string;
  description?: string | null;
  action_type: string;
  target_asset?: string | null;
  target_quantity?: string | null;
  category?: string;
  due_date?: string | null;
  rationale?: string | null;
  tactic_id?: string;
}

/** Legacy shape (already-persisted tasks) */
interface GeneratedTask {
  daily_task_id?: string;
  title: string;
  action_type: string;
  target_asset?: string | null;
  category?: string;
  due_date?: string | null;
  rationale?: string | null;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const CATEGORY_DOT: Record<string, string> = {
  must: 'var(--color-danger)',
  should: 'var(--color-warning)',
  optional: 'var(--color-text-muted)',
};

const ACTION_ICONS: Record<string, string> = {
  buy: 'shopping_cart',
  sell: 'sell',
  hold: 'front_hand',
  rebalance: 'balance',
  monitor: 'monitoring',
  research: 'search',
  alert: 'notifications',
};

export function TaskGeneratedCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate, showToast } = useCardActions();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const strategyName = data.strategy_name as string | null;
  const strategyId = data.strategy_id as string | null;
  const dateRange = data.date_range as string | null;
  const autoTactics = data.auto_generated_tactics as boolean | undefined;
  const source = data.source as string | undefined;

  // S2: proposals (new) vs tasks (legacy)
  const proposals = Array.isArray(data.proposals) ? data.proposals as TaskProposal[] : [];
  const legacyTasks = Array.isArray(data.tasks) ? data.tasks as GeneratedTask[] : [];
  const isProposalMode = proposals.length > 0;
  const count = isProposalMode
    ? (data.proposals_count as number | undefined) ?? proposals.length
    : (data.tasks_created as number | undefined) ?? legacyTasks.length;

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function handleAddAll() {
    if (!isProposalMode || added) return;
    setAdding(true);
    try {
      const result = await api.tasks.batch(
        proposals.map((p) => ({
          title: p.title,
          description: p.description ?? undefined,
          action_type: p.action_type,
          target_asset: p.target_asset ?? undefined,
          target_quantity: p.target_quantity ?? undefined,
          category: p.category,
          due_date: p.due_date ?? undefined,
          tactic_id: p.tactic_id,
        })),
        strategyId ?? undefined,
      );
      setAdded(true);
      const dupCount = (result as Record<string, unknown>).duplicates_skipped as number | undefined;
      const msg = dupCount && dupCount > 0
        ? `已添加 ${result.tasks_created} 个任务，跳过 ${dupCount} 个重复项`
        : `已添加 ${result.tasks_created} 个任务到列表`;
      showToast(msg, 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to add tasks';
      showToast(msg, 'error');
    } finally {
      setAdding(false);
    }
  }

  const headerRight = count > 0 ? (
    <span className="text-[10px] font-bold text-[var(--color-accent)] bg-[var(--color-accent)]/15 px-2 py-0.5 rounded-full">
      {isProposalMode ? `${count} proposals` : `+${count} tasks`}
    </span>
  ) : undefined;

  const actions = isProposalMode ? (
    <>
      <CardAction
        icon={added ? 'check_circle' : 'playlist_add'}
        label={added ? '已添加' : adding ? '添加中...' : '全部加入任务列表'}
        variant="primary"
        onClick={handleAddAll}
        disabled={adding || added}
      />
      <CardAction
        icon="refresh"
        label="重新生成"
        onClick={() => sendMessage(strategyName ? `重新生成 ${strategyName} 的执行任务` : '重新生成执行任务')}
      />
    </>
  ) : (
    <>
      <CardAction icon="checklist" label="View tasks" variant="primary" onClick={() => navigate('/tasks')} />
      <CardAction icon="refresh" label="Regenerate" onClick={() => sendMessage('Generate tasks again')} />
    </>
  );

  return (
    <CardShell icon="auto_awesome" title={title} subtitle={subtitle} accentColor="accent" headerRight={headerRight} actions={actions}>
      {/* Strategy + date range info */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)] mb-3">
        {strategyName && (
          <span className="font-bold text-[var(--color-primary)]">{strategyName}</span>
        )}
        {dateRange && <span>{dateRange}</span>}
        {autoTactics && (
          <span className="text-[10px] bg-[var(--color-warning)]/15 text-[var(--color-warning)] px-1.5 py-0.5 rounded font-bold">
            Auto-generated tactics
          </span>
        )}
        {source === 'chat-ai' && (
          <span className="text-[10px] bg-[var(--color-primary)]/10 text-[var(--color-primary)] px-1.5 py-0.5 rounded">
            AI
          </span>
        )}
      </div>

      {/* Proposal / Task list */}
      <div className="space-y-1">
        {isProposalMode ? proposals.map((p) => {
          const dotColor = CATEGORY_DOT[p.category ?? 'should'] ?? CATEGORY_DOT.should;
          const isOpen = expanded.has(p.proposal_id);
          const icon = ACTION_ICONS[p.action_type] ?? 'task_alt';

          return (
            <div key={p.proposal_id} className="border-b border-[var(--color-border)]/30 last:border-0">
              {/* Summary row — clickable */}
              <button
                type="button"
                className="flex items-center gap-2 py-2 w-full text-left hover:bg-[var(--color-surface-alt)]/50 rounded px-1 -mx-1 transition-colors"
                onClick={() => toggleExpand(p.proposal_id)}
                aria-expanded={isOpen}
              >
                <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: dotColor }} />
                <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)]">{icon}</span>
                <span className="text-xs font-medium text-[var(--color-heading)] flex-1 truncate">{p.title}</span>
                {p.target_asset && (
                  <span className="text-[10px] font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-1.5 py-0.5 rounded">
                    {p.target_asset}
                  </span>
                )}
                {p.due_date && (
                  <span className="text-[10px] text-[var(--color-text-faint)]">{p.due_date}</span>
                )}
                <span
                  className="material-symbols-outlined text-xs text-[var(--color-text-muted)] transition-transform"
                  style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                >
                  expand_more
                </span>
              </button>

              {/* Expandable details */}
              {isOpen && (
                <div className="pl-6 pb-2 space-y-1 animate-[fade-up_200ms_ease-out]">
                  {p.description && (
                    <p className="text-[11px] text-[var(--color-text-muted)]">{p.description}</p>
                  )}
                  {p.rationale && (
                    <p className="text-[11px] text-[var(--color-text-faint)] italic">
                      <span className="font-medium text-[var(--color-text-muted)]">Rationale:</span> {p.rationale}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 mt-1">
                    {p.target_quantity && (
                      <span className="text-[10px] bg-[var(--color-surface-alt)] px-1.5 py-0.5 rounded">
                        Qty: {p.target_quantity}
                      </span>
                    )}
                    <span className="text-[10px] bg-[var(--color-surface-alt)] px-1.5 py-0.5 rounded capitalize">
                      {p.action_type}
                    </span>
                    <span className="text-[10px] bg-[var(--color-surface-alt)] px-1.5 py-0.5 rounded capitalize">
                      {p.category ?? 'should'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        }) : legacyTasks.map((t, i) => {
          const dotColor = CATEGORY_DOT[t.category ?? 'should'] ?? CATEGORY_DOT.should;
          return (
            <div key={t.daily_task_id ?? i} className="flex items-center gap-2 py-1.5 border-b border-[var(--color-border)]/30 last:border-0">
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: dotColor }} />
              <span className="text-xs font-medium text-[var(--color-heading)] flex-1 truncate">{t.title}</span>
              {t.target_asset && (
                <span className="text-[10px] font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-1.5 py-0.5 rounded">
                  {t.target_asset}
                </span>
              )}
              {t.due_date && (
                <span className="text-[10px] text-[var(--color-text-faint)]">{t.due_date}</span>
              )}
            </div>
          );
        })}
        {count === 0 && (
          <p className="text-xs text-[var(--color-text-muted)] text-center py-3">No tasks generated.</p>
        )}
      </div>

      {/* Added confirmation banner */}
      {added && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[var(--color-accent)]/10 px-3 py-2 text-xs text-[var(--color-accent)]">
          <span className="material-symbols-outlined text-sm">check_circle</span>
          任务已全部加入列表
          <button
            className="ml-auto underline hover:no-underline"
            onClick={() => navigate('/tasks')}
          >
            查看任务
          </button>
        </div>
      )}
    </CardShell>
  );
}
