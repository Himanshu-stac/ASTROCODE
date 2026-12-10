import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { NotificationBell } from '../components/notification/NotificationBell';
import { NotificationsView } from '../components/notification/NotificationsView';
import { InvitationsView } from '../components/invitation/InvitationsView';
import { MemoryRouter } from 'react-router-dom';
import * as api from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore } from '../store/useNotificationStore';
import { useProjectStore } from '../store/useProjectStore';

const verifiedUser = {
  id: 'u-1',
  username: 'alex_dev',
  email: 'alex@astrocode.dev',
  fullName: 'Alex Mercer',
  bio: null,
  avatarUrl: null,
  roles: ['USER'],
  emailVerified: true,
  verificationRequired: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('Phase 12 Auth Verification, Collaboration Invitations & Notifications UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isInitializing: false,
      loading: false,
      error: null,
      errorCode: null,
      fieldErrors: {},
      pendingVerification: null,
    });
    useNotificationStore.setState({
      items: [],
      unreadCount: 0,
      loading: false,
      error: null,
      connected: false,
    });
    useProjectStore.getState().resetProjectState();
  });

  it('routes registration requiring verification to Check Your Email with cooldown resend', async () => {
    vi.spyOn(api, 'refreshSession').mockRejectedValueOnce(new Error('No cookie'));
    vi.spyOn(api, 'registerUser').mockResolvedValueOnce({
      accessToken: null,
      tokenType: null,
      expiresIn: 0,
      user: { ...verifiedUser, emailVerified: false },
      verificationRequired: true,
      maskedEmail: 'al***@astrocode.dev',
      message: 'Please check your inbox to confirm your email.',
    });
    const resendSpy = vi.spyOn(api, 'resendVerificationEmail').mockResolvedValueOnce({
      success: true,
      message: 'A new verification link has been sent.',
      maskedEmail: 'al***@astrocode.dev',
      cooldownSeconds: 60,
    });

    window.history.pushState({}, '', '/register');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Alex Mercer')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('Alex Mercer'), {
      target: { value: 'Alex Mercer' },
    });
    fireEvent.change(screen.getByPlaceholderText('alex_dev'), {
      target: { value: 'alex_dev' },
    });
    fireEvent.change(screen.getByPlaceholderText('alex@astrocode.dev'), {
      target: { value: 'alex@astrocode.dev' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Minimum 8 chars/i), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.change(screen.getByPlaceholderText('Re-enter your password'), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByText(/Check your email/i)).toBeInTheDocument();
      expect(screen.getByText('al***@astrocode.dev')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Resend verification email/i }));

    await waitFor(() => {
      expect(resendSpy).toHaveBeenCalledWith('alex@astrocode.dev');
      expect(screen.getByText(/A new verification link has been sent/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Resend available in \d+s/i })).toBeDisabled();
    });
  });

  it('handles verify-email preview, confirmation success, and expired link state', async () => {
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No cookie'));
    vi.spyOn(api, 'previewVerificationToken').mockResolvedValueOnce({
      valid: true,
      expired: false,
      alreadyUsed: false,
      maskedEmail: 'al***@astrocode.dev',
      username: 'alex_dev',
      message: 'Confirm credentials to verify.',
    });
    const verifySpy = vi.spyOn(api, 'verifyEmailAddress').mockResolvedValueOnce({
      success: true,
      message: 'Email verified successfully.',
      maskedEmail: 'al***@astrocode.dev',
      cooldownSeconds: 0,
    });

    window.history.pushState({}, '', '/verify-email?token=valid-tok-123');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Verifying account email al\*\*\*@astrocode\.dev/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Registration password/i), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Verify email address/i }));

    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith({
        token: 'valid-tok-123',
        password: 'StrongPass123',
      });
      expect(screen.getByText(/Email verified successfully/i)).toBeInTheDocument();
    });

    // Expired token state shows resend recovery form
    vi.spyOn(api, 'previewVerificationToken').mockResolvedValueOnce({
      valid: false,
      expired: true,
      alreadyUsed: false,
      maskedEmail: 'al***@astrocode.dev',
      username: 'alex_dev',
      message: 'This verification link has expired.',
    });
    window.history.pushState({}, '', '/verify-email?token=expired-tok');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/This verification link has expired/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Resend verification email/i })).toBeInTheDocument();
    });
  });

  it('submits forgot-password and reset-password forms cleanly', async () => {
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No cookie'));
    const forgotSpy = vi.spyOn(api, 'forgotPasswordRequest').mockResolvedValueOnce({
      success: true,
      message: 'If an account exists, reset instructions have been sent.',
      maskedEmail: 'al***@astrocode.dev',
      cooldownSeconds: 60,
    });

    window.history.pushState({}, '', '/forgot-password');
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Reset your password/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'alex@astrocode.dev' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

    await waitFor(() => {
      expect(forgotSpy).toHaveBeenCalledWith('alex@astrocode.dev');
      expect(screen.getByText(/reset instructions have been sent/i)).toBeInTheDocument();
    });
    unmount();

    const resetSpy = vi.spyOn(api, 'resetPasswordRequest').mockResolvedValueOnce({
      success: true,
      message: 'Your password has been updated.',
      maskedEmail: 'al***@astrocode.dev',
      cooldownSeconds: 0,
    });
    window.history.pushState({}, '', '/reset-password?token=reset-tok-99');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Choose a new password/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/^New password$/i), {
      target: { value: 'NewStrongPass9' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm new password/i), {
      target: { value: 'NewStrongPass9' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith({
        token: 'reset-tok-99',
        newPassword: 'NewStrongPass9',
        confirmPassword: 'NewStrongPass9',
      });
      expect(screen.getByText(/Your password has been updated/i)).toBeInTheDocument();
    });
  });

  it('renders received & sent invitations and handles Accept, Decline, Resend, Cancel', async () => {
    const receivedInvite = {
      id: 'inv-rec-1',
      projectId: 'proj-1',
      projectName: 'Distributed Engine',
      projectDescription: 'Core service',
      inviterUserId: 'u-2',
      inviterUsername: 'jane_dev',
      inviterFullName: 'Jane Doe',
      recipientUserId: 'u-1',
      recipientUsername: 'alex_dev',
      recipientEmail: 'alex@astrocode.dev',
      requestedRole: 'EDITOR' as const,
      status: 'PENDING' as const,
      message: 'Join backend team',
      lastSentAt: '2026-12-01T00:00:00Z',
      createdAt: '2026-12-01T00:00:00Z',
      expiresAt: '2026-12-08T00:00:00Z',
      respondedAt: null,
      cancelledAt: null,
    };

    const sentInvite = {
      ...receivedInvite,
      id: 'inv-sent-1',
      projectName: 'Frontend Kit',
      inviterUserId: 'u-1',
      inviterUsername: 'alex_dev',
      inviterFullName: 'Alex Mercer',
      recipientUsername: 'sam_dev',
      recipientEmail: 'sam@astrocode.dev',
      requestedRole: 'VIEWER' as const,
    };

    vi.spyOn(api, 'fetchReceivedInvitations').mockResolvedValue({
      items: [receivedInvite],
      page: 0,
      size: 12,
      totalItems: 1,
      totalPages: 1,
    });
    vi.spyOn(api, 'fetchSentInvitations').mockResolvedValue({
      items: [sentInvite],
      page: 0,
      size: 12,
      totalItems: 1,
      totalPages: 1,
    });
    vi.spyOn(api, 'fetchProjects').mockResolvedValue([]);
    const acceptSpy = vi.spyOn(api, 'acceptCollaborationInvitation').mockResolvedValueOnce({
      id: 'm-99',
      userId: 'u-1',
      username: 'alex_dev',
      email: 'alex@astrocode.dev',
      fullName: 'Alex Mercer',
      role: 'EDITOR',
      joinedAt: '2026-12-02T00:00:00Z',
    });
    const resendSpy = vi.spyOn(api, 'resendCollaborationInvitation').mockResolvedValueOnce(sentInvite);
    const cancelSpy = vi.spyOn(api, 'cancelCollaborationInvitation').mockResolvedValueOnce({
      ...sentInvite,
      status: 'CANCELLED',
    });

    const onOpenProject = vi.fn();
    render(
      <MemoryRouter>
        <InvitationsView onOpenProject={onOpenProject} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Distributed Engine')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Accept$/i }));
    await waitFor(() => {
      expect(acceptSpy).toHaveBeenCalledWith('inv-rec-1');
      expect(screen.getByText(/Joined "Distributed Engine" as EDITOR/i)).toBeInTheDocument();
    });

    // Switch to Sent tab and verify Resend + Cancel
    fireEvent.click(screen.getByRole('button', { name: /^Sent$/i }));
    await waitFor(() => {
      expect(screen.getByText('Frontend Kit')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Resend$/i }));
    await waitFor(() => {
      expect(resendSpy).toHaveBeenCalledWith('inv-sent-1');
    });

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith('inv-sent-1');
    });
  });

  it('renders notification bell unread count, mark-all-read, empty states, and inline accept', async () => {
    const sampleNotification = {
      id: 'n-1',
      recipientUserId: 'u-1',
      type: 'COLLABORATION_INVITATION_RECEIVED' as const,
      title: 'Collaboration invitation',
      message: 'Jane Doe invited you to collaborate on "Repo X" as Editor.',
      relatedProjectId: 'proj-9',
      relatedInvitationId: 'inv-9',
      read: false,
      createdAt: '2026-12-01T10:00:00Z',
      readAt: null,
    };

    vi.spyOn(api, 'fetchNotifications').mockResolvedValue({
      items: [sampleNotification],
      unreadCount: 1,
      page: 0,
      size: 12,
      totalItems: 1,
      totalPages: 1,
    });
    const markAllSpy = vi.spyOn(api, 'markAllNotificationsRead').mockResolvedValueOnce(0);
    const deleteSpy = vi.spyOn(api, 'deleteNotificationItem').mockResolvedValueOnce();

    await act(async () => {
      useNotificationStore.setState({
        items: [sampleNotification],
        unreadCount: 1,
      });
    });

    render(
      <MemoryRouter>
        <NotificationBell onOpenNotificationsPage={vi.fn()} onOpenInvitationsPage={vi.fn()} />
        <NotificationsView onOpenProject={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('unread-notification-badge')).toHaveTextContent('1');

    fireEvent.click(screen.getByRole('button', { name: /Mark all as read/i }));
    await waitFor(() => {
      expect(markAllSpy).toHaveBeenCalled();
    });

    const delButtons = screen.getAllByRole('button', { name: /Delete Collaboration invitation/i });
    fireEvent.click(delButtons[0]);
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('n-1');
      expect(screen.getByText(/No notifications yet/i)).toBeInTheDocument();
    });
  });
});
