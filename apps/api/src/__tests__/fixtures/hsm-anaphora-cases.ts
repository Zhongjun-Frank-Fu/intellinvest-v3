/**
 * T05: Anaphora Resolution + Focus Stack Test Cases
 *
 * Tests pronouns/referential expressions resolving from focus_stack.
 */

import type { FocusEntry } from '../../modules/chat/hsm/types.js';

export interface AnaphoraTestCase {
  message: string;
  lang: 'en' | 'zh';
  /** Focus stack to inject into state */
  focus_stack: FocusEntry[];
  /** Whether anaphora should be detected */
  expect_detected: boolean;
  /** Expected resolved tickers (empty if not detected) */
  expect_tickers: string[];
  /** Expected resolved sectors (empty if not detected) */
  expect_sectors: string[];
  label?: string;
}

const recentTs = Date.now() - 30_000; // 30s ago (well within 10min window)
const expiredTs = Date.now() - 11 * 60 * 1000; // 11min ago (expired)

const AAPL_FOCUS: FocusEntry = { tickers: ['AAPL'], sectors: [], intent: 'analyze-stock', turn_id: 1, ts: recentTs };
const MSFT_FOCUS: FocusEntry = { tickers: ['MSFT'], sectors: ['tech'], intent: 'analyze-stock', turn_id: 0, ts: recentTs };
const EXPIRED_FOCUS: FocusEntry = { tickers: ['TSLA'], sectors: [], intent: 'analyze-stock', turn_id: 0, ts: expiredTs };
const TECH_FOCUS: FocusEntry = { tickers: [], sectors: ['tech'], intent: 'sector-analysis', turn_id: 2, ts: recentTs };

export const ANAPHORA_CASES: AnaphoraTestCase[] = [
  // ── English anaphora patterns ──
  {
    message: 'what about it',
    lang: 'en',
    focus_stack: [AAPL_FOCUS],
    expect_detected: true,
    expect_tickers: ['AAPL'],
    expect_sectors: [],
    label: 'EN: "what about it" resolves to top focus ticker',
  },
  {
    message: 'tell me more',
    lang: 'en',
    focus_stack: [AAPL_FOCUS, MSFT_FOCUS],
    expect_detected: true,
    expect_tickers: ['AAPL'],
    expect_sectors: [],
    label: 'EN: "tell me more" resolves to most recent focus',
  },
  {
    message: 'how about that too',
    lang: 'en',
    focus_stack: [MSFT_FOCUS],
    expect_detected: true,
    expect_tickers: ['MSFT'],
    expect_sectors: ['tech'],
    label: 'EN: resolves both tickers and sectors from focus',
  },
  {
    message: 'the stock looks good',
    lang: 'en',
    focus_stack: [AAPL_FOCUS],
    expect_detected: true,
    expect_tickers: ['AAPL'],
    expect_sectors: [],
    label: 'EN: "the stock" resolves via anaphora',
  },

  // ── Chinese anaphora patterns ──
  {
    message: '再看看',
    lang: 'zh',
    focus_stack: [AAPL_FOCUS],
    expect_detected: true,
    expect_tickers: ['AAPL'],
    expect_sectors: [],
    label: 'ZH: "再看看" resolves to top focus',
  },
  {
    message: '那个怎么样',
    lang: 'zh',
    focus_stack: [MSFT_FOCUS],
    expect_detected: true,
    expect_tickers: ['MSFT'],
    expect_sectors: ['tech'],
    label: 'ZH: "那个" resolves to focus',
  },
  {
    message: '这支股票分析一下',
    lang: 'zh',
    focus_stack: [AAPL_FOCUS],
    expect_detected: true,
    expect_tickers: ['AAPL'],
    expect_sectors: [],
    label: 'ZH: "这支股票" resolves via anaphora',
  },
  {
    message: '继续',
    lang: 'zh',
    focus_stack: [AAPL_FOCUS],
    expect_detected: true,
    expect_tickers: ['AAPL'],
    expect_sectors: [],
    label: 'ZH: "继续" resolves to continue focus',
  },
  {
    message: '也分析一下',
    lang: 'zh',
    focus_stack: [MSFT_FOCUS],
    expect_detected: true,
    expect_tickers: ['MSFT'],
    expect_sectors: ['tech'],
    label: 'ZH: "也分析" resolves from focus',
  },
  {
    message: '刚才说的那家公司',
    lang: 'zh',
    focus_stack: [AAPL_FOCUS],
    expect_detected: true,
    expect_tickers: ['AAPL'],
    expect_sectors: [],
    label: 'ZH: "刚才说的" resolves to recent focus',
  },

  // ── No resolution cases ──
  {
    message: 'analyze AAPL',
    lang: 'en',
    focus_stack: [MSFT_FOCUS],
    expect_detected: false,
    expect_tickers: [],
    expect_sectors: [],
    label: 'Explicit ticker → no anaphora resolution needed',
  },
  {
    message: 'tell me more',
    lang: 'en',
    focus_stack: [],
    expect_detected: false,
    expect_tickers: [],
    expect_sectors: [],
    label: 'Empty focus stack → no resolution possible',
  },
  {
    message: 'tell me more',
    lang: 'en',
    focus_stack: [EXPIRED_FOCUS],
    expect_detected: false,
    expect_tickers: [],
    expect_sectors: [],
    label: 'Expired focus entry → no resolution',
  },
  {
    message: 'generate a strategy',
    lang: 'en',
    focus_stack: [AAPL_FOCUS],
    expect_detected: false,
    expect_tickers: [],
    expect_sectors: [],
    label: 'No anaphora pattern → no resolution',
  },

  // ── Sector-only resolution ──
  {
    message: 'what about that sector',
    lang: 'en',
    focus_stack: [TECH_FOCUS],
    expect_detected: true,
    expect_tickers: [],
    expect_sectors: ['tech'],
    label: 'Resolves sector-only focus entry',
  },
];

/**
 * Focus stack immutability test cases.
 * Tests that focus_stack operations never mutate the original array.
 */
export interface FocusImmutabilityCase {
  label: string;
  initial_stack: FocusEntry[];
  new_tickers: string[];
  new_sectors: string[];
  new_intent: string | null;
  /** Expected length of returned stack */
  expect_length: number;
  /** Whether result[0] should have the new tickers */
  expect_new_at_top: boolean;
}

export const FOCUS_IMMUTABILITY_CASES: FocusImmutabilityCase[] = [
  {
    label: 'prepend new entry to empty stack',
    initial_stack: [],
    new_tickers: ['AAPL'],
    new_sectors: [],
    new_intent: 'analyze-stock',
    expect_length: 1,
    expect_new_at_top: true,
  },
  {
    label: 'prepend new entry to existing stack',
    initial_stack: [MSFT_FOCUS],
    new_tickers: ['AAPL'],
    new_sectors: [],
    new_intent: 'analyze-stock',
    expect_length: 2,
    expect_new_at_top: true,
  },
  {
    label: 'no-op when tickers and sectors are empty',
    initial_stack: [AAPL_FOCUS],
    new_tickers: [],
    new_sectors: [],
    new_intent: null,
    expect_length: 1,
    expect_new_at_top: false,
  },
  {
    label: 'deduplicate same tickers+sectors (update ts)',
    initial_stack: [AAPL_FOCUS],
    new_tickers: ['AAPL'],
    new_sectors: [],
    new_intent: 'analyze-stock',
    expect_length: 1,
    expect_new_at_top: true,
  },
  {
    label: 'cap at MAX_FOCUS_DEPTH=5',
    initial_stack: Array.from({ length: 5 }, (_, i) => ({
      tickers: [`T${i}`], sectors: [], intent: null, turn_id: i, ts: recentTs,
    })),
    new_tickers: ['NEW'],
    new_sectors: [],
    new_intent: 'test',
    expect_length: 5,
    expect_new_at_top: true,
  },
];
