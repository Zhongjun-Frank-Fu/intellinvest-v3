/**
 * Live Clock — Real-time market clock implementation.
 *
 * Implements IClock for live trading. Uses US market hours
 * (NYSE/NASDAQ: 9:30 AM - 4:00 PM Eastern, Mon-Fri).
 */

import type { IClock } from '../types.js';

/** US market holidays (major ones). Updated annually. */
const MARKET_HOLIDAYS_2026 = new Set([
  '2026-01-01', // New Year's Day
  '2026-01-19', // MLK Day
  '2026-02-16', // Presidents' Day
  '2026-04-03', // Good Friday
  '2026-05-25', // Memorial Day
  '2026-07-03', // Independence Day (observed)
  '2026-09-07', // Labor Day
  '2026-11-26', // Thanksgiving
  '2026-12-25', // Christmas
]);

export class LiveClock implements IClock {
  private holidays: Set<string>;

  constructor(holidays?: Set<string>) {
    this.holidays = holidays ?? MARKET_HOLIDAYS_2026;
  }

  now(): Date {
    return new Date();
  }

  isMarketOpen(): boolean {
    const now = this.now();
    const eastern = this.toEastern(now);

    // Weekend check
    const day = eastern.getDay();
    if (day === 0 || day === 6) return false;

    // Holiday check
    const dateStr = eastern.toISOString().slice(0, 10);
    if (this.holidays.has(dateStr)) return false;

    // Market hours: 9:30 AM - 4:00 PM Eastern
    const hours = eastern.getHours();
    const minutes = eastern.getMinutes();
    const totalMinutes = hours * 60 + minutes;

    const marketOpen = 9 * 60 + 30;  // 9:30 AM
    const marketClose = 16 * 60;     // 4:00 PM

    return totalMinutes >= marketOpen && totalMinutes < marketClose;
  }

  /** Minutes until market opens (0 if already open, negative if closed for the day). */
  minutesUntilOpen(): number {
    const now = this.now();
    const eastern = this.toEastern(now);
    const hours = eastern.getHours();
    const minutes = eastern.getMinutes();
    const totalMinutes = hours * 60 + minutes;
    const marketOpen = 9 * 60 + 30;

    if (this.isMarketOpen()) return 0;
    if (totalMinutes < marketOpen) return marketOpen - totalMinutes;
    return -1; // Market closed for the day
  }

  private toEastern(date: Date): Date {
    // Convert to Eastern Time using Intl API
    const eastern = new Date(date.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    return eastern;
  }
}
