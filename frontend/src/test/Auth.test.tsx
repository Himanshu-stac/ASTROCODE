import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const sampleUser = {
  id: '11111111-1111-1111-1111-111111111111',
  username: 'alice_dev',
  email: 'alice@astrocode.dev',
  fullName: 'Alice Mercer',
  bio: 'Full-stack engineer',
  avatarUrl: null,
  roles: ['USER'],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('ASTROCODE Phase 2 Authentication UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
    vi.spyOn(api, 'fetchBackendHealth').mockResolvedValue({
      status: 'UP',
      service: 'astrocode-backend',
      version: '0.1.0',
      database: 'UP',
      timestamp: '2026-12-02T00:00:00Z',
    });
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No session'));
    vi.spyOn(api, 'fetchProjects').mockResolvedValue([]);
    vi.spyOn(api, 'fetchRooms').mockResolvedValue([]);
    vi.spyOn(api, 'fetchInterviews').mockResolvedValue([]);
    vi.spyOn(api, 'fetchNotifications').mockResolvedValue({
      items: [],
      unreadCount: 0,
      page: 0,
      size: 15,
      totalItems: 0,
      totalPages: 0,
    });
    vi.spyOn(api, 'fetchGitHubStatus').mockResolvedValue({
      oauthConfigured: true,
      connected: false,
      status: 'DISCONNECTED',
      githubUsername: null,
      avatarUrl: null,
      profileUrl: null,
      scopes: null,
      connectedAt: null,
    });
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

  it('redirects unauthenticated users from protected workspace route to login', async () => {
    window.history.pushState({}, '', '/workspace');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Sign in to ASTROCODE/i)).toBeInTheDocument();
    });
  });

  it('validates login form, toggles password visibility, and logs in cleanly', async () => {
    vi.spyOn(api, 'fetchProjects').mockResolvedValue([]);
    const loginSpy = vi.spyOn(api, 'loginUser').mockResolvedValue({
      accessToken: 'jwt-token-123',
      tokenType: 'Bearer',
      expiresIn: 900000,
      user: sampleUser,
    });

    window.history.pushState({}, '', '/login');
    render(<App />);

    // Submit empty form shows validation errors
    const submitSignIn = () => screen.getAllByRole('button', { name: /^Sign In$/i }).at(-1)!;
    fireEvent.click(submitSignIn());
    await waitFor(() => {
      expect(screen.getByText(/Email or username is required/i)).toBeInTheDocument();
      expect(screen.getByText(/Password is required/i)).toBeInTheDocument();
    });

    // Toggle password visibility
    const passwordInput = screen.getByLabelText(/^Password$/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(passwordInput.type).toBe('text');

    // Fill and submit valid login
    fireEvent.change(screen.getByLabelText(/Email or Username/i), {
      target: { value: 'alice@astrocode.dev' },
    });
    fireEvent.change(passwordInput, { target: { value: 'StrongPass123' } });
    fireEvent.click(submitSignIn());

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith({
        identifier: 'alice@astrocode.dev',
        password: 'StrongPass123',
      });
      expect(screen.getByText(/Welcome back, Alice Mercer/i)).toBeInTheDocument();
    });
  });

  it('validates registration form and displays server error on duplicate account', async () => {
    vi.spyOn(api, 'registerUser').mockRejectedValue(
      new Error('An account with this email already exists'),
    );

    window.history.pushState({}, '', '/register');
    render(<App />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: 'Alice Mercer' },
    });
    fireEvent.change(screen.getByLabelText(/^Username$/i), {
      target: { value: 'alice_dev' },
    });
    fireEvent.change(screen.getByLabelText(/^Email$/i), {
      target: { value: 'alice@astrocode.dev' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), {
      target: { value: 'StrongPass123' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/An account with this email already exists/i),
      ).toBeInTheDocument();
    });
  });

  it('allows authenticated user to update profile and sign out', async () => {
    useAuthStore.setState({
      user: sampleUser,
      accessToken: 'jwt-token-123',
      isAuthenticated: true,
      isInitializing: false,
    });

    const updateSpy = vi.spyOn(api, 'updateCurrentUser').mockResolvedValue({
      ...sampleUser,
      fullName: 'Alice Updated',
      bio: 'Distributed Systems Engineer',
    });
    const logoutSpy = vi.spyOn(api, 'logoutUser').mockResolvedValue();

    window.history.pushState({}, '', '/profile');
    render(<App />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: 'Alice Updated' },
    });
    fireEvent.change(screen.getByLabelText(/^Bio$/i), {
      target: { value: 'Distributed Systems Engineer' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalled();
      expect(screen.getByText(/Profile updated successfully/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Sign Out/i }).at(-1)!);
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalled();
      expect(screen.getByText(/Sign in to ASTROCODE/i)).toBeInTheDocument();
    });
  });
});
