import React from 'react';
import { CardForm } from './CardForm.js';
import type { FormFieldDef } from './FormField.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const TASK_EDIT_FIELDS: FormFieldDef[] = [
  {
    key: 'title',
    label: 'Task Title',
    label_zh: '任务名称',
    type: 'text',
    required: true,
  },
  {
    key: 'action_type',
    label: 'Action Type',
    label_zh: '操作类型',
    type: 'select',
    required: false,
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
  },
  {
    key: 'target_quantity',
    label: 'Quantity',
    label_zh: '数量',
    type: 'number',
    required: false,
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
    key: 'status',
    label: 'Status',
    label_zh: '状态',
    type: 'select',
    required: false,
    options: [
      { value: 'pending', label: 'Pending' },
      { value: 'active', label: 'Active' },
      { value: 'completed', label: 'Completed' },
      { value: 'skipped', label: 'Skipped' },
      { value: 'cancelled', label: 'Cancelled' },
    ],
  },
  {
    key: 'description',
    label: 'Description',
    label_zh: '描述',
    type: 'textarea',
    required: false,
  },
];

export function TaskEditFormCard({ data, title, subtitle }: Props) {
  const taskId = data.task_id ? String(data.task_id) : '';
  const dailyTaskId = data.daily_task_id ? String(data.daily_task_id) : '';
  const currentValues = (data.current ?? {}) as Record<string, unknown>;

  return (
    <CardForm
      cardType="task_edit_form"
      icon="edit_note"
      title={title}
      subtitle={subtitle ?? 'Edit task details'}
      accentColor="accent"
      fields={TASK_EDIT_FIELDS}
      initialValues={currentValues}
      submitLabel="Update Task"
      submitIcon="save"
      meta={{ _setup_type: 'task', task_id: taskId, daily_task_id: dailyTaskId }}
    />
  );
}
