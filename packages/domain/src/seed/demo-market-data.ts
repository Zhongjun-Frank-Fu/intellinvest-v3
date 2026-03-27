export interface MarketDataPoint {
  price: number;
  change_1d: number;
  change_1d_pct: number;
  name: string;
  sector: string;
  market_cap?: string;
  pe_ratio?: number;
  volume_avg?: string;
}

/**
 * Static demo market data covering all symbols used in chat card templates.
 * This provides realistic data for development and demo without requiring external API calls.
 * In production, MarketDataResolver will query market_snapshots table or external APIs.
 */
export const DEMO_MARKET_DATA: Record<string, MarketDataPoint> = {
  // ── Large Cap Tech ───────────────────────────────
  AAPL: { price: 198.42, change_1d: 2.38, change_1d_pct: 1.21, name: 'Apple Inc.', sector: 'Technology', market_cap: '3.05T', pe_ratio: 31.2 },
  MSFT: { price: 415.30, change_1d: 3.32, change_1d_pct: 0.81, name: 'Microsoft Corp.', sector: 'Technology', market_cap: '3.08T', pe_ratio: 35.8 },
  NVDA: { price: 824.50, change_1d: -26.38, change_1d_pct: -3.10, name: 'NVIDIA Corp.', sector: 'Technology', market_cap: '2.03T', pe_ratio: 68.4 },
  GOOGL: { price: 172.80, change_1d: 2.59, change_1d_pct: 1.52, name: 'Alphabet Inc.', sector: 'Technology', market_cap: '2.15T', pe_ratio: 25.1 },
  AMZN: { price: 186.20, change_1d: 9.50, change_1d_pct: 5.37, name: 'Amazon.com Inc.', sector: 'Consumer Discretionary', market_cap: '1.94T', pe_ratio: 52.3 },
  META: { price: 502.15, change_1d: 4.02, change_1d_pct: 0.81, name: 'Meta Platforms Inc.', sector: 'Technology', market_cap: '1.28T', pe_ratio: 26.8 },
  AMD: { price: 168.90, change_1d: -2.53, change_1d_pct: -1.48, name: 'Advanced Micro Devices', sector: 'Technology', market_cap: '272B', pe_ratio: 45.2 },

  // ── Finance ──────────────────────────────────────
  JPM: { price: 198.40, change_1d: 2.38, change_1d_pct: 1.22, name: 'JPMorgan Chase', sector: 'Financials', market_cap: '571B', pe_ratio: 11.8 },

  // ── Fixed Income ─────────────────────────────────
  BND: { price: 72.35, change_1d: 0.22, change_1d_pct: 0.30, name: 'Vanguard Bond ETF', sector: 'Fixed Income' },

  // ── Sector ETFs ──────────────────────────────────
  XLK: { price: 218.50, change_1d: 5.24, change_1d_pct: 2.46, name: 'Technology Select', sector: 'Technology' },
  XLV: { price: 141.30, change_1d: 2.54, change_1d_pct: 1.83, name: 'Healthcare Select', sector: 'Healthcare' },
  XLF: { price: 42.80, change_1d: 0.51, change_1d_pct: 1.21, name: 'Financial Select', sector: 'Financials' },
  XLY: { price: 187.60, change_1d: -0.94, change_1d_pct: -0.50, name: 'Consumer Discret.', sector: 'Consumer Discretionary' },
  XLI: { price: 118.40, change_1d: 0.83, change_1d_pct: 0.71, name: 'Industrial Select', sector: 'Industrials' },
  XLC: { price: 82.90, change_1d: 1.16, change_1d_pct: 1.42, name: 'Communication Svcs', sector: 'Communication Services' },
  XLU: { price: 68.50, change_1d: -0.48, change_1d_pct: -0.70, name: 'Utilities Select', sector: 'Utilities' },
  XLRE: { price: 38.20, change_1d: -0.57, change_1d_pct: -1.47, name: 'Real Estate Select', sector: 'Real Estate' },
  XLE: { price: 88.40, change_1d: 0.71, change_1d_pct: 0.81, name: 'Energy Select', sector: 'Energy' },

  // ── Cloud & Cyber ETFs ───────────────────────────
  CLOU: { price: 24.80, change_1d: 0.50, change_1d_pct: 2.06, name: 'Cloud Computing ETF', sector: 'Technology' },
  SKYY: { price: 72.10, change_1d: 1.44, change_1d_pct: 2.04, name: 'Cloud Computing ETF', sector: 'Technology' },
  CIBR: { price: 52.30, change_1d: 0.78, change_1d_pct: 1.52, name: 'Cybersecurity ETF', sector: 'Technology' },

  // ── Index ETFs ───────────────────────────────────
  SPY: { price: 512.40, change_1d: 5.12, change_1d_pct: 1.01, name: 'S&P 500 ETF', sector: 'Broad Market' },
  QQQ: { price: 438.20, change_1d: 8.76, change_1d_pct: 2.04, name: 'Nasdaq 100 ETF', sector: 'Technology' },
  VOO: { price: 471.80, change_1d: 4.72, change_1d_pct: 1.01, name: 'Vanguard S&P 500', sector: 'Broad Market' },

  // ── Cash placeholder ─────────────────────────────
  CASH: { price: 1.00, change_1d: 0, change_1d_pct: 0, name: 'Cash & Equivalents', sector: 'Cash' },
};
