/**
 * useEditableCard — Hook for card inline editing.
 *
 * Phase S3-2: Enables data display cards to toggle into edit mode,
 * modify values in-place, and submit changes via the form pipeline.
 *
 * Usage:
 * ```tsx
 * const { editing, editValues, startEdit, cancelEdit, setField, submitEdit, submitting } = useEditableCard({
 *   cardType: 'goal_edit_form',
 *   initialData: { title: 'Retirement', target_amount: 100000 },
 * });
 * ```
 */
import { useState, useCallback, useRef } from 'react';
import { useCardActions } from './useCardActions.js';

export interface UseEditableCardOptions {
  /** The card_type to emit on submit (e.g., 'goal_edit_form') */
  cardType: string;
  /** Initial data values to populate the edit form */
  initialData: Record<string, unknown>;
  /** Extra metadata to include in the form_data payload */
  meta?: Record<string, unknown>;
  /** Optional callback after successful submit dispatch */
  onSubmit?: (values: Record<string, unknown>) => void;
}

export interface UseEditableCardReturn {
  /** Whether the card is in edit mode */
  editing: boolean;
  /** Current edit values (mutable copy of initialData) */
  editValues: Record<string, unknown>;
  /** Enter edit mode */
  startEdit: () => void;
  /** Cancel edit mode, reverting to original values */
  cancelEdit: () => void;
  /** Update a single field value */
  setField: (key: string, value: unknown) => void;
  /** Submit the edit (dispatches card:form-submit event) */
  submitEdit: () => void;
  /** Whether a submit is in progress */
  submitting: boolean;
}

export function useEditableCard({
  cardType,
  initialData,
  meta = {},
  onSubmit,
}: UseEditableCardOptions): UseEditableCardReturn {
  const { submitForm } = useCardActions();
  const [editing, setEditing] = useState(false);
  const [editValues, setEditValues] = useState<Record<string, unknown>>({});
  const [submitting, setSubmitting] = useState(false);
  const initialRef = useRef(initialData);

  // Keep initialRef in sync if initialData changes
  initialRef.current = initialData;

  const startEdit = useCallback(() => {
    setEditValues({ ...initialRef.current });
    setEditing(true);
    setSubmitting(false);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditing(false);
    setEditValues({});
    setSubmitting(false);
  }, []);

  const setField = useCallback((key: string, value: unknown) => {
    setEditValues((prev: Record<string, unknown>) => ({ ...prev, [key]: value }));
  }, []);

  const submitEdit = useCallback(() => {
    setSubmitting(true);
    const payload = { ...meta, ...editValues };
    submitForm(cardType, payload);
    onSubmit?.(payload);
    // Optimistic: stay in submitting state until card is replaced by new data
    // (cross-turn card update will handle the reset via S3-4)
    setTimeout(() => {
      setEditing(false);
      setSubmitting(false);
    }, 500);
  }, [cardType, meta, editValues, submitForm, onSubmit]);

  return {
    editing,
    editValues,
    startEdit,
    cancelEdit,
    setField,
    submitEdit,
    submitting,
  };
}
