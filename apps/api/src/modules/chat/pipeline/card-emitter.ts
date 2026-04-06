/**
 * CardEmitter — Converts CardEvent stream to SSE frames.
 *
 * Consumed by routes.ts streaming handler. CardEmitter reads CardEvents
 * from BridgeResult.card_events and writes them as SSE events via SSEWriter.
 *
 * Audit fix H-1: SSE emission happens in routes.ts, not inside the bridge.
 *
 * FEAT-15 · CP-02
 */

import { SSE_EVENTS } from '@intellinvest/config';
import type { SSEWriter } from '../streaming-hsm-bridge.js';
import type { CardEvent } from './card-event.js';

/**
 * Emit a single CardEvent as an SSE frame.
 *
 * SSE event names follow the pattern: `card:{type}` to namespace
 * them alongside existing `chunk`, `card_shell`, `card_data` events.
 */
export function emitCardEvent(sse: SSEWriter, event: CardEvent): void {
  switch (event.type) {
    case 'shell':
      sse(SSE_EVENTS.CARD_SHELL, {
        card_id: event.shell.card_id,
        card_type: event.shell.card_type,
        title: event.shell.title,
        subtitle: event.shell.subtitle,
        status: event.shell.status,
        shell_data: event.shell.shell_data,
        expected_fields: event.shell.expected_fields,
      });
      break;

    case 'composite_shell':
      sse(SSE_EVENTS.COMPOSITE_SHELL, {
        card_id: event.shell.card_id,
        card_type: event.shell.card_type,
        title: event.shell.title,
        status: event.shell.status,
        layout: event.shell.layout,
        slots: event.shell.slots,
      });
      break;

    case 'slot_loading':
      sse(SSE_EVENTS.SLOT_LOADING, {
        card_id: event.card_id,
        slot_id: event.slot_id,
      });
      break;

    case 'slot_partial':
      sse(SSE_EVENTS.SLOT_PARTIAL, {
        card_id: event.card_id,
        slot_id: event.slot_id,
        data: event.data,
        progress: event.progress,
      });
      break;

    case 'slot_ready':
      sse(SSE_EVENTS.SLOT_READY, {
        card_id: event.card_id,
        slot_id: event.slot_id,
        data: event.data,
      });
      break;

    case 'card_ready':
      sse(SSE_EVENTS.CARD_DATA, {
        card_id: event.card_id,
        data: event.data,
        status: 'ready',
      });
      break;

    case 'card_error':
      sse(SSE_EVENTS.CARD_ERROR, {
        card_id: event.card_id,
        error: event.error,
        recoverable: event.recoverable,
      });
      break;
  }
}

/**
 * Emit all CardEvents from an array as SSE frames.
 * Called by routes.ts when BridgeResult.card_events is present.
 */
export function emitAllCardEvents(sse: SSEWriter, events: CardEvent[]): void {
  for (const event of events) {
    emitCardEvent(sse, event);
  }
}
