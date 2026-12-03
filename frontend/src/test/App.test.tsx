import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as api from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value }: { value?: string }) => (
    <pre data-testid="monaco-mock">{value}</pre>
  ),
}));

describe('ASTROCODE App Phase 1 Shell', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No session'));
    useAppStore.setState({
      health: null,
      healthLoading: false,
      healthError: null,
    });
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isInitializing: false,
      loading: false,
      error: null,
      fieldErrors: {},
    });
  });

  it('renders landing page and displays live backend + database health', async () => {
    vi.spyOn(api, 'fetchBackendHealth').mockResolvedValue({
      status: 'UP',
      service: 'astrocode-backend',
      version: '0.1.0',
      database: 'UP',
      timestamp: '2026-12-02T00:00:00Z',
    });

    render(<App />);

    expect(screen.getByText(/Real-time collaborative coding/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API \+ DB: UP/i)).toBeInTheDocument();
      expect(screen.getByText(/Connected \(UP\)/i)).toBeInTheDocument();
    });
  });

  it('shows offline state cleanly when backend is unreachable', async () => {
    vi.spyOn(api, 'fetchBackendHealth').mockRejectedValue(new Error('Network Error'));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/API: OFFLINE/i)).toBeInTheDocument();
      expect(screen.getByText(/Disconnected/i)).toBeInTheDocument();
    });
  });
});
