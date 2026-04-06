import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { EditableCardShell } from './EditableCardShell.js';
import { useEditableCard } from './useEditableCard.js';
import { safeNum } from './safeNum.js';
import type { FormFieldDef } from './FormField.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

/** S3-2: Inline-editable field definitions for goal progress card */
const GOAL_EDIT_FIELDS: FormFieldDef[] = [
  { key: 'title', label: 'Goal Title', label_zh: '目标名称', type: 'text', required: true },
  { key: 'target_amount', label: 'Target Amount', label_zh: '目标金额', type: 'currency', required: false },
  { key: 'target_date', label: 'Target Date', label_zh: '目标日期', type: 'date', required: false },
  {
    key: 'priority',
    label: 'Priority',
    label_zh: '优先级',
    type: 'select',
    options: [
      { value: '1', label: 'P1 — Highest' },
      { value: '2', label: 'P2 — High' },
      { value: '3', label: 'P3 — Medium' },
      { value: '4', label: 'P4 — Low' },
      { value: '5', label: 'P5 — Lowest' },
    ],
  },
];

export function GoalProgressCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();

  const targetAmount = safeNum(data.target_amount) ?? 0;
  const currentAmount = safeNum(data.current_amount) ?? 0;
  const progressPct = safeNum(data.progress_pct) ?? 0;
  const targetDate = data.target_date as string | null;
  const daysRemaining = safeNum(data.days_remaining);
  const status = String(data.status ?? 'active');
  const isSimulated = Boolean(data.is_simulated);
  const goalId = data.goal_id as string | undefined;

  const pctColor = progressPct >= 75 ? 'var(--color-accent)' : progressPct >= 40 ? 'var(--color-warning)' : 'var(--color-primary)';
  const fmtUsd = (v: number) => `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

  // S3-2: Inline editing support
  const editableCard = useEditableCard({
    cardType: 'goal_edit_form',
    initialData: {
      title: data.title ?? title,
      target_amount: targetAmount || null,
      target_date: targetDate ?? null,
      priority: data.priority ?? null,
    },
    meta: goalId ? { goal_id: goalId } : {},
  });

  const actions = (
    <>
      <CardAction icon="edit" label="Edit goal" onClick={() => editableCard.startEdit()} />
      <CardAction icon="flag" label="All goals" onClick={() => navigate('/goals')} />
    </>
  );

  return (
    <EditableCardShell
      icon="trending_up"
      title={title}
      subtitle={subtitle}
      accentColor="primary"
      editable
      editableHook={editableCard}
      editFields={GOAL_EDIT_FIELDS}
      actions={actions}
    >
      {/* Progress ring / bar */}
      <div className="flex items-center gap-4 mb-4">
        <div className="relative w-16 h-16 flex-shrink-0">
          <svg className="w-16 h-16 -rotate-90" viewBox="0 0 36 36">
            <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--color-surface-inset)" strokeWidth="3" />
            <circle cx="18" cy="18" r="15.9" fill="none" stroke={pctColor} strokeWidth="3"
              strokeDasharray={`${progressPct} ${100 - progressPct}`} strokeLinecap="round" />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-sm font-bold" style={{ color: pctColor }}>{progressPct}%</span>
          </div>
        </div>
        <div className="flex-1 space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[var(--color-text-muted)]">Current</span>
            <span className="font-bold text-[var(--color-heading)]">{fmtUsd(currentAmount)}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-[var(--color-text-muted)]">Target</span>
            <span className="font-bold text-[var(--color-heading)]">{fmtUsd(targetAmount)}</span>
          </div>
          {targetDate && (
            <div className="flex justify-between text-xs">
              <span className="text-[var(--color-text-muted)]">Deadline</span>
              <span className="text-[var(--color-heading)]">{targetDate}</span>
            </div>
          )}
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-2">
        {daysRemaining != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Days Left</p>
            <p className="text-sm font-bold text-[var(--color-heading)]">{daysRemaining}</p>
          </div>
        )}
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
          <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Remaining</p>
          <p className="text-sm font-bold text-[var(--color-heading)]">{fmtUsd(Math.max(0, targetAmount - currentAmount))}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
          <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Status</p>
          <p className="text-sm font-bold capitalize text-[var(--color-heading)]">{status}</p>
        </div>
      </div>

      {isSimulated && (
        <p className="text-[10px] text-[var(--color-text-faint)] mt-3 italic">* Progress is estimated. Connect a portfolio for real tracking.</p>
      )}
    </EditableCardShell>
  );
}
