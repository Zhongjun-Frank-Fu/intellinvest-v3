/**
 * Preset Texts — All user-facing template text for the HSM.
 *
 * IMPORTANT: Every string in this file is Subject to Translation Dictionary.
 * All text will be localized in future i18n passes. Use the @i18n marker.
 */

import type { PresetTextEntry } from './types.js';

// ─── System Entry Preset Texts ──────────────────────────────────────────────
// Used when user enters chat via system button (source=system).
// Zero AI token cost — pure template text.

/** @i18n Subject to Translation Dictionary */
export const PRESET_TEXTS: Record<string, PresetTextEntry> = {
  'generate-strategy': {
    /** @i18n */ user_message: '帮我生成一个投资策略',
    /** @i18n */ ai_response: '好的！让我来帮您制定投资策略。我需要了解一些关键信息来为您量身定制方案：\n\n1. 您的投资目标是什么？（如退休、买房、教育基金等）\n2. 您能承受多大的风险？（保守/稳健/激进）\n3. 您的投资期限是多长？',
    flow_id: 'strategy-generation',
    initial_page: 'collecting',
  },
  'strategy-refine': {
    /** @i18n */ user_message: '优化我的投资策略',
    /** @i18n */ ai_response: '我来分析您当前的策略表现，并寻找优化机会。请告诉我您想优化哪个策略，或者希望改善哪个方面？',
    flow_id: 'strategy-generation',
    initial_page: 'collecting',
  },
  'portfolio-review': {
    /** @i18n */ user_message: '帮我检查投资组合',
    /** @i18n */ ai_response: '让我来为您进行投资组合健康检查。我将分析您的持仓分布、行业集中度、风险敞口，以及与基准的偏差。',
    flow_id: 'portfolio-operation',
    initial_page: 'executing',
  },
  'risk-analysis': {
    /** @i18n */ user_message: '分析我的投资风险',
    /** @i18n */ ai_response: '我将进行全面的风险评估，包括 VaR（在险价值）、压力测试和最大回撤分析。请稍候。',
    flow_id: 'risk-analysis',
    initial_page: 'executing',
  },
  'market-analysis': {
    /** @i18n */ user_message: '分析当前市场行情',
    /** @i18n */ ai_response: '让我为您汇总最新的市场数据、情绪指标和行业动向。这将包括主要指数、VIX 恐慌指数和板块轮动。',
    flow_id: 'market-analysis',
    initial_page: 'executing',
  },
  'analyze-stock': {
    /** @i18n */ user_message: '分析股票',
    /** @i18n */ ai_response: '让我为您进行深度股票分析，包括技术指标、关键支撑/阻力位和动量信号。',
    flow_id: 'stock-analysis',
    initial_page: 'executing',
  },
  'analyze-news': {
    /** @i18n */ user_message: '分析最新市场新闻',
    /** @i18n */ ai_response: '让我为您分析最新的市场新闻及其对您持仓的潜在影响。',
    flow_id: 'market-analysis',
    initial_page: 'executing',
  },
  'generate-tasks': {
    /** @i18n */ user_message: '查看今天的投资任务',
    /** @i18n */ ai_response: '我来为您整理基于当前策略和市场状况的每日任务清单。',
    flow_id: 'task-management',
    initial_page: 'executing',
  },
  'generate-report': {
    /** @i18n */ user_message: '生成投资绩效报告',
    /** @i18n */ ai_response: '让我为您编制包含归因分析和 AI 建议的完整绩效报告。',
    flow_id: 'report-generation',
    initial_page: 'executing',
  },
  'rebalance': {
    /** @i18n */ user_message: '帮我做投资组合再平衡',
    /** @i18n */ ai_response: '我将分析您当前的资产配置偏离情况，并给出最优的再平衡建议，同时考虑税务影响。',
    flow_id: 'portfolio-operation',
    initial_page: 'executing',
  },
  'compliance-check': {
    /** @i18n */ user_message: '进行合规检查',
    /** @i18n */ ai_response: '我将对您的持仓和待执行订单进行全面的合规审查，检查集中度限制和交易规则。',
    flow_id: 'portfolio-operation',
    initial_page: 'executing',
  },
  'set-goal': {
    /** @i18n */ user_message: '设定投资目标',
    /** @i18n */ ai_response: '让我帮您设定一个清晰的投资目标。请告诉我：\n\n1. 目标名称（如退休基金、应急储蓄等）\n2. 目标金额\n3. 期望达成日期',
    flow_id: 'goal-management',
    initial_page: 'collecting',
  },
  'goal-update': {
    /** @i18n */ user_message: '修改投资目标',
    /** @i18n */ ai_response: '好的，请告诉我您想修改哪个目标，以及需要更新的内容。',
    flow_id: 'goal-management',
    initial_page: 'collecting',
  },
  'goal-progress': {
    /** @i18n */ user_message: '查看目标进度',
    /** @i18n */ ai_response: '让我为您查看各个投资目标的当前进度和剩余时间。',
    flow_id: 'goal-management',
    initial_page: 'executing',
  },
  'general-help': {
    /** @i18n */ user_message: '我想了解这个平台能做什么',
    /** @i18n */ ai_response: '欢迎使用 IntelliInvest！我是您的 AI 投资顾问，可以帮您：\n\n• 设定投资目标并追踪进度\n• 分析个股（技术面 + 基本面）\n• 生成个性化投资策略\n• 检查投资组合健康状况\n• 扫描市场动量信号\n• 生成绩效报告\n\n您想从哪里开始？',
  },
  'momentum-scan': {
    /** @i18n */ user_message: '扫描市场动量信号',
    /** @i18n */ ai_response: '让我扫描当前市场中最强的动量信号，包括 RSI、MACD 和成交量异动。',
    flow_id: 'market-analysis',
    initial_page: 'executing',
  },
  'sector-analysis': {
    /** @i18n */ user_message: '查看行业板块分析',
    /** @i18n */ ai_response: '让我为您展示行业板块的表现热力图和资金流向数据。',
    flow_id: 'market-analysis',
    initial_page: 'executing',
  },
  'earnings-analysis': {
    /** @i18n */ user_message: '查看财报分析',
    /** @i18n */ ai_response: '让我为您分析最新的财报数据，包括营收趋势和 EPS 表现。',
    flow_id: 'market-analysis',
    initial_page: 'executing',
  },
};

// ─── Flow Status Messages ───────────────────────────────────────────────────
// Used within flows for state transitions.

/** @i18n Subject to Translation Dictionary */
const FLOW_STATUS_TEXTS: Record<string, string> = {
  /** @i18n */ collecting: '还需要了解以下信息：{missing_params_list}',
  /** @i18n */ confirming: '请确认以下内容：\n\n{params_summary}\n\n确认无误请说「确认」，需要修改请告诉我。',
  /** @i18n */ executing: '正在为您处理，请稍候...',
  /** @i18n */ completed: '已完成！以下是结果：',
  /** @i18n */ error: '抱歉，处理时遇到了问题：{error_message}。您可以说「重试」或修改参数。',
  /** @i18n */ interrupt_confirm: '您似乎想做别的事情。要中断当前的{flow_name}吗？请说「确认」中断，或继续当前操作。',
  /** @i18n */ backtrack: '好的，让我们回到上一步。',
  /** @i18n */ abort: '已取消{flow_name}。有什么其他我可以帮助的吗？',
};

/**
 * Get the preset text entry for a system intent.
 * Falls back to a generic response if intent not found.
 */
export function getPresetText(intent: string): PresetTextEntry {
  return PRESET_TEXTS[intent] ?? {
    user_message: intent,
    ai_response: '让我来帮您处理这个请求。',
  };
}

/**
 * Get a flow status message with variable interpolation.
 */
export function getFlowStatusText(
  status: string,
  vars?: Record<string, string>,
): string {
  let text = FLOW_STATUS_TEXTS[status] ?? '';
  if (vars) {
    for (const [key, value] of Object.entries(vars)) {
      text = text.replace(`{${key}}`, value);
    }
  }
  return text;
}

/**
 * Get all preset intents (for validation).
 */
export function getPresetIntents(): string[] {
  return Object.keys(PRESET_TEXTS);
}
