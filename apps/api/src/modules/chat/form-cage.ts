/**
 * FormCage — Isolated form container with lifecycle management.
 *
 * FormCage manages the full lifecycle of structured forms within chat:
 *   caged → active → paused → published → expired
 *
 * Two implementations:
 *   - InMemoryFormStore (development / testing)
 *   - DBFormStore (production — backed by form_cages Drizzle table)
 *
 * FEAT-15 · CP-05
 */

import { createId } from '@intellinvest/domain';
import { FORM_CAGE_TTL_MS, FORM_CAGE_MAX_SNAPSHOTS } from '@intellinvest/config';
import type { FormCageStatus } from '@intellinvest/config';

// ─── FormCage Entity ────────────────────────────────────────────────────────

export interface FormSchema {
  fields: FormFieldDef[];
  required_fields: string[];
  optional_fields: string[];
}

export interface FormFieldDef {
  key: string;
  label: string;
  label_zh?: string;
  type: 'text' | 'currency' | 'date' | 'select' | 'textarea' | 'number'
    | 'checkbox' | 'toggle' | 'slider' | 'multi_select' | 'tag_input';
  required?: boolean;
  options?: FormFieldOption[];
  min?: number;
  max?: number;
  hint?: string;
}

export interface FormFieldOption {
  label: string;
  value: string;
}

export interface FormSnapshot {
  snapshot_at: number;
  data: Record<string, unknown>;
  trigger: 'auto_save' | 'manual_save' | 'prefill';
}

export interface CollectedField {
  value: unknown;
  confidence: number;
  source: string;
}

export interface FormCage {
  cage_id: string;
  form_type: string;
  card_id: string;
  session_id: string;
  user_id: string;
  status: FormCageStatus;
  created_at: string;
  updated_at: string;
  ttl_ms: number;
  schema: FormSchema;
  draft: Record<string, unknown>;
  history: FormSnapshot[];
  prefilled: Record<string, CollectedField>;
}

// ─── IFormStore Interface ───────────────────────────────────────────────────

export interface IFormStore {
  createCage(cage: Omit<FormCage, 'cage_id' | 'created_at' | 'updated_at'>): Promise<FormCage>;
  getCage(cage_id: string): Promise<FormCage | null>;
  saveDraft(cage_id: string, data: Record<string, unknown>): Promise<void>;
  loadDraft(cage_id: string): Promise<Record<string, unknown> | null>;
  updateStatus(cage_id: string, status: FormCageStatus): Promise<void>;
  listCages(session_id: string, filters?: { status?: FormCageStatus; form_type?: string }): Promise<FormCage[]>;
  searchPublished(user_id: string, form_type?: string, limit?: number): Promise<FormCage[]>;
  cloneFrom(source_cage_id: string, new_session_id: string): Promise<FormCage>;
  expireStale(): Promise<number>;
}

// ──��� InMemoryFormStore ──────────────────────────────────────────────────────

/** Cleanup interval for stale cage purging (5 minutes) */
const PURGE_INTERVAL_MS = 5 * 60 * 1000;

export class InMemoryFormStore implements IFormStore {
  private cages = new Map<string, FormCage>();
  private purgeTimer?: ReturnType<typeof setInterval>;

  constructor() {
    // Periodically purge expired cages to prevent memory leaks
    this.purgeTimer = setInterval(() => { void this.expireStale(); }, PURGE_INTERVAL_MS);
    // Allow Node.js to exit even if timer is pending
    if (this.purgeTimer && typeof this.purgeTimer === 'object' && 'unref' in this.purgeTimer) {
      this.purgeTimer.unref();
    }
  }

  /** Stop the background purge timer (call on shutdown) */
  destroy(): void {
    if (this.purgeTimer) {
      clearInterval(this.purgeTimer);
      this.purgeTimer = undefined;
    }
  }

  async createCage(input: Omit<FormCage, 'cage_id' | 'created_at' | 'updated_at'>): Promise<FormCage> {
    const now = new Date().toISOString();
    const cage: FormCage = {
      ...input,
      cage_id: createId(),
      created_at: now,
      updated_at: now,
    };
    this.cages.set(cage.cage_id, cage);
    return cage;
  }

  async getCage(cage_id: string): Promise<FormCage | null> {
    return this.cages.get(cage_id) ?? null;
  }

  async saveDraft(cage_id: string, data: Record<string, unknown>): Promise<void> {
    const cage = this.cages.get(cage_id);
    if (!cage) return;

    // Add history snapshot
    cage.history.push({
      snapshot_at: Date.now(),
      data: { ...cage.draft },
      trigger: 'auto_save',
    });
    // Trim history
    if (cage.history.length > FORM_CAGE_MAX_SNAPSHOTS) {
      cage.history = cage.history.slice(-FORM_CAGE_MAX_SNAPSHOTS);
    }

    cage.draft = { ...cage.draft, ...data };
    cage.updated_at = new Date().toISOString();
  }

  async loadDraft(cage_id: string): Promise<Record<string, unknown> | null> {
    const cage = this.cages.get(cage_id);
    return cage ? { ...cage.draft } : null;
  }

  async updateStatus(cage_id: string, status: FormCageStatus): Promise<void> {
    const cage = this.cages.get(cage_id);
    if (!cage) return;
    cage.status = status;
    cage.updated_at = new Date().toISOString();
  }

  async listCages(
    session_id: string,
    filters?: { status?: FormCageStatus; form_type?: string },
  ): Promise<FormCage[]> {
    const results: FormCage[] = [];
    for (const cage of this.cages.values()) {
      if (cage.session_id !== session_id) continue;
      if (filters?.status && cage.status !== filters.status) continue;
      if (filters?.form_type && cage.form_type !== filters.form_type) continue;
      results.push(cage);
    }
    return results;
  }

  async searchPublished(user_id: string, form_type?: string, limit = 20): Promise<FormCage[]> {
    const results: FormCage[] = [];
    for (const cage of this.cages.values()) {
      if (cage.user_id !== user_id || cage.status !== 'published') continue;
      if (form_type && cage.form_type !== form_type) continue;
      results.push(cage);
      if (results.length >= limit) break;
    }
    return results;
  }

  async cloneFrom(source_cage_id: string, new_session_id: string): Promise<FormCage> {
    const source = this.cages.get(source_cage_id);
    if (!source) throw new Error(`FormCage not found: ${source_cage_id}`);

    const now = new Date().toISOString();
    const clone: FormCage = {
      ...source,
      cage_id: createId(),
      session_id: new_session_id,
      status: 'caged',
      created_at: now,
      updated_at: now,
      history: [],
    };
    this.cages.set(clone.cage_id, clone);
    return clone;
  }

  async expireStale(): Promise<number> {
    const now = Date.now();
    let count = 0;
    for (const cage of this.cages.values()) {
      if (cage.status === 'published' || cage.status === 'expired') continue;
      const createdMs = new Date(cage.created_at).getTime();
      if (now - createdMs > cage.ttl_ms) {
        cage.status = 'expired';
        cage.updated_at = new Date().toISOString();
        count++;
      }
    }
    return count;
  }
}
