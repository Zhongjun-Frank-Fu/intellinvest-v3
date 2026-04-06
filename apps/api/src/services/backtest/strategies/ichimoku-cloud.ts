/**
 * Ichimoku Cloud Strategy
 *
 * Classic Ichimoku Kinko Hyo trading system:
 *   - BUY when price is above the cloud (Senkou A & B) AND Tenkan > Kijun (bullish cross)
 *   - SELL when price falls below the cloud OR Tenkan < Kijun (bearish signal)
 *
 * Parameters: tenkanPeriod (9), kijunPeriod (26), senkouBPeriod (52)
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class IchimokuCloudStrategy implements IStrategy {
  readonly name = 'Ichimoku Cloud';
  readonly description = 'Trade with the Ichimoku Cloud: buy above cloud with bullish TK cross.';

  private tenkanPeriod = 9;
  private kijunPeriod = 26;
  private senkouBPeriod = 52;
  private positionSize = 0.95;

  private prevTenkanAboveKijun: boolean | null = null;

  init(params: StrategyParams): void {
    this.tenkanPeriod = Number(params.tenkanPeriod ?? 9);
    this.kijunPeriod = Number(params.kijunPeriod ?? 26);
    this.senkouBPeriod = Number(params.senkouBPeriod ?? 52);
    this.positionSize = Number(params.positionSize ?? 0.95);
    this.prevTenkanAboveKijun = null;
  }

  warmup(): number {
    return this.senkouBPeriod + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const ich = feed.ichimoku(this.tenkanPeriod, this.kijunPeriod, this.senkouBPeriod);
    if (ich == null) return [];

    const price = feed.current().close;
    const signals: Signal[] = [];
    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);

    const cloudTop = Math.max(ich.senkouA, ich.senkouB);
    const cloudBottom = Math.min(ich.senkouA, ich.senkouB);
    const aboveCloud = price > cloudTop;
    const belowCloud = price < cloudBottom;
    const tenkanAboveKijun = ich.tenkan > ich.kijun;

    // Bullish entry: price above cloud + Tenkan crosses above Kijun
    if (aboveCloud && tenkanAboveKijun && this.prevTenkanAboveKijun === false && !hasPosition) {
      signals.push({
        action: 'buy',
        symbol: feed.symbol,
        size: this.positionSize,
        reason: `Ichimoku bullish: price ${price.toFixed(2)} above cloud [${cloudBottom.toFixed(2)}-${cloudTop.toFixed(2)}], TK cross`,
      });
    }

    // Also enter if price first moves above cloud while already in bullish TK state
    if (aboveCloud && tenkanAboveKijun && this.prevTenkanAboveKijun == null && !hasPosition) {
      // Initial state — wait for a cross
    }

    // Bearish exit: price below cloud OR Tenkan crosses below Kijun
    if (hasPosition && (belowCloud || (!tenkanAboveKijun && this.prevTenkanAboveKijun === true))) {
      signals.push({
        action: 'sell',
        symbol: feed.symbol,
        size: 1.0,
        reason: belowCloud
          ? `Ichimoku bearish: price ${price.toFixed(2)} below cloud [${cloudBottom.toFixed(2)}-${cloudTop.toFixed(2)}]`
          : `Ichimoku TK bearish cross: Tenkan ${ich.tenkan.toFixed(2)} < Kijun ${ich.kijun.toFixed(2)}`,
      });
    }

    this.prevTenkanAboveKijun = tenkanAboveKijun;
    return signals;
  }
}
