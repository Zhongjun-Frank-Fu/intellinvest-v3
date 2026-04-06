/**
 * Simulated Broker
 *
 * Handles order lifecycle, position tracking, portfolio management,
 * slippage modeling, and commission calculation.
 *
 * Inspired by Backtrader's broker module and QuantConnect's transaction handler.
 *
 * Order execution model:
 *   - Market orders: filled on NEXT bar's open (not current close — prevents look-ahead)
 *   - Limit orders: filled when price crosses limit
 *   - Stop orders: triggered when price crosses stop, then filled as market
 *   - Stop-limit: triggered at stop, then acts as limit order
 *
 * Slippage models:
 *   - Fixed: absolute $ per share
 *   - Percentage: fraction of price (e.g., 0.001 = 0.1%)
 *   - Volume impact: sqrt(order_size / avg_volume) * multiplier
 *
 * Commission models:
 *   - Per-trade: flat fee per order
 *   - Per-share: fee per share traded
 *   - Percentage: fraction of trade value
 */

import type {
  Bar,
  Order,
  Fill,
  Position,
  PortfolioSnapshot,
  Trade,
  OrderSide,
  OrderType,
  SlippageModel,
  CommissionModel,
  IBroker,
} from './types.js';

let _orderId = 0;
let _tradeId = 0;

function nextOrderId(): string {
  return `ord_${++_orderId}`;
}

function nextTradeId(): string {
  return `trd_${++_tradeId}`;
}

/** Reset ID counters (for test isolation). */
export function resetBrokerIds(): void {
  _orderId = 0;
  _tradeId = 0;
}

// ─── Slippage Calculation ──────────────────────────────────────────────────

function computeSlippage(
  price: number,
  quantity: number,
  side: OrderSide,
  model: SlippageModel,
  avgVolume?: number,
): number {
  let slippage: number;

  switch (model.type) {
    case 'fixed':
      slippage = model.value;
      break;
    case 'percentage':
      slippage = price * model.value;
      break;
    case 'volume_impact': {
      const vol = avgVolume ?? 1_000_000;
      // Square root market impact model: slippage = multiplier * sqrt(Q / V) * P
      const impact = model.value * Math.sqrt(Math.abs(quantity) / vol);
      slippage = price * impact;
      break;
    }
    default:
      slippage = 0;
  }

  // Slippage always works against the trader
  return side === 'buy' ? slippage : -slippage;
}

// ─── Commission Calculation ────────────────────────────────────────────────

function computeCommission(
  price: number,
  quantity: number,
  model: CommissionModel,
): number {
  let commission: number;

  switch (model.type) {
    case 'per_trade':
      commission = model.value;
      break;
    case 'per_share':
      commission = Math.abs(quantity) * model.value;
      break;
    case 'percentage':
      commission = Math.abs(price * quantity) * model.value;
      break;
    default:
      commission = 0;
  }

  return Math.max(commission, model.minimum ?? 0);
}

// ─── Open Trade Tracking (for MAE/MFE) ────────────────────────────────────

interface OpenTrade {
  symbol: string;
  side: 'long' | 'short';
  entryDate: string;
  entryPrice: number;
  quantity: number;
  commission: number;
  peakPnLPct: number;     // MFE tracking
  troughPnLPct: number;   // MAE tracking
}

// ─── Simulated Broker ──────────────────────────────────────────────────────

export class SimulatedBroker implements IBroker {
  private cash: number;
  private initialCapital: number;
  private positions = new Map<string, { quantity: number; avgCost: number }>();
  private pendingOrders: Order[] = [];
  private fills: Fill[] = [];
  private completedTrades: Trade[] = [];
  private openTrades = new Map<string, OpenTrade>();
  private peakEquity: number;

  private slippageModel: SlippageModel;
  private commissionModel: CommissionModel;
  private maxPositionSize: number;
  private maxOpenPositions: number;

  constructor(opts: {
    initialCapital: number;
    slippage?: SlippageModel;
    commission?: CommissionModel;
    maxPositionSize?: number;
    maxOpenPositions?: number;
  }) {
    this.initialCapital = opts.initialCapital;
    this.cash = opts.initialCapital;
    this.peakEquity = opts.initialCapital;
    this.slippageModel = opts.slippage ?? { type: 'percentage', value: 0.001 };
    this.commissionModel = opts.commission ?? { type: 'per_trade', value: 1.0 };
    this.maxPositionSize = opts.maxPositionSize ?? 1.0;
    this.maxOpenPositions = opts.maxOpenPositions ?? 50;
  }

  // ─── Order Submission ──────────────────────────────────────────────────

  submitOrder(
    symbol: string,
    side: OrderSide,
    quantity: number,
    type: OrderType = 'market',
    opts?: { limitPrice?: number; stopPrice?: number; currentDate?: string },
  ): Order | null {
    if (quantity <= 0) return null;

    // Risk check: max open positions
    if (side === 'buy' && !this.positions.has(symbol) && this.positions.size >= this.maxOpenPositions) {
      return null;
    }

    const order: Order = {
      id: nextOrderId(),
      symbol,
      side,
      type,
      quantity,
      limitPrice: opts?.limitPrice,
      stopPrice: opts?.stopPrice,
      status: 'pending',
      createdAt: opts?.currentDate ?? '',
    };

    this.pendingOrders.push(order);
    return order;
  }

  /**
   * Submit a target order: adjust position to reach target quantity.
   * Positive = long, zero = flat, negative = short.
   */
  submitTargetOrder(
    symbol: string,
    targetQuantity: number,
    currentDate: string,
  ): Order | null {
    const pos = this.positions.get(symbol);
    const currentQty = pos?.quantity ?? 0;
    const delta = targetQuantity - currentQty;

    if (delta === 0) return null;
    return this.submitOrder(
      symbol,
      delta > 0 ? 'buy' : 'sell',
      Math.abs(delta),
      'market',
      { currentDate },
    );
  }

  /**
   * Submit a target-percent order: set position to a fraction of equity.
   * E.g., targetPct=0.25 means 25% of equity in this position.
   */
  submitTargetPctOrder(
    symbol: string,
    targetPct: number,
    currentPrice: number,
    currentDate: string,
  ): Order | null {
    const equity = this.getEquity(new Map([[symbol, currentPrice]]));
    const targetValue = equity * Math.min(targetPct, this.maxPositionSize);
    const targetQty = Math.floor(targetValue / currentPrice);
    return this.submitTargetOrder(symbol, targetQty, currentDate);
  }

  cancelAllPending(symbol?: string): void {
    this.pendingOrders = this.pendingOrders.filter(o => {
      if (symbol && o.symbol !== symbol) return true;
      o.status = 'cancelled';
      return false;
    });
  }

  // ─── Order Processing (called by engine on each bar) ───────────────────

  /**
   * Process pending orders against the given bar.
   * Market orders fill at bar open + slippage.
   * Limit/stop orders check bar high/low for trigger.
   *
   * Returns fills produced this bar.
   */
  processOrders(bar: Bar, avgVolume?: number): Fill[] {
    const barFills: Fill[] = [];
    const remaining: Order[] = [];

    for (const order of this.pendingOrders) {
      if (order.symbol !== bar.date.split(':')[0]) {
        // Multi-symbol: only process orders for matching bar symbol
        // For single-symbol: all orders match
      }

      const fill = this.tryFill(order, bar, avgVolume);
      if (fill) {
        barFills.push(fill);
        this.applyFill(fill, bar);
      } else {
        remaining.push(order);
      }
    }

    this.pendingOrders = remaining;
    return barFills;
  }

  private tryFill(order: Order, bar: Bar, avgVolume?: number): Fill | null {
    let execPrice: number;

    switch (order.type) {
      case 'market': {
        // Fill at bar open (next bar after signal — the engine ensures this)
        execPrice = bar.open;
        break;
      }
      case 'limit': {
        if (order.limitPrice == null) return null;
        if (order.side === 'buy' && bar.low <= order.limitPrice) {
          execPrice = Math.min(order.limitPrice, bar.open);
        } else if (order.side === 'sell' && bar.high >= order.limitPrice) {
          execPrice = Math.max(order.limitPrice, bar.open);
        } else {
          return null; // not triggered
        }
        break;
      }
      case 'stop': {
        if (order.stopPrice == null) return null;
        if (order.side === 'buy' && bar.high >= order.stopPrice) {
          execPrice = Math.max(order.stopPrice, bar.open);
        } else if (order.side === 'sell' && bar.low <= order.stopPrice) {
          execPrice = Math.min(order.stopPrice, bar.open);
        } else {
          return null;
        }
        break;
      }
      case 'stop_limit': {
        if (order.stopPrice == null || order.limitPrice == null) return null;
        // Check if stop is triggered
        const stopTriggered = order.side === 'buy'
          ? bar.high >= order.stopPrice
          : bar.low <= order.stopPrice;
        if (!stopTriggered) return null;
        // Then check limit
        if (order.side === 'buy' && bar.low <= order.limitPrice) {
          execPrice = Math.min(order.limitPrice, bar.open);
        } else if (order.side === 'sell' && bar.high >= order.limitPrice) {
          execPrice = Math.max(order.limitPrice, bar.open);
        } else {
          return null;
        }
        break;
      }
      default:
        return null;
    }

    // Apply slippage
    const slippageAmt = computeSlippage(execPrice, order.quantity, order.side, this.slippageModel, avgVolume);
    const fillPrice = execPrice + slippageAmt;

    // Check sufficient funds for buy
    const cost = order.side === 'buy' ? fillPrice * order.quantity : 0;
    const commission = computeCommission(fillPrice, order.quantity, this.commissionModel);
    if (order.side === 'buy' && cost + commission > this.cash) {
      // Reduce quantity to what we can afford
      const affordable = Math.floor((this.cash - commission) / fillPrice);
      if (affordable <= 0) {
        order.status = 'rejected';
        return null;
      }
      order.quantity = affordable;
    }

    order.status = 'filled';
    order.filledAt = bar.date;
    order.filledPrice = fillPrice;
    order.filledQuantity = order.quantity;
    order.commission = commission;
    order.slippage = Math.abs(slippageAmt) * order.quantity;

    return {
      orderId: order.id,
      symbol: order.symbol,
      side: order.side,
      quantity: order.quantity,
      price: fillPrice,
      commission,
      slippage: Math.abs(slippageAmt) * order.quantity,
      timestamp: bar.date,
    };
  }

  private applyFill(fill: Fill, _bar: Bar): void {
    this.fills.push(fill);

    const pos = this.positions.get(fill.symbol) ?? { quantity: 0, avgCost: 0 };
    const wasShort = pos.quantity < 0;
    const wasLong = pos.quantity > 0;

    if (fill.side === 'buy') {
      if (wasShort) {
        // Covering a short position
        const coverQty = Math.min(fill.quantity, Math.abs(pos.quantity));
        const pnl = (pos.avgCost - fill.price) * coverQty - fill.commission; // short profit = entry - exit
        this.cash -= fill.price * coverQty + fill.commission;
        pos.quantity += coverQty;

        // Close short trade if position is flat or flipped
        if (pos.quantity >= 0) {
          this.closeOpenTrade(fill, 'short', pnl);
          if (pos.quantity === 0) { pos.avgCost = 0; }
        }

        // If buy quantity exceeds short, open a new long with remainder
        const remainder = fill.quantity - coverQty;
        if (remainder > 0) {
          pos.quantity = remainder;
          pos.avgCost = fill.price;
          this.cash -= fill.price * remainder;
          this.openNewTrade(fill, 'long', remainder);
        }
      } else {
        // Opening or adding to a long position
        const totalCost = pos.avgCost * pos.quantity + fill.price * fill.quantity;
        pos.quantity += fill.quantity;
        pos.avgCost = pos.quantity > 0 ? totalCost / pos.quantity : 0;
        this.cash -= fill.price * fill.quantity + fill.commission;

        if (!this.openTrades.has(fill.symbol)) {
          this.openNewTrade(fill, 'long', fill.quantity);
        }
      }
    } else {
      // Sell
      if (wasLong) {
        // Selling from a long position
        const sellQty = Math.min(fill.quantity, pos.quantity);
        const pnl = (fill.price - pos.avgCost) * sellQty - fill.commission;
        this.cash += fill.price * sellQty - fill.commission;
        pos.quantity -= sellQty;

        if (pos.quantity <= 0) {
          this.closeOpenTrade(fill, 'long', pnl);
          if (pos.quantity === 0) { pos.avgCost = 0; }
        }

        // If sell quantity exceeds long, open a short with remainder
        const remainder = fill.quantity - sellQty;
        if (remainder > 0) {
          pos.quantity = -remainder;
          pos.avgCost = fill.price;
          this.cash += fill.price * remainder;
          this.openNewTrade(fill, 'short', remainder);
        }
      } else if (wasShort) {
        // Adding to a short position
        const totalCost = Math.abs(pos.quantity) * pos.avgCost + fill.quantity * fill.price;
        pos.quantity -= fill.quantity;
        pos.avgCost = Math.abs(pos.quantity) > 0 ? totalCost / Math.abs(pos.quantity) : 0;
        this.cash += fill.price * fill.quantity - fill.commission;

        if (!this.openTrades.has(fill.symbol)) {
          this.openNewTrade(fill, 'short', fill.quantity);
        }
      } else {
        // Opening a new short position (no existing position)
        pos.quantity = -fill.quantity;
        pos.avgCost = fill.price;
        this.cash += fill.price * fill.quantity - fill.commission;
        this.openNewTrade(fill, 'short', fill.quantity);
      }
    }

    if (pos.quantity !== 0) {
      this.positions.set(fill.symbol, pos);
    } else {
      this.positions.delete(fill.symbol);
    }
  }

  private openNewTrade(fill: Fill, side: 'long' | 'short', quantity: number): void {
    this.openTrades.set(fill.symbol, {
      symbol: fill.symbol,
      side,
      entryDate: fill.timestamp,
      entryPrice: fill.price,
      quantity,
      commission: fill.commission,
      peakPnLPct: 0,
      troughPnLPct: 0,
    });
  }

  private closeOpenTrade(fill: Fill, expectedSide: 'long' | 'short', pnl: number): void {
    const openTrade = this.openTrades.get(fill.symbol);
    if (!openTrade) return;

    const pnlPct = openTrade.entryPrice > 0
      ? (expectedSide === 'long'
        ? ((fill.price - openTrade.entryPrice) / openTrade.entryPrice) * 100
        : ((openTrade.entryPrice - fill.price) / openTrade.entryPrice) * 100)
      : 0;
    const holdingDays = daysBetween(openTrade.entryDate, fill.timestamp);

    this.completedTrades.push({
      id: nextTradeId(),
      symbol: fill.symbol,
      side: openTrade.side,
      entryDate: openTrade.entryDate,
      entryPrice: openTrade.entryPrice,
      exitDate: fill.timestamp,
      exitPrice: fill.price,
      quantity: openTrade.quantity,
      pnl: Number(pnl.toFixed(2)),
      pnlPct: Number(pnlPct.toFixed(2)),
      holdingDays,
      commission: openTrade.commission + fill.commission,
      mae: Number(openTrade.troughPnLPct.toFixed(2)),
      mfe: Number(openTrade.peakPnLPct.toFixed(2)),
    });
    this.openTrades.delete(fill.symbol);
  }

  // ─── MAE/MFE Update (called each bar for open trades) ─────────────────

  updateTradeExcursions(currentPrices: Map<string, number>): void {
    for (const [symbol, trade] of this.openTrades) {
      const price = currentPrices.get(symbol);
      if (price == null) continue;
      const pnlPct = ((price - trade.entryPrice) / trade.entryPrice) * 100;
      if (pnlPct > trade.peakPnLPct) trade.peakPnLPct = pnlPct;
      if (pnlPct < trade.troughPnLPct) trade.troughPnLPct = pnlPct;
    }
  }

  // ─── Portfolio State ───────────────────────────────────────────────────

  getEquity(currentPrices: Map<string, number>): number {
    let marketValue = 0;
    for (const [symbol, pos] of this.positions) {
      const price = currentPrices.get(symbol) ?? pos.avgCost;
      if (pos.quantity > 0) {
        // Long: value = qty * price
        marketValue += pos.quantity * price;
      } else if (pos.quantity < 0) {
        // Short: value = proceeds - current liability
        // We already received cash from the short sale (avgCost * |qty|)
        // Current liability = |qty| * current price
        // Net short value = (avgCost - price) * |qty| (unrealized PnL of short)
        marketValue += (pos.avgCost - price) * Math.abs(pos.quantity);
      }
    }
    return this.cash + marketValue;
  }

  getSnapshot(date: string, currentPrices: Map<string, number>, prevEquity: number): PortfolioSnapshot {
    const positions: Position[] = [];
    let marketValue = 0;

    for (const [symbol, pos] of this.positions) {
      const price = currentPrices.get(symbol) ?? pos.avgCost;
      let mv: number;
      let unrealizedPnL: number;

      if (pos.quantity > 0) {
        mv = pos.quantity * price;
        unrealizedPnL = (price - pos.avgCost) * pos.quantity;
      } else {
        // Short position: value = unrealized PnL of short
        mv = (pos.avgCost - price) * Math.abs(pos.quantity);
        unrealizedPnL = (pos.avgCost - price) * Math.abs(pos.quantity);
      }

      marketValue += mv;
      const costBasis = pos.avgCost * Math.abs(pos.quantity);
      positions.push({
        symbol,
        quantity: pos.quantity,
        avgCostBasis: pos.avgCost,
        marketValue: mv,
        unrealizedPnL,
        unrealizedPnLPct: costBasis > 0 ? (unrealizedPnL / costBasis) * 100 : 0,
      });
    }

    const equity = this.cash + marketValue;
    if (equity > this.peakEquity) this.peakEquity = equity;
    const drawdown = this.peakEquity > 0 ? ((this.peakEquity - equity) / this.peakEquity) * 100 : 0;
    const dailyReturn = prevEquity > 0 ? ((equity - prevEquity) / prevEquity) * 100 : 0;

    return {
      date,
      equity: Number(equity.toFixed(2)),
      cash: Number(this.cash.toFixed(2)),
      marketValue: Number(marketValue.toFixed(2)),
      positions,
      dailyReturn: Number(dailyReturn.toFixed(4)),
      drawdown: Number(drawdown.toFixed(2)),
    };
  }

  getCash(): number {
    return this.cash;
  }

  getPositionQuantity(symbol: string): number {
    return this.positions.get(symbol)?.quantity ?? 0;
  }

  hasPosition(symbol: string): boolean {
    return this.positions.has(symbol) && (this.positions.get(symbol)?.quantity ?? 0) !== 0;
  }

  /** Check if symbol has a short position. */
  isShort(symbol: string): boolean {
    return (this.positions.get(symbol)?.quantity ?? 0) < 0;
  }

  getFills(): Fill[] {
    return [...this.fills];
  }

  getCompletedTrades(): Trade[] {
    return [...this.completedTrades];
  }

  getPendingOrders(): Order[] {
    return [...this.pendingOrders];
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(dateA).getTime();
  const b = new Date(dateB).getTime();
  return Math.max(1, Math.round(Math.abs(b - a) / (24 * 60 * 60 * 1000)));
}
