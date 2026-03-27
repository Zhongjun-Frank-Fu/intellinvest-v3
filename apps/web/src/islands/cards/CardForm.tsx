import React, { useState, useCallback } from 'react';
import { FormField } from './FormField.js';
import type { FormFieldDef } from './FormField.js';
import { CardShell } from './CardShell.js';
import { useCardActions } from './useCardActions.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface CardFormProps {
  /** The card_type to emit on submit (e.g., 'goal_setup_form') */
  cardType: string;
  /** Shell appearance */
  icon: string;
  title: string;
  subtitle?: string;
  accentColor?: 'primary' | 'accent' | 'danger' | 'warning';
  /** Field definitions (from backend or hardcoded) */
  fields: FormFieldDef[];
  /** Pre-filled values keyed by field.key */
  initialValues?: Record<string, unknown>;
  /** Label for the submit button */
  submitLabel?: string;
  /** Material Symbols icon for the submit button */
  submitIcon?: string;
  /** Optional secondary action */
  cancelLabel?: string;
  onCancel?: () => void;
  /** Whether the form is in a submitting state */
  submitting?: boolean;
  /** Extra metadata to include in the form_data payload */
  meta?: Record<string, unknown>;
  /** Optional progress (0–1) shown in header */
  progress?: number;
}

// ─── Validation ─────────────────────────────────────────────────────────────

function validate(
  fields: FormFieldDef[],
  values: Record<string, unknown>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const v = values[f.key];
    const label = f.label_zh ?? f.label;

    // Required check — handles arrays (multi_select, tag_input), booleans (toggle), and scalars
    if (f.required) {
      if (Array.isArray(v) && v.length === 0) {
        errors[f.key] = `${label} is required`;
      } else if (v == null || v === '') {
        errors[f.key] = `${label} is required`;
      }
    }

    // Pattern check (string fields only)
    if (f.pattern && typeof v === 'string' && v) {
      if (!new RegExp(f.pattern).test(v)) {
        errors[f.key] = `Invalid format`;
      }
    }

    // Range check for slider/number
    if ((f.type === 'slider' || f.type === 'number' || f.type === 'currency') && typeof v === 'number') {
      if (f.min != null && v < f.min) errors[f.key] = `Minimum is ${f.min}`;
      if (f.max != null && v > f.max) errors[f.key] = `Maximum is ${f.max}`;
    }
  }
  return errors;
}

// ─── Component ──────────────────────────────────────────────────────────────

export function CardForm({
  cardType,
  icon,
  title,
  subtitle,
  accentColor = 'primary',
  fields,
  initialValues = {},
  submitLabel = 'Submit',
  submitIcon = 'check',
  cancelLabel,
  onCancel,
  submitting = false,
  meta = {},
  progress,
}: CardFormProps) {
  const { submitForm } = useCardActions();

  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const init: Record<string, unknown> = {};
    for (const f of fields) {
      init[f.key] = initialValues[f.key] ?? null;
    }
    return init;
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const handleChange = useCallback((key: string, value: unknown) => {
    setValues((prev: Record<string, unknown>) => ({ ...prev, [key]: value }));
    // Clear error on change
    setErrors((prev: Record<string, string>) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const handleSubmit = useCallback(() => {
    const errs = validate(fields, values);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setSubmitted(true);
    submitForm(cardType, { ...meta, ...values });
  }, [fields, values, cardType, meta, submitForm]);

  // Compute fill progress (handles arrays, booleans, and scalars)
  const filledCount = fields.filter((f) => {
    const v = values[f.key];
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'boolean') return true; // boolean is always "filled"
    return v != null && v !== '';
  }).length;
  const fillProgress = progress ?? (fields.length > 0 ? filledCount / fields.length : 0);

  const progressBadge = (
    <span className="text-[10px] text-[var(--color-text-muted)]">
      {Math.round(fillProgress * 100)}%
    </span>
  );

  const isDisabled = submitting || submitted;

  return (
    <div className={submitted ? 'card-submitting' : ''}>
    <CardShell
      icon={icon}
      title={title}
      subtitle={submitted ? 'Processing...' : (subtitle ?? `${Math.round(fillProgress * 100)}% complete`)}
      accentColor={submitted ? 'accent' : accentColor}
      headerRight={progressBadge}
      actions={
        <div className="flex gap-2 w-full">
          <button
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs font-medium min-h-[40px] bg-[var(--color-primary)] text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
            onClick={handleSubmit}
            disabled={isDisabled}
          >
            <span className={`material-symbols-outlined text-sm ${submitted ? 'animate-spin' : ''}`}>
              {submitted ? 'progress_activity' : submitIcon}
            </span>
            {submitted ? 'Submitted' : submitLabel}
          </button>
          {cancelLabel && onCancel && (
            <button
              className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs font-medium min-h-[40px] border border-[var(--color-border)] text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] transition-colors"
              onClick={onCancel}
              disabled={isDisabled}
            >
              {cancelLabel}
            </button>
          )}
        </div>
      }
    >
      {/* Progress bar */}
      <div className="h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden mb-4">
        <div
          className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
          style={{ width: `${Math.round(fillProgress * 100)}%` }}
        />
      </div>

      {/* Form fields */}
      <div className="grid grid-cols-2 gap-3">
        {fields.map((f) => (
          <div key={f.key} className={
            f.type === 'textarea' || f.type === 'multi_select' || f.type === 'tag_input' || f.type === 'slider'
              ? 'col-span-2' : ''
          }>
            <FormField
              field={f}
              value={values[f.key]}
              onChange={handleChange}
              error={errors[f.key]}
              disabled={isDisabled}
            />
          </div>
        ))}
      </div>
    </CardShell>
    </div>
  );
}
