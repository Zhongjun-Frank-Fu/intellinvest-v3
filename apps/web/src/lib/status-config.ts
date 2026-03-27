/**
 * SSOT Frontend Constants — Single authoritative source for UI enums/mappings.
 *
 * Data Architecture v0.2: These values MUST match @intellinvest/config constants.
 * If you add a status/type here, add it to packages/config/src/constants.ts too.
 */

// ─── Tactic State Transitions ────────────────────────────
// Mirrors TACTIC_TRANSITIONS in @intellinvest/config
export const TACTIC_TRANSITIONS: Record<string, readonly string[]> = {
  active: ['paused', 'completed', 'cancelled'],
  paused: ['active', 'cancelled'],
  completed: [],
  cancelled: [],
};

// ─── Status Rendering Config ─────────────────────────────

export const GOAL_STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  active:    { label: 'Active',    color: 'var(--color-accent)',     icon: 'play_circle' },
  achieved:  { label: 'Achieved',  color: 'var(--color-primary)',    icon: 'check_circle' },
  abandoned: { label: 'Abandoned', color: 'var(--color-text-muted)', icon: 'cancel' },
};

export const STRATEGY_STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  draft:    { label: 'Draft',    color: 'var(--color-warning)',    icon: 'edit_note' },
  active:   { label: 'Active',   color: 'var(--color-accent)',     icon: 'play_circle' },
  paused:   { label: 'Paused',   color: 'var(--color-text-muted)', icon: 'pause_circle' },
  archived: { label: 'Archived', color: 'var(--color-danger)',     icon: 'archive' },
};

export const TACTIC_STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  active:    { label: 'Active',    color: 'var(--color-accent)',     icon: 'play_circle' },
  paused:    { label: 'Paused',    color: 'var(--color-warning)',    icon: 'pause_circle' },
  completed: { label: 'Completed', color: 'var(--color-primary)',    icon: 'check_circle' },
  cancelled: { label: 'Cancelled', color: 'var(--color-danger)',     icon: 'cancel' },
};

export const TASK_STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  pending:   { label: 'Pending',   color: 'var(--color-warning)',    icon: 'schedule' },
  active:    { label: 'Active',    color: 'var(--color-accent)',     icon: 'play_circle' },
  completed: { label: 'Completed', color: 'var(--color-primary)',    icon: 'check_circle' },
  skipped:   { label: 'Skipped',   color: 'var(--color-text-muted)', icon: 'skip_next' },
  expired:   { label: 'Expired',   color: 'var(--color-danger)',     icon: 'timer_off' },
};

// ─── Action Type Rendering ───────────────────────────────

export const TACTIC_ACTION_ICONS: Record<string, string> = {
  buy: 'shopping_cart',
  sell: 'sell',
  hold: 'pan_tool',
  rebalance: 'balance',
  monitor: 'monitoring',
  research: 'search',
};

export const TACTIC_ACTION_COLORS: Record<string, string> = {
  buy: 'var(--color-accent)',
  sell: 'var(--color-danger)',
  hold: 'var(--color-text-muted)',
  rebalance: 'var(--color-warning)',
  monitor: 'var(--color-secondary)',
  research: 'var(--color-primary)',
};

export const FREQUENCY_LABELS: Record<string, string> = {
  once: 'One-time',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
};

// ─── Risk Level Rendering ────────────────────────────────

export const RISK_LEVEL_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  low:    { label: 'Low Risk',    color: 'var(--color-accent)',  icon: 'shield' },
  medium: { label: 'Medium Risk', color: 'var(--color-warning)', icon: 'warning' },
  high:   { label: 'High Risk',   color: 'var(--color-danger)',  icon: 'local_fire_department' },
};
