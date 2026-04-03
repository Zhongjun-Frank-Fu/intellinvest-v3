import React from 'react';
import { CardForm } from './CardForm.js';
import type { FormFieldDef } from './FormField.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const GOAL_FIELDS: FormFieldDef[] = [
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
    placeholder: '100000',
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
    placeholder: 'Describe your investment goal...',
  },
];

export function GoalSetupFormCard({ data, title, subtitle }: Props) {
  // Extract pre-filled values from backend (unified key: 'collected', with fallback to legacy keys)
  const collected = (data.collected ?? data.prefill ?? data.prefilled ?? {}) as Record<string, unknown>;
  const confidence = typeof data.confidence === 'number' ? data.confidence : 0;

  return (
    <CardForm
      cardType="goal_setup_form"
      icon="flag"
      title={title}
      subtitle={subtitle}
      accentColor="primary"
      fields={GOAL_FIELDS}
      initialValues={collected}
      submitLabel="Create Goal"
      submitIcon="add_circle"
      progress={confidence}
      meta={{ _setup_type: 'goal' }}
    />
  );
}
