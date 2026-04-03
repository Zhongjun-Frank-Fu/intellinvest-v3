import React from 'react';
import { CardForm } from './CardForm.js';
import type { FormFieldDef } from './FormField.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const TASK_CREATE_FIELDS: FormFieldDef[] = [
  {
    key: 'title',
    label: 'Task Title',
    label_zh: '任务名称',
    type: 'text',
    required: true,
    placeholder: 'e.g., Buy 10 shares of AAPL',
  },
  {
    key: 'action_type',
    label: 'Action Type',
    label_zh: '操作类型',
    type: 'select',
    required: true,
    options: [
      { value: 'buy', label: 'Buy' },
      { value: 'sell', label: 'Sell' },
      { value: 'hold', label: 'Hold / Monitor' },
      { value: 'rebalance', label: 'Rebalance' },
      { value: 'research', label: 'Research' },
      { value: 'monitor', label: 'Monitor' },
      { value: 'alert', label: 'Set Alert' },
    ],
  },
  {
    key: 'target_asset',
    label: 'Target Asset',
    label_zh: '目标资产',
    type: 'text',
    required: false,
    placeholder: 'e.g., AAPL, SPY',
  },
  {
    key: 'target_quantity',
    label: 'Quantity',
    label_zh: '数量',
    type: 'number',
    required: false,
    placeholder: '10',
    min: 0,
  },
  {
    key: 'due_date',
    label: 'Due Date',
    label_zh: '截止日期',
    type: 'date',
    required: false,
  },
  {
    key: 'category',
    label: 'Category',
    label_zh: '分类',
    type: 'select',
    required: false,
    options: [
      { value: 'must', label: 'Must Do' },
      { value: 'should', label: 'Should Do' },
      { value: 'optional', label: 'Optional' },
    ],
  },
  {
    key: 'description',
    label: 'Description',
    label_zh: '描述',
    type: 'textarea',
    required: false,
    placeholder: 'Additional details or rationale...',
  },
];

export function TaskCreateFormCard({ data, title, subtitle }: Props) {
  // Unified: read 'collected' (new backend key), with fallback to legacy 'prefilled' / 'prefill'
  const prefilled = (data.collected ?? data.prefilled ?? data.prefill ?? {}) as Record<string, unknown>;
  const confidence = typeof data.confidence === 'number' ? data.confidence : 0;
  const strategyId = data.strategy_id ? String(data.strategy_id) : undefined;

  return (
    <CardForm
      cardType="task_create_form"
      icon="add_task"
      title={title}
      subtitle={subtitle ?? 'Create a new task'}
      accentColor="accent"
      fields={TASK_CREATE_FIELDS}
      initialValues={prefilled}
      submitLabel="Create Task"
      submitIcon="add_circle"
      progress={confidence}
      meta={{ _setup_type: 'task', ...(strategyId ? { strategy_id: strategyId } : {}) }}
    />
  );
}
