/**
 * SuggestedActions — Renders server-provided action buttons below assistant messages.
 *
 * Phase S2-3: Surfaces `suggested_actions` from HSM pipeline as clickable pill buttons.
 *
 * Action types:
 *   - `chat_reply`: Sends a message via card:send-message event
 *   - `navigate` / href: Navigates to a URL
 *   - Other: Dispatches via action handler system
 */
import React, { memo, useCallback } from 'react';

export interface SuggestedAction {
  icon: string;
  label: string;
  href?: string;
  action_type?: string;
  primary?: boolean;
}

interface SuggestedActionsProps {
  actions: SuggestedAction[];
  onSendMessage?: (msg: string) => void;
}

function SuggestedActionsInner({ actions, onSendMessage }: SuggestedActionsProps) {
  if (!actions || actions.length === 0) return null;

  const handleClick = useCallback((action: SuggestedAction) => {
    if (action.href) {
      window.location.href = action.href;
      return;
    }

    if (action.action_type === 'chat_reply' && onSendMessage) {
      onSendMessage(action.label);
      return;
    }

    // Dispatch via custom event for action handler system
    if (action.action_type) {
      window.dispatchEvent(new CustomEvent('card:send-message', {
        detail: { message: action.label },
      }));
    }
  }, [onSendMessage]);

  return (
    <div className="flex flex-wrap gap-2 mt-2 suggested-actions-enter">
      {actions.map((action, i) => (
        <button
          key={`${action.label}-${i}`}
          onClick={() => handleClick(action)}
          className={`
            group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
            transition-all duration-150 ease-out
            ${action.primary
              ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/20 hover:bg-[var(--color-primary)]/15 hover:border-[var(--color-primary)]/30'
              : 'bg-[var(--color-surface-raised)] text-[var(--color-text-secondary)] border border-[var(--color-border)] hover:border-[var(--color-border-hover)] hover:text-[var(--color-heading)]'
            }
          `}
        >
          {action.icon && (
            <span className={`material-symbols-outlined text-sm ${
              action.primary
                ? 'text-[var(--color-primary)]'
                : 'text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)]'
            } transition-colors`}>
              {action.icon}
            </span>
          )}
          <span>{action.label}</span>
        </button>
      ))}
    </div>
  );
}

export const SuggestedActions = memo(SuggestedActionsInner);
