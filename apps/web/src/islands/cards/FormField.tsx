/**
 * FormField — Renders a single form field based on its type definition.
 *
 * Phase S3-1: Expanded with checkbox, toggle, slider, multi_select, tag_input types.
 */
import React, { useState, useCallback, useRef, useEffect } from 'react';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface FormFieldOption {
  value: string;
  label: string;
}

export interface FormFieldDef {
  key: string;
  label: string;
  label_zh?: string;
  type:
    | 'text'
    | 'currency'
    | 'date'
    | 'select'
    | 'textarea'
    | 'number'
    | 'checkbox'
    | 'toggle'
    | 'slider'
    | 'multi_select'
    | 'tag_input';
  required?: boolean;
  placeholder?: string;
  options?: FormFieldOption[];
  min?: number;
  max?: number;
  step?: number;
  pattern?: string;
  /** Help text shown below the field */
  hint?: string;
  /** Unit label shown after slider value (e.g., "years", "%") */
  unit?: string;
}

interface FormFieldProps {
  field: FormFieldDef;
  value: unknown;
  onChange: (key: string, value: unknown) => void;
  error?: string;
  disabled?: boolean;
}

// ─── Style constants ────────────────────────────────────────────────────────

const inputBase =
  'w-full rounded-lg border bg-[var(--color-surface-inset)] text-xs text-[var(--color-text)] px-3 py-2.5 outline-none transition-colors placeholder:text-[var(--color-text-faint)]';
const inputNormal = `${inputBase} border-[var(--color-border)] focus:border-[var(--color-primary)]`;
const inputError = `${inputBase} border-[var(--color-danger)] focus:border-[var(--color-danger)]`;

// ─── Sub-components ─────────────────────────────────────────────────────────

/** S3-1: Toggle switch (boolean) */
function ToggleField({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => !disabled && onChange(!checked)}
      className={`
        relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
        ${checked ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-surface-inset)]'}
      `}
    >
      <span
        className={`
          pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-in-out
          ${checked ? 'translate-x-5' : 'translate-x-0'}
        `}
      />
    </button>
  );
}

/** S3-1: Slider with live value display */
function SliderField({
  value, min, max, step, unit, onChange, disabled,
}: {
  value: number; min: number; max: number; step: number; unit?: string;
  onChange: (v: number) => void; disabled?: boolean;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-[var(--color-text-faint)]">{min}{unit ?? ''}</span>
        <span className="text-xs font-bold text-[var(--color-primary)]">{value}{unit ?? ''}</span>
        <span className="text-[10px] text-[var(--color-text-faint)]">{max}{unit ?? ''}</span>
      </div>
      <div className="relative h-2">
        <div className="absolute inset-0 rounded-full bg-[var(--color-surface-inset)]" />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-primary)] transition-all duration-100"
          style={{ width: `${pct}%` }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(Number(e.target.value))}
          disabled={disabled}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        />
      </div>
    </div>
  );
}

/** S3-1: Multi-select chips (pick multiple from options) */
function MultiSelectField({
  options, selected, onChange, disabled, placeholder,
}: {
  options: FormFieldOption[]; selected: string[]; onChange: (v: string[]) => void;
  disabled?: boolean; placeholder?: string;
}) {
  const toggle = (val: string) => {
    if (disabled) return;
    onChange(selected.includes(val) ? selected.filter((s) => s !== val) : [...selected, val]);
  };
  return (
    <div className="space-y-1.5">
      {options.length === 0 && placeholder && (
        <p className="text-[10px] text-[var(--color-text-faint)]">{placeholder}</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = selected.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggle(opt.value)}
              disabled={disabled}
              className={`
                inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all duration-150
                ${active
                  ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/30'
                  : 'bg-[var(--color-surface-inset)] text-[var(--color-text-secondary)] border border-[var(--color-border)] hover:border-[var(--color-border-hover)]'}
                ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
              `}
            >
              <span className="material-symbols-outlined text-[12px]">
                {active ? 'check_circle' : 'radio_button_unchecked'}
              </span>
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** S3-1: Tag input (free-form tags with Enter to add) */
function TagInputField({
  tags, onChange, disabled, placeholder,
}: {
  tags: string[]; onChange: (v: string[]) => void;
  disabled?: boolean; placeholder?: string;
}) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const addTag = useCallback((raw: string) => {
    const tag = raw.trim();
    if (tag && !tags.includes(tag)) {
      onChange([...tags, tag]);
    }
    setDraft('');
  }, [tags, onChange]);

  const removeTag = useCallback((tag: string) => {
    if (!disabled) onChange(tags.filter((t) => t !== tag));
  }, [tags, disabled, onChange]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
      removeTag(tags[tags.length - 1]!);
    }
  }, [draft, tags, addTag, removeTag]);

  return (
    <div
      className={`
        flex flex-wrap items-center gap-1.5 rounded-lg border bg-[var(--color-surface-inset)] px-2.5 py-2 min-h-[38px]
        border-[var(--color-border)] focus-within:border-[var(--color-primary)] transition-colors
      `}
      onClick={() => inputRef.current?.focus()}
    >
      {tags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--color-primary)]/10 text-[var(--color-primary)] text-[11px] font-medium"
        >
          {tag}
          {!disabled && (
            <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove ${tag}`} className="hover:text-[var(--color-danger)] transition-colors">
              <span className="material-symbols-outlined text-[10px]" aria-hidden="true">close</span>
            </button>
          )}
        </span>
      ))}
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => draft && addTag(draft)}
        placeholder={tags.length === 0 ? (placeholder ?? 'Type and press Enter') : ''}
        disabled={disabled}
        className="flex-1 min-w-[80px] bg-transparent text-xs text-[var(--color-text)] outline-none placeholder:text-[var(--color-text-faint)]"
      />
    </div>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function FormField({ field, value, onChange, error, disabled }: FormFieldProps) {
  const displayLabel = field.label_zh ?? field.label;
  const cls = error ? inputError : inputNormal;
  const strVal = value != null ? String(value) : '';
  const hintId = field.hint ? `hint-${field.key}` : undefined;
  const errorId = error ? `error-${field.key}` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const handleChange = (v: string) => {
    if (field.type === 'currency' || field.type === 'number') {
      onChange(field.key, v === '' ? null : v);
    } else {
      onChange(field.key, v || null);
    }
  };

  // Label (hidden for toggle/checkbox which show inline)
  const showLabel = field.type !== 'toggle' && field.type !== 'checkbox';

  return (
    <div className="space-y-1">
      {showLabel && (
        <label className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1">
          {displayLabel}
          {field.required && <span className="text-[var(--color-danger)]">*</span>}
        </label>
      )}

      {/* ── S3-1: Toggle ── */}
      {field.type === 'toggle' ? (
        <div className="flex items-center justify-between py-1">
          <label className="text-xs text-[var(--color-text)] flex items-center gap-1">
            {displayLabel}
            {field.required && <span className="text-[var(--color-danger)]">*</span>}
          </label>
          <ToggleField
            checked={Boolean(value)}
            onChange={(v) => onChange(field.key, v)}
            disabled={disabled}
          />
        </div>
      ) : field.type === 'checkbox' ? (
        /* ── S3-1: Checkbox ── */
        <label className={`flex items-center gap-2.5 py-1 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(field.key, e.target.checked)}
            disabled={disabled}
            className="w-4 h-4 rounded border-[var(--color-border)] text-[var(--color-primary)] accent-[var(--color-primary)]"
          />
          <span className="text-xs text-[var(--color-text)]">
            {displayLabel}
            {field.required && <span className="text-[var(--color-danger)] ml-0.5">*</span>}
          </span>
        </label>
      ) : field.type === 'slider' ? (
        /* ── S3-1: Slider ── */
        <SliderField
          value={Number(value ?? field.min ?? 0)}
          min={field.min ?? 0}
          max={field.max ?? 100}
          step={field.step ?? 1}
          unit={field.unit}
          onChange={(v) => onChange(field.key, v)}
          disabled={disabled}
        />
      ) : field.type === 'multi_select' ? (
        /* ── S3-1: Multi-select ── */
        <MultiSelectField
          options={field.options ?? []}
          selected={Array.isArray(value) ? value as string[] : []}
          onChange={(v) => onChange(field.key, v)}
          disabled={disabled}
          placeholder={field.placeholder}
        />
      ) : field.type === 'tag_input' ? (
        /* ── S3-1: Tag input ── */
        <TagInputField
          tags={Array.isArray(value) ? value as string[] : []}
          onChange={(v) => onChange(field.key, v)}
          disabled={disabled}
          placeholder={field.placeholder}
        />
      ) : field.type === 'select' && field.options ? (
        <select
          className={cls}
          value={strVal}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleChange(e.target.value)}
          disabled={disabled}
          aria-describedby={describedBy}
        >
          <option value="">{field.placeholder ?? `Select ${displayLabel}`}</option>
          {field.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea
          className={`${cls} min-h-[60px] resize-y`}
          value={strVal}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => handleChange(e.target.value)}
          placeholder={field.placeholder}
          disabled={disabled}
          rows={2}
          aria-describedby={describedBy}
        />
      ) : field.type === 'date' ? (
        <input
          type="date"
          className={cls}
          value={strVal}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleChange(e.target.value)}
          disabled={disabled}
          aria-describedby={describedBy}
        />
      ) : field.type === 'currency' ? (
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] text-[var(--color-text-faint)] font-bold">$</span>
          <input
            type="number"
            className={`${cls} pl-7`}
            value={strVal}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleChange(e.target.value)}
            placeholder={field.placeholder ?? '0.00'}
            disabled={disabled}
            min={field.min}
            step="0.01"
            aria-describedby={describedBy}
          />
        </div>
      ) : field.type === 'number' ? (
        <input
          type="number"
          className={cls}
          value={strVal}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleChange(e.target.value)}
          placeholder={field.placeholder}
          disabled={disabled}
          min={field.min}
          max={field.max}
          aria-describedby={describedBy}
        />
      ) : (
        <input
          type="text"
          className={cls}
          value={strVal}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleChange(e.target.value)}
          placeholder={field.placeholder}
          disabled={disabled}
          aria-describedby={describedBy}
        />
      )}

      {/* Hint text */}
      {field.hint && !error && (
        <p id={hintId} className="text-[10px] text-[var(--color-text-faint)]">{field.hint}</p>
      )}

      {error && (
        <p id={errorId} role="alert" className="text-[10px] text-[var(--color-danger)] flex items-center gap-1">
          <span className="material-symbols-outlined text-[10px]" aria-hidden="true">error</span>
          {error}
        </p>
      )}
    </div>
  );
}
