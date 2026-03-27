import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('../../islands/../lib/api-client', () => ({
  api: {
    strategies: {
      list: vi.fn(),
      get: vi.fn(),
      create: vi.fn(),
      generate: vi.fn(),
      activate: vi.fn(),
      pause: vi.fn(),
      tactics: vi.fn(),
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

import StrategyWorkspace from '../../islands/StrategyWorkspace';
import { api } from '../../lib/api-client';

const mockedApi = vi.mocked(api);

describe('StrategyWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading skeleton on mount', () => {
    mockedApi.strategies.list.mockReturnValue(new Promise(() => {}));

    const { container } = render(<StrategyWorkspace />);
    // StrategyWorkspace renders animate-pulse skeleton cards while loading
    const skeletons = container.querySelectorAll('.animate-pulse');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('shows empty state when no strategies', async () => {
    mockedApi.strategies.list.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
      hasNext: false,
    });

    render(<StrategyWorkspace />);

    await waitFor(() => {
      expect(screen.getByText('No strategies yet')).toBeInTheDocument();
    });
    expect(screen.getByText(/Create an investment goal first/)).toBeInTheDocument();
  });

  it('shows error state on API failure', async () => {
    mockedApi.strategies.list.mockRejectedValue(new Error('Connection refused'));

    render(<StrategyWorkspace />);

    // StrategyWorkspace uses String(err) for non-ApiError, which gives "Error: Connection refused" prefix
    // but the component's catch block does: `const msg = err instanceof ApiError ? err.message : String(err);`
    // String(new Error('Connection refused')) = "Error: Connection refused"
    await waitFor(() => {
      expect(screen.getByText(/Connection refused/)).toBeInTheDocument();
    });
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });
});
