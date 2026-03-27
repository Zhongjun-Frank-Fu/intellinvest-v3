import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

// Mock the api-client module before importing the component
vi.mock('../../islands/../lib/api-client', () => ({
  api: {
    goals: {
      list: vi.fn(),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      getDetails: vi.fn(),
      enhance: vi.fn(),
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

import GoalManager from '../../islands/GoalManager';
import { api } from '../../lib/api-client';

const mockedApi = vi.mocked(api);

describe('GoalManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading skeleton on mount', () => {
    // Keep the promise pending to stay in loading state
    mockedApi.goals.list.mockReturnValue(new Promise(() => {}));

    const { container } = render(<GoalManager />);
    // GoalManager renders skeleton divs with class "skeleton" while loading
    const skeletons = container.querySelectorAll('.skeleton');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders goal list after successful fetch', async () => {
    mockedApi.goals.list.mockResolvedValue({
      items: [
        {
          id: 'goal-1',
          title: 'Retirement Fund',
          description: 'Long-term growth',
          target_amount: '500000',
          target_date: '2045-01-01',
          priority: 1,
          status: 'active',
          created_at: '2026-01-20T09:00:00Z',
        },
        {
          id: 'goal-2',
          title: 'Emergency Fund',
          description: 'Liquid assets',
          target_amount: '30000',
          target_date: '2026-12-31',
          priority: 2,
          status: 'active',
          created_at: '2026-02-01T10:00:00Z',
        },
      ] as any[],
      total: 2,
      page: 1,
      pageSize: 50,
      hasNext: false,
    });

    render(<GoalManager />);

    await waitFor(() => {
      expect(screen.getByText('Retirement Fund')).toBeInTheDocument();
    });
    expect(screen.getByText('Emergency Fund')).toBeInTheDocument();
  });

  it('shows error state on API failure', async () => {
    mockedApi.goals.list.mockRejectedValue(new Error('Network error'));

    render(<GoalManager />);

    await waitFor(() => {
      // String(new Error('Network error')) gives "Error: Network error"
      expect(screen.getByText(/Network error/)).toBeInTheDocument();
    });
    // Should have a Retry button
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });
});
