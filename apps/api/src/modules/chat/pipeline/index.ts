/**
 * Card Pipeline V2 — Module exports.
 *
 * FEAT-15 · CP-01
 */

// Card Plan types
export type {
  CardPlan,
  SingleCardPlan,
  CompositeCardPlan,
  CardSlot,
  SlotPosition,
} from './card-plan.js';

// Card Event types
export type {
  CardEvent,
  CardShellEvent,
  CompositeShellEvent,
  SlotLoadingEvent,
  SlotPartialEvent,
  SlotReadyEvent,
  CardReadyEvent,
  CardErrorEvent,
  CompositeCardShell,
  SlotPlaceholder,
} from './card-event.js';

// Orchestrator
export { CardOrchestrator } from './card-orchestrator.js';
export type { OrchestratorContext } from './card-orchestrator.js';

// Emitter (CardEvent → SSE)
export { emitCardEvent, emitAllCardEvents } from './card-emitter.js';

// CompositeInferrer (CTIE v2 pre-interceptor)
export { CompositeInferrer } from './composite-inferrer.js';
export type { CompositeInferRule, CompositeInferContext } from './composite-inferrer.js';
