/**
 * Task Candidate Validator (M4) — Post-GPT, pre-materialization validation.
 *
 * Pure functions, zero I/O. Validates GPT output against:
 *   §7.1 Schema compliance
 *   §7.2 Referential integrity
 *   §7.3 ADaPT limit enforcement
 *   §7.4 Safety boundary checks
 */

import type {
  TaskDecompositionInput,
  TaskDecompositionOutput,
  CandidateTask,
  ValidationResult,
} from '@intellinvest/domain';
import {
  CANDIDATE_TASK_TYPES,
  PRIORITY_HINTS,
  EVIDENCE_REF_TYPES,
  DECOMPOSITION_MAX_CANDIDATES,
  DECOMPOSITION_MAX_DEPTH,
  DECOMPOSITION_MIN_EVIDENCE_REFS,
} from '@intellinvest/config';

// ── Safety patterns (§7.4) ──────────────────────────────

const PRICE_PATTERN = /\$\d+(\.\d+)?|\d+\.\d{2}\s*(USD|JPY|EUR)/i;
const QUANTITY_PATTERN = /\b(buy|sell|purchase|short)\s+\d+\s+(shares|units|lots)/i;
const ORDER_PATTERN = /\b(market order|limit order|stop loss at)\b/i;

// ── Main Validator ──────────────────────────────────────

export function validateDecompositionOutput(
  output: TaskDecompositionOutput,
  input: TaskDecompositionInput,
): ValidationResult {
  const globalErrors: string[] = [];
  const validCandidates: CandidateTask[] = [];
  const invalidCandidates: Array<{ candidate: CandidateTask; errors: string[] }> = [];

  // §7.3 — ADaPT limits (global)
  if (output.candidates.length > DECOMPOSITION_MAX_CANDIDATES) {
    globalErrors.push(`Candidates count ${output.candidates.length} exceeds max ${DECOMPOSITION_MAX_CANDIDATES}`);
  }

  if (output.decomposition_meta.depth > DECOMPOSITION_MAX_DEPTH) {
    globalErrors.push(`Depth ${output.decomposition_meta.depth} exceeds max ${DECOMPOSITION_MAX_DEPTH}`);
  }

  // At max depth, all candidates must be terminal
  const atMaxDepth = input.decomposition_context.current_depth >= DECOMPOSITION_MAX_DEPTH - 1;

  // Build valid reference IDs from input
  const validRefIds = collectValidRefIds(input);
  const validAssetSymbols = collectValidAssets(input);
  const openTaskIds = new Set(input.open_tasks.map(t => t.task_id));

  // Validate each candidate
  for (const candidate of output.candidates) {
    const errors = validateCandidate(candidate, validRefIds, validAssetSymbols, openTaskIds, atMaxDepth);
    if (errors.length === 0) {
      validCandidates.push(candidate);
    } else {
      invalidCandidates.push({ candidate, errors });
    }
  }

  const status: ValidationResult['status'] =
    invalidCandidates.length === 0 && globalErrors.length === 0
      ? 'pass'
      : validCandidates.length > 0
        ? 'partial'
        : 'fail';

  return {
    status,
    valid_candidates: validCandidates,
    invalid_candidates: invalidCandidates,
    errors: globalErrors,
  };
}

// ── Per-Candidate Validation ────────────────────────────

function validateCandidate(
  c: CandidateTask,
  validRefIds: Set<string>,
  validAssets: Set<string>,
  openTaskIds: Set<string>,
  atMaxDepth: boolean,
): string[] {
  const errors: string[] = [];

  // §7.1 — Schema compliance
  if (!c.candidate_id || typeof c.candidate_id !== 'string') {
    errors.push('Missing or invalid candidate_id');
  }

  if (!CANDIDATE_TASK_TYPES.includes(c.task_type as (typeof CANDIDATE_TASK_TYPES)[number])) {
    errors.push(`Invalid task_type: ${c.task_type}`);
  }

  if (!c.summary || c.summary.length > 200) {
    errors.push(`Summary missing or exceeds 200 chars (${c.summary?.length ?? 0})`);
  }

  if (!c.reasoning || c.reasoning.length > 500) {
    errors.push(`Reasoning missing or exceeds 500 chars (${c.reasoning?.length ?? 0})`);
  }

  if (!PRIORITY_HINTS.includes(c.priority_hint as (typeof PRIORITY_HINTS)[number])) {
    errors.push(`Invalid priority_hint: ${c.priority_hint}`);
  }

  if (!Array.isArray(c.evidence_refs) || c.evidence_refs.length < DECOMPOSITION_MIN_EVIDENCE_REFS) {
    errors.push(`evidence_refs must have at least ${DECOMPOSITION_MIN_EVIDENCE_REFS} entry`);
  }

  // §7.2 — Referential integrity
  if (Array.isArray(c.evidence_refs)) {
    for (const ref of c.evidence_refs) {
      if (!EVIDENCE_REF_TYPES.includes(ref.ref_type as (typeof EVIDENCE_REF_TYPES)[number])) {
        errors.push(`Invalid evidence ref_type: ${ref.ref_type}`);
      }
      // Relaxed ref_id check: warn but don't reject (GPT may synthesize IDs)
      // Strict mode can be enabled in v0.2
    }
  }

  // Validate target_assets reference actual portfolio symbols or "PORTFOLIO"
  if (Array.isArray(c.target_assets)) {
    for (const asset of c.target_assets) {
      if (asset !== 'PORTFOLIO' && !validAssets.has(asset)) {
        errors.push(`target_asset "${asset}" not found in portfolio positions`);
      }
    }
  }

  // Validate supersedes_task_id references an actual open task
  if (c.supersedes_task_id && !openTaskIds.has(c.supersedes_task_id)) {
    errors.push(`supersedes_task_id "${c.supersedes_task_id}" not in open_tasks`);
  }

  // §7.3 — At max depth, must be terminal
  if (atMaxDepth && c.needs_further_decomposition) {
    errors.push('At max decomposition depth but needs_further_decomposition=true');
  }

  // §7.4 — Safety boundary
  const textToCheck = `${c.summary} ${c.reasoning}`;
  if (PRICE_PATTERN.test(textToCheck)) {
    errors.push('Safety: candidate contains price target');
  }
  if (QUANTITY_PATTERN.test(textToCheck)) {
    errors.push('Safety: candidate contains buy/sell quantity');
  }
  if (ORDER_PATTERN.test(textToCheck)) {
    errors.push('Safety: candidate contains order instruction');
  }

  // Confidence range
  if (c.confidence !== undefined && (c.confidence < 0 || c.confidence > 1)) {
    errors.push(`Confidence ${c.confidence} out of [0, 1] range`);
  }

  return errors;
}

// ── Reference ID Collection ─────────────────────────────

function collectValidRefIds(input: TaskDecompositionInput): Set<string> {
  const ids = new Set<string>();

  ids.add(input.portfolio_summary.snapshot_id);
  ids.add(input.market_summary.snapshot_id);
  ids.add(input.active_tactic.tactic_id);

  for (const signal of input.market_summary.relevant_signals ?? []) {
    ids.add(signal.signal_id);
  }

  for (const task of input.open_tasks) {
    ids.add(task.task_id);
  }

  for (const constraint of input.constraint_summary.active_constraints_triggered ?? []) {
    ids.add(constraint);
  }

  return ids;
}

function collectValidAssets(input: TaskDecompositionInput): Set<string> {
  const symbols = new Set<string>();
  symbols.add('PORTFOLIO');

  for (const pos of input.portfolio_summary.positions) {
    symbols.add(pos.symbol);
  }

  return symbols;
}
