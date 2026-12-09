import { fireEvent, render, screen } from '@testing-library/react';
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

describe('ASTROCODE Public Product Shell & Theme', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No session'));
    useAppStore.getState().setUiTheme('dark');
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

  it('renders product-focused ASTROCODE landing page without technical stack clutter', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: /Code together\./i })).toBeInTheDocument();
    expect(screen.getByText(/Build smarter\./i)).toBeInTheDocument();
    expect(screen.getAllByText(/CHILL, PILL and CODE/i).length).toBeGreaterThanOrEqual(1);

    expect(screen.getByText('Intelligent coding workspace')).toBeInTheDocument();
    expect(screen.getByText('Real-time collaboration')).toBeInTheDocument();
    expect(screen.getByText('AI coding assistant')).toBeInTheDocument();
    expect(screen.getByText('Technical interviews')).toBeInTheDocument();

    expect(screen.queryByText(/Spring Boot API/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/PostgreSQL \+ Flyway/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/API \+ DB:/i)).not.toBeInTheDocument();
  });

  it('switches workspace preview languages and toggles light/dark theme cleanly', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'python' }));
    expect(screen.getAllByText('two_sum.py').length).toBeGreaterThanOrEqual(1);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Switch to light theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(useAppStore.getState().uiTheme).toBe('light');
  });
});
