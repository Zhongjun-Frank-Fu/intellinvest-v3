import React from 'react';
import { CardForm } from './CardForm.js';
import type { FormFieldDef } from './FormField.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const STRATEGY_FIELDS: FormFieldDef[] = [
  {
    key: 'goal_title',
    label: 'Goal Title',
    label_zh: '投资目标',
    type: 'text',
    required: true,
    placeholder: 'e.g., Long-term Growth',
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
    key: 'experience_level',
    label: 'Experience Level',
    label_zh: '投资经验',
    type: 'select',
    required: false,
    options: [
      { value: 'beginner', label: '新手 Beginner' },
      { value: 'intermediate', label: '有经验 Intermediate' },
      { value: 'advanced', label: '资深 Advanced' },
    ],
  },
  {
    key: 'preferred_assets',
    label: 'Preferred Assets',
    label_zh: '偏好资产',
    type: 'text',
    required: false,
    placeholder: 'e.g., US Stocks, ETFs, Bonds',
  },
  {
    key: 'strategy_style',
    label: 'Strategy Style',
    label_zh: '策略类型偏好',
    type: 'select',
    required: false,
    options: [
      { value: 'auto', label: 'AI 推荐 (Auto)' },
      { value: 'trend_following', label: '趋势跟踪 Trend Following (SMA/Turtle)' },
      { value: 'momentum', label: '动量 Momentum (MACD/Momentum)' },
      { value: 'mean_reversion', label: '均值回归 Mean Reversion (RSI/Bollinger)' },
      { value: 'breakout', label: '突破 Breakout (Dual Thrust)' },
    ],
  },
];

export function StrategySetupFormCard({ data, title, subtitle }: Props) {
  // Unified key: 'collected', with fallback to legacy 'prefill' / 'prefilled'
  const collected = (data.collected ?? data.prefill ?? data.prefilled ?? {}) as Record<string, unknown>;
  const confidence = typeof data.confidence === 'number' ? data.confidence : 0;

  return (
    <CardForm
      cardType="strategy_setup_form"
      icon="psychology"
      title={title}
      subtitle={subtitle}
      accentColor="primary"
      fields={STRATEGY_FIELDS}
      initialValues={collected}
      submitLabel="Generate Strategy"
      submitIcon="auto_awesome"
      progress={confidence}
      meta={{ _setup_type: 'strategy' }}
    />
  );
}
