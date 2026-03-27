import type { PromptSpec } from './types.js';

/**
 * PromptRegistry — Version-aware prompt specification registry (ADR-006 §3)
 *
 * - Keys by use_case (e.g., 'chat.respond')
 * - Tracks version history per use_case
 * - Supports rollback to previous versions
 */
export class PromptRegistry {
  private specs = new Map<string, PromptSpec>();
  private history = new Map<string, PromptSpec[]>();

  register(spec: PromptSpec): void {
    // Track version history
    const versions = this.history.get(spec.use_case) ?? [];
    versions.push({ ...spec });
    this.history.set(spec.use_case, versions);

    // Set as current active
    this.specs.set(spec.use_case, spec);
  }

  get(useCase: string): PromptSpec {
    const spec = this.specs.get(useCase);
    if (!spec) {
      throw new Error(`No PromptSpec registered for use_case: ${useCase}`);
    }
    return spec;
  }

  has(useCase: string): boolean {
    return this.specs.has(useCase);
  }

  list(): PromptSpec[] {
    return [...this.specs.values()];
  }

  /** Get version history for a use_case. */
  getVersionHistory(useCase: string): PromptSpec[] {
    return this.history.get(useCase) ?? [];
  }

  /** Get a specific version of a prompt. */
  getVersion(useCase: string, version: string): PromptSpec | undefined {
    return this.history.get(useCase)?.find((s) => s.version === version);
  }

  /** Rollback to a previous version. */
  rollback(useCase: string, version: string): PromptSpec {
    const target = this.getVersion(useCase, version);
    if (!target) {
      throw new Error(`Version ${version} not found for use_case: ${useCase}`);
    }
    this.specs.set(useCase, target);
    return target;
  }

  /** Summary of all registered prompts with versions. */
  summary(): Array<{ use_case: string; id: string; version: string; model: string }> {
    return this.list().map((s) => ({
      use_case: s.use_case,
      id: s.id,
      version: s.version,
      model: s.model,
    }));
  }
}
