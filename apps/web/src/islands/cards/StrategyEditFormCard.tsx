import React from 'react';
import { CardForm } from './CardForm.js';
import type { FormFieldDef } from './FormField.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const STRATEGY_EDIT_FIELDS: FormFieldDef[] = [
  {
    key: 'name',
    label: 'Strategy Name',
    label_zh: '策略名称',
    type: 'text',
    required: true,
    placeholder: 'e.g., Growth Portfolio Alpha',
  },
  {
    key: 'risk_tolerance',
    label: 'Risk Tolerance',
    label_zh: '风险偏好',
    type: 'select',
    required: true,
    options: [
      { value: 'conservative', label: '保守 Conservative' },
      { value: 'moderate', label: '中等 Moderate' },
      { value: 'aggressive', label: '激进 Aggressive' },
    ],
  },
  {
    key: 'investment_horizon',
    label: 'Investment Horizon',
    label_zh: '投资期限',
    type: 'select',
    required: false,
    options: [
      { value: 'short', label: '短期 (<2年)' },
      { value: 'medium', label: '中期 (2-7年)' },
      { value: 'long', label: '长期 (>7年)' },
    ],
  },
  {
    key: 'methodology',
    label: 'Methodology',
    label_zh: '投资方法论',
    type: 'text',
    required: false,
    placeholder: 'e.g., Value investing, Momentum',
  },
  {
    key: 'refinement_instructions',
    label: 'Refinement Instructions',
    label_zh: '调整说明',
    type: 'textarea',
    required: false,
    placeholder: 'Describe what you want to change...',
  },
];

export function StrategyEditFormCard({ data, title, subtitle }: Props) {
  const strategyId = data.strategy_id ? String(data.strategy_id) : '';
  const goalId = data.goal_id ? String(data.goal_id) : '';
  const currentValues = (data.current ?? {}) as Record<string, unknown>;

  return (
    <CardForm
      cardType="strategy_edit_form"
      icon="tune"
      title={title}
      subtitle={subtitle ?? 'Modify strategy parameters'}
      accentColor="primary"
      fields={STRATEGY_EDIT_FIELDS}
      initialValues={currentValues}
      submitLabel="Update Strategy"
      submitIcon="save"
      meta={{ _setup_type: 'strategy', strategy_id: strategyId, goal_id: goalId }}
    />
  );
}
