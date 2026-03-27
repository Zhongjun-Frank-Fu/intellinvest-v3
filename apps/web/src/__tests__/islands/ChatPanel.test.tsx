import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../islands/../lib/api-client', () => ({
  api: {
    auth: { me: vi.fn() },
    chat: {
      send: vi.fn(),
      stream: vi.fn(),
      streamUrl: vi.fn(() => 'http://localhost:3001/v3/chat/stream'),
      systemEntry: vi.fn(),
    },
    conversations: {
      create: vi.fn(),
      list: vi.fn(),
      get: vi.fn(),
      getMessages: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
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

// Mock supporting modules that ChatPanel imports
vi.mock('../../lib/card-data-store', () => ({
  cardDataStore: { put: vi.fn(), get: vi.fn() },
  generateCardId: vi.fn(() => 'card-1'),
}));

vi.mock('../../islands/cards/CardRenderer.js', () => ({
  CardRenderer: () => <div data-testid="card-renderer" />,
}));

vi.mock('../../lib/action-handlers', () => ({
  handleAction: vi.fn(),
}));

vi.mock('../../lib/chat-intents', () => ({
  detectIntent: vi.fn(() => null),
  getIntro: vi.fn(() => 'Welcome!'),
  FOLLOW_UP_MAP: {},
  DEFAULT_FOLLOW_UPS: [],
}));

vi.mock('../../lib/stream-normalizer', () => ({
  StreamNormalizer: vi.fn(() => ({
    normalize: vi.fn((text: string) => text),
  })),
}));

vi.mock('../../lib/chat-state-machine', () => ({
  useChatStateMachine: vi.fn(() => ({
    state: 'idle',
    send: vi.fn(),
  })),
}));

import ChatPanel from '../../islands/ChatPanel';

describe('ChatPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mock IntersectionObserver for LazyReveal component
    global.IntersectionObserver = vi.fn().mockImplementation(() => ({
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }));
    // Mock fetch for API readiness check
    global.fetch = vi.fn().mockResolvedValue({ ok: false });
  });

  it('renders welcome screen with greeting in idle state', () => {
    render(<ChatPanel />);

    // ChatPanel shows "What can I help you with?" when no messages
    expect(screen.getByText('What can I help you with?')).toBeInTheDocument();
  });

  it('renders suggestion chips for user interaction', () => {
    render(<ChatPanel />);

    // Should show suggestion chips like "Set a goal", "Analyze AAPL", etc.
    expect(screen.getByText('Set a goal')).toBeInTheDocument();
    expect(screen.getByText('Analyze AAPL')).toBeInTheDocument();
  });

  it('renders the message input textarea', () => {
    render(<ChatPanel />);

    // Should have the input textarea with placeholder
    expect(screen.getByPlaceholderText('Message IntelliInvest AI...')).toBeInTheDocument();
  });
});
