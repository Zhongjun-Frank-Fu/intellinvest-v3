import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('../../islands/../lib/api-client', () => ({
  api: {
    tasks: {
      daily: vi.fn(),
      get: vi.fn(),
      complete: vi.fn(),
      skip: vi.fn(),
      generate: vi.fn(),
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

import TaskTracker from '../../islands/TaskTracker';
import { api } from '../../lib/api-client';

const mockedApi = vi.mocked(api);

describe('TaskTracker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading state on mount', () => {
    mockedApi.tasks.daily.mockReturnValue(new Promise(() => {}));

    render(<TaskTracker />);
    // TaskTracker loading state uses role="status" with aria-label="Loading tasks"
    expect(screen.getByRole('status', { name: 'Loading tasks' })).toBeInTheDocument();
  });

  it('renders tasks after successful fetch', async () => {
    mockedApi.tasks.daily.mockResolvedValue({
      items: [
        {
          id: 'task-1',
          title: 'Review AAPL earnings',
          action_type: 'review',
          status: 'pending',
        },
        {
          id: 'task-2',
          title: 'Rebalance portfolio',
          action_type: 'rebalance',
          status: 'pending',
        },
      ] as any[],
      total: 2,
      page: 1,
      pageSize: 5,
      hasNext: false,
    });

    render(<TaskTracker />);

    await waitFor(() => {
      expect(screen.getByText('Review AAPL earnings')).toBeInTheDocument();
    });
    expect(screen.getByText('Rebalance portfolio')).toBeInTheDocument();
  });

  it('shows empty state when no tasks', async () => {
    mockedApi.tasks.daily.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 5,
      hasNext: false,
    });

    render(<TaskTracker />);

    await waitFor(() => {
      expect(screen.getByText('No tasks for today.')).toBeInTheDocument();
    });
    // Should show the generate button
    expect(screen.getByText("Generate Today's Tasks")).toBeInTheDocument();
  });
});
