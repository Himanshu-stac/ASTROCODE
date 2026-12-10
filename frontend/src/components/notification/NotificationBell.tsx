import { useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, Clock, Trash2, X } from 'lucide-react';
import { useNotificationStore } from '../../store/useNotificationStore';
import { useProjectStore } from '../../store/useProjectStore';
import { extractApiError } from '../../lib/api';
import { Button } from '../ui/Button';
import type { UserNotification } from '../../types/api';

interface NotificationBellProps {
  onOpenNotificationsPage?: () => void;
  onOpenInvitationsPage?: () => void;
}

export function NotificationBell({
  onOpenNotificationsPage,
  onOpenInvitationsPage,
}: NotificationBellProps) {
  const {
    items,
    unreadCount,
    loading,
    loadNotifications,
    markRead,
    markAllRead,
    removeNotification,
    acceptInvitationFromNotification,
    declineInvitationFromNotification,
  } = useNotificationStore();

  const loadProjects = useProjectStore((s) => s.loadProjects);

  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [handledInviteIds, setHandledInviteIds] = useState<Record<string, 'ACCEPTED' | 'DECLINED'>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    void loadNotifications(0, 12);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, loadNotifications]);

  const handleInviteDecision = async (
    notification: UserNotification,
    decision: 'ACCEPTED' | 'DECLINED',
  ) => {
    setBusyId(notification.id);
    setFeedback(null);
    try {
      if (decision === 'ACCEPTED') {
        await acceptInvitationFromNotification(notification);
        await loadProjects().catch(() => {});
        setFeedback('Invitation accepted. Project added to your workspace.');
      } else {
        await declineInvitationFromNotification(notification);
        setFeedback('Invitation declined.');
      }
      if (notification.relatedInvitationId) {
        setHandledInviteIds((prev) => ({
          ...prev,
          [notification.relatedInvitationId as string]: decision,
        }));
      }
    } catch (err) {
      setFeedback(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-8 w-8 items-center justify-center rounded-md border border-border-subtle bg-panel text-content-secondary transition-colors hover:border-border-strong hover:text-content-primary"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-notification-badge"
            className="absolute -right-1 -top-1 flex min-w-[16px] items-center justify-center rounded-full bg-accent-primary px-1 text-[10px] font-semibold leading-4 text-white"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Recent notifications"
          className="absolute right-0 top-10 z-50 w-80 overflow-hidden rounded-panel border border-border-strong bg-surface shadow-modal sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-border-subtle px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-content-primary">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-accent-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-accent-primary">
                  {unreadCount} unread
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-primary hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {feedback && (
            <div className="border-b border-border-subtle bg-panel/70 px-3.5 py-2 text-[11px] text-content-secondary">
              {feedback}
            </div>
          )}

          <div className="max-h-96 overflow-y-auto divide-y divide-border-subtle">
            {loading && items.length === 0 ? (
              <div className="space-y-2 p-4">
                <div className="h-10 animate-pulse rounded bg-panel" />
                <div className="h-10 animate-pulse rounded bg-panel" />
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="mx-auto h-6 w-6 text-content-muted" />
                <p className="mt-2 text-xs font-medium text-content-primary">All caught up</p>
                <p className="mt-0.5 text-[11px] text-content-muted">
                  Collaboration invitations and security updates will appear here.
                </p>
              </div>
            ) : (
              items.slice(0, 8).map((item) => {
                const isInvite =
                  item.type === 'COLLABORATION_INVITATION_RECEIVED' &&
                  Boolean(item.relatedInvitationId);
                const handled = item.relatedInvitationId
                  ? handledInviteIds[item.relatedInvitationId]
                  : undefined;

                return (
                  <div
                    key={item.id}
                    className={`px-3.5 py-3 transition-colors ${
                      item.read ? 'bg-surface' : 'bg-accent-primary/[0.04]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {!item.read && (
                            <span
                              aria-label="Unread"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-primary"
                            />
                          )}
                          <p className="truncate text-xs font-semibold text-content-primary">
                            {item.title}
                          </p>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-content-secondary">
                          {item.message}
                        </p>
                        <p className="mt-1 inline-flex items-center gap-1 text-[10px] text-content-muted">
                          <Clock className="h-2.5 w-2.5" />
                          {new Date(item.createdAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {!item.read && (
                          <button
                            type="button"
                            onClick={() => void markRead(item.id)}
                            aria-label="Mark notification as read"
                            title="Mark as read"
                            className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void removeNotification(item.id)}
                          aria-label="Delete notification"
                          title="Delete"
                          className="rounded p-1 text-content-muted hover:bg-panel hover:text-status-error"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {isInvite && !handled && (
                      <div className="mt-2.5 flex items-center gap-2">
                        <Button
                          size="sm"
                          loading={busyId === item.id}
                          onClick={() => void handleInviteDecision(item, 'ACCEPTED')}
                          className="h-7 px-2.5 text-[11px]"
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyId === item.id}
                          onClick={() => void handleInviteDecision(item, 'DECLINED')}
                          leftIcon={<X className="h-3 w-3" />}
                          className="h-7 px-2.5 text-[11px]"
                        >
                          Decline
                        </Button>
                      </div>
                    )}

                    {handled && (
                      <p className="mt-2 text-[11px] font-medium text-content-secondary">
                        Invitation {handled.toLowerCase()}.
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-border-subtle bg-panel/40 px-3.5 py-2 text-[11px]">
            {onOpenInvitationsPage ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenInvitationsPage();
                }}
                className="font-medium text-content-secondary hover:text-content-primary"
              >
                Manage invitations
              </button>
            ) : (
              <span />
            )}

            {onOpenNotificationsPage && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenNotificationsPage();
                }}
                className="font-medium text-accent-primary hover:underline"
              >
                View all notifications
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
