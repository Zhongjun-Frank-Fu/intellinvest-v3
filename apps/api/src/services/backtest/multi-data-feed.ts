/**
 * Multi-Asset Data Feed
 *
 * Synchronizes multiple single-symbol DataFeeds by date.
 * Takes the union of all dates, filling missing bars with the previous close.
 * All feeds advance in lockstep to the same date.
 */

import type { Bar, IDataFeed, IMultiDataFeed } from './types.js';
import { DataFeed } from './data-feed.js';

export class MultiDataFeed implements IMultiDataFeed {
  private readonly feeds: Map<string, DataFeed>;
  private readonly dates: string[];
  private dateIndex: number = 0;

  /**
   * @param barsMap - Map of symbol → OHLCV bars (each sorted by date ascending)
   */
  constructor(barsMap: Map<string, Bar[]>) {
    // Collect all unique dates and sort
    const dateSet = new Set<string>();
    for (const bars of barsMap.values()) {
      for (const bar of bars) dateSet.add(bar.date);
    }
    this.dates = [...dateSet].sort();

    // Build aligned bars per symbol (fill missing dates with previous close)
    this.feeds = new Map();
    for (const [symbol, rawBars] of barsMap) {
      const barsByDate = new Map<string, Bar>();
      for (const bar of rawBars) barsByDate.set(bar.date, bar);

      const aligned: Bar[] = [];
      let lastBar: Bar | null = null;
      for (const date of this.dates) {
        const bar = barsByDate.get(date);
        if (bar) {
          aligned.push(bar);
          lastBar = bar;
        } else if (lastBar) {
          // Forward-fill with previous close
          aligned.push({
            date,
            open: lastBar.close,
            high: lastBar.close,
            low: lastBar.close,
            close: lastBar.close,
            volume: 0,
          });
        } else {
          // No data yet for this symbol — use first available bar's open
          const firstBar = rawBars[0];
          if (firstBar) {
            aligned.push({
              date,
              open: firstBar.open,
              high: firstBar.open,
              low: firstBar.open,
              close: firstBar.open,
              volume: 0,
            });
          }
        }
      }

      this.feeds.set(symbol, new DataFeed(symbol, aligned));
    }
  }

  getSymbols(): string[] {
    return [...this.feeds.keys()];
  }

  getFeed(symbol: string): IDataFeed {
    const feed = this.feeds.get(symbol);
    if (!feed) throw new Error(`Symbol not found in multi-feed: ${symbol}`);
    return feed;
  }

  currentDate(): string {
    return this.dates[this.dateIndex] ?? '';
  }

  advance(): boolean {
    if (this.dateIndex >= this.dates.length - 1) return false;
    this.dateIndex++;
    // Advance all feeds to the same index
    for (const feed of this.feeds.values()) {
      feed.seekTo(this.dateIndex);
    }
    return true;
  }

  reset(): void {
    this.dateIndex = 0;
    for (const feed of this.feeds.values()) {
      feed.seekTo(0);
    }
  }

  /** Total number of dates. */
  get length(): number {
    return this.dates.length;
  }

  /** Seek all feeds to a specific index. */
  seekTo(index: number): void {
    this.dateIndex = Math.max(0, Math.min(index, this.dates.length - 1));
    for (const feed of this.feeds.values()) {
      feed.seekTo(this.dateIndex);
    }
  }
}
