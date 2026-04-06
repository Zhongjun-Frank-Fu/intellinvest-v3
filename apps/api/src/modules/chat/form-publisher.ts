/**
 * FormPublisher — Validates and publishes FormCage data.
 *
 * Flow: validate schema → update draft → call domain service → emit domain event → update cage status
 *
 * FEAT-15 · CP-07
 */

import { createId } from '@intellinvest/domain';
import type { Container } from '../../container.js';
import type { IFormStore, FormCage } from './form-cage.js';
import type { IEventBus, DomainEvent } from '@intellinvest/domain/events';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface PublishResult {
  success: boolean;
  cage_id: string;
  form_type: string;
  /** ID of the created entity (strategy, goal, task, etc.) */
  entity_id?: string;
  errors?: string[];
}

// ─── FormPublisher ──────────────────────────────────────────────────────────

export class FormPublisher {
  constructor(
    private readonly formStore: IFormStore,
    private readonly eventBus: IEventBus,
  ) {}

  /**
   * Publish a FormCage: validate → persist entity → emit event → update status.
   */
  async publish(
    cage_id: string,
    data: Record<string, unknown>,
    container: Container,
  ): Promise<PublishResult> {
    // Load cage
    const cage = await this.formStore.getCage(cage_id);
    if (!cage) {
      return { success: false, cage_id, form_type: 'unknown', errors: ['FormCage not found'] };
    }

    if (cage.status !== 'active' && cage.status !== 'paused') {
      return { success: false, cage_id, form_type: cage.form_type, errors: [`Cannot publish cage in status: ${cage.status}`] };
    }

    // Validate required fields
    const validationErrors = this.validate(cage, data);
    if (validationErrors.length > 0) {
      return { success: false, cage_id, form_type: cage.form_type, errors: validationErrors };
    }

    // Merge final data into draft
    await this.formStore.saveDraft(cage_id, data);

    // Update status to published
    await this.formStore.updateStatus(cage_id, 'published');

    // Emit domain event
    const event: DomainEvent = {
      event_id: createId(),
      event_type: `form_cage.published.${cage.form_type}`,
      trace_id: createId(),
      actor_id: cage.user_id,
      actor_type: 'user',
      source_module: 'chat.form-publisher',
      payload: {
        cage_id,
        form_type: cage.form_type,
        user_id: cage.user_id,
        session_id: cage.session_id,
        card_id: cage.card_id,
        data,
      },
      schema_version: '1.0.0',
      created_at: new Date().toISOString(),
    };

    try {
      await this.eventBus.publish(event);
    } catch {
      // Non-fatal: event persistence failure doesn't block form submission
    }

    return {
      success: true,
      cage_id,
      form_type: cage.form_type,
    };
  }

  // ─── Validation ─────────────────────────────────────────────────────

  private validate(cage: FormCage, data: Record<string, unknown>): string[] {
    const errors: string[] = [];
    const merged = { ...cage.draft, ...data };

    for (const requiredKey of cage.schema.required_fields) {
      const value = merged[requiredKey];
      if (value === undefined || value === null || value === '') {
        const field = cage.schema.fields.find(f => f.key === requiredKey);
        errors.push(`Missing required field: ${field?.label ?? requiredKey}`);
      }
    }

    return errors;
  }
}
