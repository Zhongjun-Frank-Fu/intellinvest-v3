/**
 * EditableCardShell — CardShell wrapper with inline edit mode.
 *
 * Phase S3-2: Adds an edit toggle button to the header, and swaps
 * the card body between display mode and edit form when toggled.
 *
 * Usage:
 * ```tsx
 * <EditableCardShell
 *   icon="flag"
 *   title="My Goal"
 *   editable
 *   editableHook={editableCard}
 *   editFields={GOAL_FIELDS}
 *   {...shellProps}
 * >
 *   {/* Display mode content *\/}
 * </EditableCardShell>
 * ```
 */
import React from 'react';
import { CardShell } from './CardShell.js';
import { FormField } from './FormField.js';
import type { FormFieldDef } from './FormField.js';
import type { UseEditableCardReturn } from './useEditableCard.js';

type AccentColor = 'primary' | 'accent' | 'danger' | 'warning';

interface EditableCardShellProps {
  icon: string;
  title: string;
  subtitle?: string;
  accentColor?: AccentColor;
  /** Whether the card supports inline editing */
  editable?: boolean;
  /** The editable card hook return (from useEditableCard) */
  editableHook?: UseEditableCardReturn;
  /** Field definitions for edit mode */
  editFields?: FormFieldDef[];
  /** Non-edit-mode action buttons */
  actions?: React.ReactNode;
  /** Extra header element (shown in display mode) */
  headerRight?: React.ReactNode;
  /** Display-mode content */
  children: React.ReactNode;
}

export function EditableCardShell({
  icon,
  title,
  subtitle,
  accentColor = 'primary',
  editable = false,
  editableHook,
  editFields = [],
  actions,
  headerRight,
  children,
}: EditableCardShellProps) {
  const isEditing = editable && editableHook?.editing;

  // Edit mode toggle button (shown in header)
  const editToggle = editable && editableHook && !isEditing ? (
    <button
      onClick={editableHook.startEdit}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:bg-[var(--color-primary)]/5 transition-all"
      title="Edit"
    >
      <span className="material-symbols-outlined text-[14px]">edit</span>
    </button>
  ) : null;

  // Combine headerRight with edit toggle
  const headerRightComposed = (
    <div className="flex items-center gap-1.5">
      {headerRight}
      {editToggle}
    </div>
  );

  // Edit mode actions (save / cancel)
  const editActions = isEditing && editableHook ? (
    <div className="flex gap-2 w-full">
      <button
        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium bg-[var(--color-primary)] text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
        onClick={editableHook.submitEdit}
        disabled={editableHook.submitting}
      >
        <span className="material-symbols-outlined text-sm">
          {editableHook.submitting ? 'hourglass_empty' : 'check'}
        </span>
        {editableHook.submitting ? 'Saving...' : 'Save'}
      </button>
      <button
        className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium border border-[var(--color-border)] text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] transition-colors"
        onClick={editableHook.cancelEdit}
        disabled={editableHook.submitting}
      >
        Cancel
      </button>
    </div>
  ) : null;

  return (
    <CardShell
      icon={icon}
      title={title}
      subtitle={isEditing ? 'Editing...' : subtitle}
      accentColor={isEditing ? 'warning' : accentColor}
      headerRight={headerRightComposed}
      actions={isEditing ? editActions : actions}
    >
      {isEditing && editableHook ? (
        /* Edit mode: render form fields */
        <div className="grid grid-cols-2 gap-3 card-edit-enter">
          {editFields.map((f) => (
            <div
              key={f.key}
              className={
                f.type === 'textarea' || f.type === 'multi_select' || f.type === 'tag_input' || f.type === 'slider'
                  ? 'col-span-2'
                  : ''
              }
            >
              <FormField
                field={f}
                value={editableHook.editValues[f.key]}
                onChange={editableHook.setField}
                disabled={editableHook.submitting}
              />
            </div>
          ))}
        </div>
      ) : (
        /* Display mode: normal card content */
        children
      )}
    </CardShell>
  );
}
