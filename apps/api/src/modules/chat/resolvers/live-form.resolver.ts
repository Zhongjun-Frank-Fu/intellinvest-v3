/**
 * LiveFormResolver (LF) — Resolves form cards via FormCage lifecycle.
 *
 * Creates a FormCage from CardExpectation.form_fields, prefills from CFC data,
 * and emits a form CardShell for the frontend to render.
 *
 * FEAT-15 · CP-06
 */

import { FORM_CAGE_TTL_MS, FORM_PREFILL_CONFIDENCE_MIN } from '@intellinvest/config';
import type { ResolverType } from '@intellinvest/config';
import type { ICardResolver, ResolverContext, ResolverResult, ResolverPartialUpdate } from './base-resolver.js';
import type { IFormStore, FormSchema, CollectedField } from '../form-cage.js';
import { getCardExpectation, type FormFieldDef } from '../hsm/card-expectations.js';

// ─── Form card types this resolver handles ──────────────────────────────────

const FORM_CARD_TYPES = new Set([
  'strategy_setup_form',
  'strategy_refine',
  'strategy_edit_form',
  'strategy_setup_result',
  'strategy_fitness',
  'goal_setup_form',
  'goal_edit_form',
  'goal_refine_preview',
  'task_create_form',
  'task_edit_form',
]);

// ─── LiveFormResolver ───────────────────────────────────────────────────────

export class LiveFormResolver implements ICardResolver {
  readonly type: ResolverType = 'LF';

  canResolve(card_type: string): boolean {
    return FORM_CARD_TYPES.has(card_type);
  }

  async resolve(ctx: ResolverContext): Promise<ResolverResult> {
    const { container, intent, card_id, session_id, user_id } = ctx;
    const formStore = container.formStore;

    // Build schema from CardExpectation.form_fields
    const expectation = getCardExpectation(intent);
    const formFields = expectation?.form_fields ?? [];
    const schema = this.buildSchema(formFields);

    // Build prefilled data from entities (CFC Phase 1)
    const prefilled = this.buildPrefilled(ctx);

    // Create FormCage
    if (formStore) {
      const cage = await formStore.createCage({
        form_type: expectation?.primary ?? 'unknown_form',
        card_id,
        session_id,
        user_id,
        status: 'caged',
        ttl_ms: FORM_CAGE_TTL_MS,
        schema,
        draft: this.prefilledToDraft(prefilled),
        history: [],
        prefilled,
      });

      // Activate the cage
      await formStore.updateStatus(cage.cage_id, 'active');

      return {
        card_type: expectation?.primary ?? 'unknown_form',
        data: {
          cage_id: cage.cage_id,
          form_type: cage.form_type,
          fields: schema.fields,
          required_fields: schema.required_fields,
          prefilled: this.prefilledToDraft(prefilled),
          missing: schema.required_fields.filter(f => !prefilled[f]),
        },
      };
    }

    // Fallback: no FormStore (FF off or not wired)
    return {
      card_type: expectation?.primary ?? 'unknown_form',
      data: {
        fields: schema.fields,
        required_fields: schema.required_fields,
        prefilled: this.prefilledToDraft(prefilled),
        missing: schema.required_fields.filter(f => !prefilled[f]),
      },
    };
  }

  /**
   * Streaming resolution — yields progress while building form schema and cage.
   * Useful when FormStore operations have latency (DB-backed production store).
   */
  async *resolveStreaming(ctx: ResolverContext): AsyncIterable<ResolverPartialUpdate> {
    yield { phase: 'progress', progress: 0.3, message: 'Building form schema...' };

    const result = await this.resolve(ctx);

    yield { phase: 'progress', progress: 0.9, message: 'Form ready' };
    yield { phase: 'complete', result };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private buildSchema(formFields: FormFieldDef[]): FormSchema {
    const required = formFields.filter(f => f.required).map(f => f.key);
    const optional = formFields.filter(f => !f.required).map(f => f.key);
    return {
      fields: formFields,
      required_fields: required,
      optional_fields: optional,
    };
  }

  private buildPrefilled(ctx: ResolverContext): Record<string, CollectedField> {
    const result: Record<string, CollectedField> = {};
    for (const entity of ctx.entities) {
      result[entity.type] = {
        value: entity.value,
        confidence: entity.confidence,
        source: 'cfc_phase1',
      };
    }
    return result;
  }

  private prefilledToDraft(prefilled: Record<string, CollectedField>): Record<string, unknown> {
    const draft: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(prefilled)) {
      if (field.confidence >= FORM_PREFILL_CONFIDENCE_MIN) {
        draft[key] = field.value;
      }
    }
    return draft;
  }
}
