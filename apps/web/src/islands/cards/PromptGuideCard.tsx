/**
 * PromptGuideCard — Contextual onboarding / next-step guide card.
 *
 * Phase S3-3: Surfaces intent shortcuts as a visual guide card,
 * helping users discover available AI capabilities based on context.
 *
 * Rendered as a special card_type 'prompt_guide' from the server,
 * or displayed inline when the chat has limited context.
 */
import React, { memo } from 'react';
import { CardShell } from './CardShell.js';
import { useCardActions } from './useCardActions.js';

// ─── Types ──────────────────────────────────────────────────────────────────

interface GuideItem {
  icon: string;
  label: string;
  description: string;
  /** Chat message to send when clicked */
  prompt: string;
  /** Visual category for grouping */
  category?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

// ─── Default guides (used when server doesn't provide items) ────────────────

const DEFAULT_GUIDES: GuideItem[] = [
  {
    icon: 'flag',
    label: 'Set a Goal',
    description: 'Define an investment target with deadline and amount',
    prompt: 'I want to set a new investment goal',
    category: 'planning',
  },
  {
    icon: 'psychology',
    label: 'Create Strategy',
    description: 'Build a personalized investment strategy',
    prompt: 'Help me create an investment strategy',
    category: 'planning',
  },
  {
    icon: 'task_alt',
    label: "Today's Tasks",
    description: 'View and manage your daily investment tasks',
    prompt: "Show me today's investment tasks",
    category: 'execution',
  },
  {
    icon: 'pie_chart',
    label: 'Portfolio Review',
    description: 'Analyze your portfolio holdings and allocation',
    prompt: 'Review my portfolio',
    category: 'analysis',
  },
  {
    icon: 'trending_up',
    label: 'Market Analysis',
    description: 'Get current market overview and trends',
    prompt: 'Show me a market analysis',
    category: 'analysis',
  },
  {
    icon: 'description',
    label: 'Generate Report',
    description: 'Create a comprehensive investment report',
    prompt: 'Generate an investment report',
    category: 'reporting',
  },
];

const CATEGORY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  planning: {
    bg: 'bg-[var(--color-primary)]/5',
    text: 'text-[var(--color-primary)]',
    border: 'border-[var(--color-primary)]/15',
  },
  execution: {
    bg: 'bg-[var(--color-accent)]/5',
    text: 'text-[var(--color-accent)]',
    border: 'border-[var(--color-accent)]/15',
  },
  analysis: {
    bg: 'bg-[var(--color-warning)]/5',
    text: 'text-[var(--color-warning)]',
    border: 'border-[var(--color-warning)]/15',
  },
  reporting: {
    bg: 'bg-purple-500/5',
    text: 'text-purple-400',
    border: 'border-purple-500/15',
  },
};

const DEFAULT_CATEGORY = {
  bg: 'bg-[var(--color-surface-inset)]',
  text: 'text-[var(--color-text-secondary)]',
  border: 'border-[var(--color-border)]',
};

// ─── Component ──────────────────────────────────────────────────────────────

function PromptGuideCardInner({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();

  // Parse guide items from server data or use defaults
  const items: GuideItem[] = Array.isArray(data.guides)
    ? (data.guides as GuideItem[])
    : DEFAULT_GUIDES;

  // Optional context message from server
  const contextMessage = typeof data.context_message === 'string' ? data.context_message : null;

  return (
    <CardShell
      icon="assistant"
      title={title || 'What would you like to do?'}
      subtitle={subtitle || 'Choose an action or type a message'}
      accentColor="primary"
    >
      {contextMessage && (
        <p className="text-xs text-[var(--color-text-secondary)] mb-3 leading-relaxed">
          {contextMessage}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {items.map((item, i) => {
          const cat = CATEGORY_COLORS[item.category ?? ''] ?? DEFAULT_CATEGORY;
          return (
            <button
              key={`${item.label}-${i}`}
              onClick={() => sendMessage(item.prompt)}
              className={`
                group flex items-start gap-3 p-3 rounded-xl border text-left
                transition-all duration-200 ease-out
                ${cat.bg} ${cat.border}
                hover:shadow-md hover:scale-[1.02]
                active:scale-[0.98] active:shadow-none
              `}
            >
              <div className={`
                w-8 h-8 rounded-lg flex items-center justify-center shrink-0
                ${cat.bg} ${cat.text}
              `}>
                <span className="material-symbols-outlined text-base">{item.icon}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-xs font-semibold ${cat.text} group-hover:opacity-80 transition-opacity`}>
                  {item.label}
                </p>
                <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5 line-clamp-2">
                  {item.description}
                </p>
              </div>
              <span className={`material-symbols-outlined text-sm ${cat.text} opacity-0 group-hover:opacity-60 transition-opacity mt-0.5`}>
                arrow_forward
              </span>
            </button>
          );
        })}
      </div>
    </CardShell>
  );
}

export const PromptGuideCard = memo(PromptGuideCardInner);
