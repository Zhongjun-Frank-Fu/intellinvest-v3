/**
 * CardStack — P02-S8-T12: Vertical stack of streaming cards.
 *
 * Renders multiple cards in a vertical layout with fade-in animation.
 * Maps through CardRenderer for each card in the stack.
 */
import React from 'react';
import { CardRenderer } from './CardRenderer.js';
import type { CardData } from '@intellinvest/contracts';

export interface CardStackProps {
  cards: Array<Record<string, unknown>>;
  /** Whether the card stack is finalized (all cards received) */
  finalized?: boolean;
}

export function CardStack({ cards, finalized = false }: CardStackProps) {
  if (!cards || cards.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      {cards.map((card, idx) => (
        <div
          key={`${String(card.card_type ?? 'card')}-${idx}`}
          className="card-stack-item"
          style={{
            opacity: 1,
            animation: 'cardStackFadeIn 300ms ease-out forwards',
            animationDelay: `${idx * 80}ms`,
          }}
        >
          <CardRenderer
            cardData={card as unknown as CardData}
          />
        </div>
      ))}
      {!finalized && cards.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-text-muted py-1 px-2">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
          Loading more cards...
        </div>
      )}
    </div>
  );
}
