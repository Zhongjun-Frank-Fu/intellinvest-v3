import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('../../islands/../lib/api-client', () => ({
  api: {
    portfolio: {
      list: vi.fn(),
      get: vi.fn(),
      positions: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      addPosition: vi.fn(),
      sync: vi.fn(),
      linkStrategy: vi.fn(),
      unlinkStrategy: vi.fn(),
    },
    strategies: {
      list: vi.fn(),
    },
  },
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.code = code;
    }
  },
}));

// Mock the PortfolioDashboard sub-component since it has complex dependencies
vi.mock('../../islands/PortfolioDashboard', () => ({
  default: () => <div data-testid="portfolio-dashboard">Dashboard</div>,
}));

// Mock the portfolio-dashboard-utils — return proper shaped data
vi.mock('../../lib/portfolio-dashboard-utils.js', () => ({
  computeSectorWeights: vi.fn(() => []),
  computeRiskMetrics: vi.fn(() => ({})),
  computeAlignmentScore: vi.fn(() => 0),
  generatePerformanceData: vi.fn(() => ({
    portfolio: [{ date: '2026-01', value: 100 }, { date: '2026-02', value: 105 }],
    benchmark: [{ date: '2026-01', value: 100 }, { date: '2026-02', value: 103 }],
  })),
  formatUsd: vi.fn((n: number) => `$${n}`),
}));

import PortfolioManager from '../../islands/PortfolioManager';
import { api } from '../../lib/api-client';

const mockedApi = vi.mocked(api);

describe('PortfolioManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mock localStorage for PortfolioManager's store
    const storage: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => { storage[key] = value; }),
      removeItem: vi.fn((key: string) => { delete storage[key]; }),
    });
  });

  it('shows loading state on mount', () => {
    mockedApi.portfolio.list.mockReturnValue(new Promise(() => {}));

    const { container } = render(<PortfolioManager />);
    // PortfolioManager loading state renders skeleton divs
    const skeletons = container.querySelectorAll('.skeleton');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders portfolio list after successful fetch', async () => {
    mockedApi.portfolio.list.mockResolvedValue({
      items: [
        {
          id: 'port-1',
          name: 'Growth Portfolio',
          portfolio_type: 'paper',
          base_currency: 'USD',
          initial_cash: '100000',
          status: 'active',
          linked_strategy_id: null,
          linked_goal_id: null,
          created_at: '2026-01-15T00:00:00Z',
          updated_at: '2026-03-20T00:00:00Z',
        },
      ] as any[],
      total: 1,
      page: 1,
      pageSize: 10,
      hasNext: false,
    });

    // positions call returns positions with proper structure
    mockedApi.portfolio.positions.mockResolvedValue({
      positions: [
        {
          id: 'pos-1',
          portfolio_id: 'port-1',
          symbol: 'CASH',
          asset_type: 'cash',
          quantity: '100000',
          cost_basis: '100000',
          current_price: null,
          market_value: null,
          unrealized_pnl: null,
        },
      ],
    } as any);

    render(<PortfolioManager />);

    await waitFor(() => {
      expect(screen.getByText('Growth Portfolio')).toBeInTheDocument();
    });
  });

  it('shows error state on API failure', async () => {
    mockedApi.portfolio.list.mockRejectedValue(new Error('Server unavailable'));

    render(<PortfolioManager />);

    await waitFor(() => {
      // String(new Error('Server unavailable')) gives "Error: Server unavailable"
      expect(screen.getByText(/Server unavailable/)).toBeInTheDocument();
    });
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });
});

describe('PortfolioManager — Extended', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const storage: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => { storage[key] = value; }),
      removeItem: vi.fn((key: string) => { delete storage[key]; }),
    });
  });

  it('renders in demo mode', () => {
    expect(() => render(<PortfolioManager demo />)).not.toThrow();
  });

  it('shows empty state when API returns empty list', async () => {
    mockedApi.portfolio.list.mockResolvedValue({
      items: [], total: 0, page: 1, pageSize: 10, hasNext: false,
    });

    render(<PortfolioManager />);

    await waitFor(() => {
      expect(screen.getByText(/No portfolios/i)).toBeInTheDocument();
    });
  });

  it('calls portfolio.list on mount', async () => {
    mockedApi.portfolio.list.mockResolvedValue({
      items: [], total: 0, page: 1, pageSize: 10, hasNext: false,
    });

    render(<PortfolioManager />);

    await waitFor(() => {
      expect(mockedApi.portfolio.list).toHaveBeenCalledTimes(1);
    });
  });

  it('renders portfolio with positions', async () => {
    mockedApi.portfolio.list.mockResolvedValue({
      items: [{
        id: 'port-1', name: 'Tech Portfolio', portfolio_type: 'paper',
        base_currency: 'USD', initial_cash: '50000', status: 'active',
        linked_strategy_id: null, linked_goal_id: null,
        created_at: '2026-01-01T00:00:00Z', updated_at: '2026-03-20T00:00:00Z',
      }] as any[],
      total: 1, page: 1, pageSize: 10, hasNext: false,
    });

    mockedApi.portfolio.positions.mockResolvedValue({
      positions: [
        { id: 'pos-1', portfolio_id: 'port-1', symbol: 'AAPL', asset_type: 'stock',
          quantity: '10', cost_basis: '1500', current_price: '180', market_value: '1800',
          unrealized_pnl: '300' },
        { id: 'pos-2', portfolio_id: 'port-1', symbol: 'CASH', asset_type: 'cash',
          quantity: '48500', cost_basis: '48500', current_price: null, market_value: null,
          unrealized_pnl: null },
      ],
    } as any);

    render(<PortfolioManager />);

    await waitFor(() => {
      expect(screen.getByText('Tech Portfolio')).toBeInTheDocument();
    });
  });

  it('handles network timeout gracefully', async () => {
    mockedApi.portfolio.list.mockRejectedValue(new Error('timeout'));

    render(<PortfolioManager />);

    await waitFor(() => {
      expect(screen.getByText(/timeout/i)).toBeInTheDocument();
    });
  });
});
