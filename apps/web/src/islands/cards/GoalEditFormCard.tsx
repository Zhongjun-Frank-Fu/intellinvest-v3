import React from 'react';
import { CardForm } from './CardForm.js';
import type { FormFieldDef } from './FormField.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const GOAL_EDIT_FIELDS: FormFieldDef[] = [
  {
    key: 'title',
    label: 'Goal Title',
    label_zh: '目标名称',
    type: 'text',
    required: true,
    placeholder: 'e.g., Retirement Fund',
  },
  {
    key: 'target_amount',
    label: 'Target Amount',
    label_zh: '目标金额',
    type: 'currency',
    required: false,
  },
  {
    key: 'target_date',
    label: 'Target Date',
    label_zh: '目标日期',
    type: 'date',
    required: false,
  },
  {
    key: 'priority',
    label: 'Priority',
    label_zh: '优先级',
    type: 'select',
    required: false,
    options: [
      { value: '1', label: '最高 (P1)' },
      { value: '2', label: '高 (P2)' },
      { value: '3', label: '中等 (P3)' },
      { value: '4', label: '低 (P4)' },
      { value: '5', label: '最低 (P5)' },
    ],
  },
  {
    key: 'description',
    label: 'Description',
    label_zh: '描述',
    type: 'textarea',
    required: false,
  },
  {
    key: 'status',
    label: 'Status',
    label_zh: '状态',
    type: 'select',
    required: false,
    options: [
      { value: 'active', label: 'Active' },
      { value: 'achieved', label: 'Achieved' },
      { value: 'abandoned', label: 'Abandoned' },
    ],
  },
];

export function GoalEditFormCard({ data, title, subtitle }: Props) {
  const goalId = data.goal_id ? String(data.goal_id) : '';
  const currentValues = (data.current ?? {}) as Record<string, unknown>;

  return (
    <CardForm
      cardType="goal_edit_form"
      icon="edit"
      title={title}
      subtitle={subtitle ?? 'Edit goal details'}
      accentColor="primary"
      fields={GOAL_EDIT_FIELDS}
      initialValues={currentValues}
      submitLabel="Update Goal"
      submitIcon="save"
      meta={{ _setup_type: 'goal', goal_id: goalId }}
    />
  );
}
