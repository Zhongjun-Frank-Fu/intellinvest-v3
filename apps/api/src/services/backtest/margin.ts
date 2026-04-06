/**
 * Margin Account Model
 *
 * Tracks margin requirements, leverage, and interest accrual for both
 * long margin and short selling positions.
 *
 * Implements Reg T-style margin:
 *   - Initial margin: 50% for longs, 150% for shorts (50% + 100% of short proceeds)
 *   - Maintenance margin: 25% for longs, 30% for shorts
 *   - Margin call triggers forced liquidation of worst-performing positions
 *
 * Interest model:
 *   - Long margin: broker call rate (annualized, daily accrual)
 *   - Short borrow: hard-to-borrow fee (annualized, daily accrual)
 */

export interface MarginConfig {
  enabled: boolean;
  /** Initial margin requirement for long positions (default 0.5 = 50%). */
  initialMarginReq: number;
  /** Maintenance margin requirement (default 0.25 = 25%). */
  maintenanceMarginReq: number;
  /** Maximum leverage allowed (default 2.0 = 2x). */
  maxLeverage: number;
  /** Annual borrow rate for margin loans (default 0.05 = 5%). */
  borrowRate: number;
  /** Annual short borrow fee (default 0.02 = 2%). */
  shortBorrowRate: number;
}

export const DEFAULT_MARGIN_CONFIG: MarginConfig = {
  enabled: false,
  initialMarginReq: 0.5,
  maintenanceMarginReq: 0.25,
  maxLeverage: 2.0,
  borrowRate: 0.05,
  shortBorrowRate: 0.02,
};

export class MarginAccount {
  private readonly config: MarginConfig;
  private cash: number;
  private longMarginUsed: number = 0;
  private shortMarginUsed: number = 0;
  private accruedInterest: number = 0;
  private marginCallCount: number = 0;

  constructor(config: MarginConfig, initialCash: number) {
    this.config = config;
    this.cash = initialCash;
  }

  /**
   * Check if there is enough margin to open a position.
   */
  canOpen(side: 'long' | 'short', notional: number): boolean {
    if (!this.config.enabled) {
      // Without margin, can only buy with available cash
      return side === 'long' ? notional <= this.cash : false;
    }

    const requiredMargin = side === 'long'
      ? notional * this.config.initialMarginReq
      : notional * (this.config.initialMarginReq + 1); // short: deposit proceeds + margin

    const availableMargin = this.getBuyingPower();
    return requiredMargin <= availableMargin;
  }

  /**
   * Record a new position opening. Updates margin used.
   */
  recordOpen(side: 'long' | 'short', notional: number): void {
    if (side === 'long') {
      this.longMarginUsed += notional * this.config.initialMarginReq;
    } else {
      this.shortMarginUsed += notional * this.config.initialMarginReq;
    }
  }

  /**
   * Record position closing. Releases margin.
   */
  recordClose(side: 'long' | 'short', notional: number): void {
    if (side === 'long') {
      this.longMarginUsed = Math.max(0, this.longMarginUsed - notional * this.config.initialMarginReq);
    } else {
      this.shortMarginUsed = Math.max(0, this.shortMarginUsed - notional * this.config.initialMarginReq);
    }
  }

  /**
   * Accrue daily interest on margin loans and short borrows.
   * Returns the interest charged this period.
   */
  accrueInterest(longNotional: number, shortNotional: number, days: number = 1): number {
    if (!this.config.enabled) return 0;

    const dailyLongRate = this.config.borrowRate / 252;
    const dailyShortRate = this.config.shortBorrowRate / 252;

    // Only charge interest on the borrowed portion (notional - margin deposited)
    const longBorrowed = Math.max(0, longNotional - this.cash);
    const longInterest = longBorrowed > 0 ? longBorrowed * dailyLongRate * days : 0;
    const shortInterest = shortNotional * dailyShortRate * days;
    const total = longInterest + shortInterest;

    this.accruedInterest += total;
    return total;
  }

  /**
   * Check if equity has fallen below maintenance margin.
   */
  isMarginCall(equity: number, totalNotional: number): boolean {
    if (!this.config.enabled) return false;
    if (totalNotional === 0) return false;

    const marginRatio = equity / totalNotional;
    const isMC = marginRatio < this.config.maintenanceMarginReq;
    if (isMC) this.marginCallCount++;
    return isMC;
  }

  /**
   * Get current leverage ratio.
   */
  getLeverage(equity: number, totalNotional: number): number {
    if (equity <= 0) return Infinity;
    return totalNotional / equity;
  }

  /**
   * Get available buying power.
   */
  getBuyingPower(): number {
    if (!this.config.enabled) return this.cash;
    const usedMargin = this.longMarginUsed + this.shortMarginUsed;
    const availableMargin = Math.max(0, this.cash - usedMargin);
    return availableMargin / this.config.initialMarginReq;
  }

  /** Update the cash reference (synced from broker). */
  setCash(cash: number): void {
    this.cash = cash;
  }

  getAccruedInterest(): number {
    return this.accruedInterest;
  }

  getMarginCallCount(): number {
    return this.marginCallCount;
  }

  getTotalMarginUsed(): number {
    return this.longMarginUsed + this.shortMarginUsed;
  }
}
