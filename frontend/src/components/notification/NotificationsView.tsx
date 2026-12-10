import { useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, Clock, Trash2, X } from 'lucide-react';
import { extractApiError } from '../../lib/api';
import { useNotificationStore } from '../../store/useNotificationStore';
import { useProjectStore } from '../../store/useProjectStore';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import type { UserNotification } from '../../types/api';

interface NotificationsViewProps {
  onOpenProject?: (projectId: string) => void;
}

export function NotificationsView({ onOpenProject }: NotificationsViewProps) {
  const {
    items,
    unreadCount,
    loading,
    error,
    loadNotifications,
    markRead,
    markAllRead,
    removeNotification,
    acceptInvitationFromNotification,
    declineInvitationFromNotification,
  } = useNotificationStore();
  const loadProjects = useProjectStore((s) => s.loadProjects);

  const [filterUnread, setFilterUnread] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    void loadNotifications(0, 50);
  }, [loadNotifications]);

  const displayed = filterUnread ? items.filter((n) => !n.read) : items;

  const handleDecision = async (
    notification: UserNotification,
    decision: 'ACCEPTED' | 'DECLINED',
  ) => {
    setBusyId(notification.id);
    setActionMessage(null);
    setActionError(null);
    try {
      if (decision === 'ACCEPTED') {
        await acceptInvitationFromNotification(notification);
        await loadProjects().catch(() => {});
        setActionMessage('Collaboration invitation accepted.');
      } else {
        await declineInvitationFromNotification(notification);
        setActionMessage('Collaboration invitation declined.');
      }
      await loadNotifications(0, 50);
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterUnread(false)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              !filterUnread
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            All ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterUnread(true)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              filterUnread
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={unreadCount === 0}
          leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
          onClick={() => void markAllRead()}
        >
          Mark all as read
        </Button>
      </div>

      {actionMessage && (
        <div className="rounded-md border border-status-success/40 bg-status-success/10 px-3 py-2 text-xs text-status-success">
          {actionMessage}
        </div>
      )}
      {(actionError || error) && (
        <div className="rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-xs text-status-error">
          {actionError ?? error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="space-y-2">
          <div className="h-16 animate-pulse rounded-panel bg-surface" />
          <div className="h-16 animate-pulse rounded-panel bg-surface" />
        </div>
      ) : displayed.length === 0 ? (
        <div className="rounded-panel border border-dashed border-border-subtle bg-surface/60 px-6 py-12 text-center">
          <Bell className="mx-auto h-7 w-7 text-content-muted" />
          <p className="mt-3 text-sm font-medium text-content-primary">
            {filterUnread ? 'No unread notifications' : 'No notifications yet'}
          </p>
          <p className="mt-1 text-xs text-content-secondary">
            Invitations, role changes, and account security events are recorded here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border-subtle overflow-hidden rounded-panel border border-border-subtle bg-surface">
          {displayed.map((item) => {
            const isInvite =
              item.type === 'COLLABORATION_INVITATION_RECEIVED' &&
              Boolean(item.relatedInvitationId);

            return (
              <div
                key={item.id}
                className={`flex flex-wrap items-start justify-between gap-4 p-4 ${
                  item.read ? '' : 'bg-accent-primary/[0.04]'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.read && <Badge variant="accent">Unread</Badge>}
                    <h3 className="text-sm font-medium text-content-primary">{item.title}</h3>
                  </div>
                  <p className="text-xs text-content-secondary">{item.message}</p>
                  <p className="inline-flex items-center gap-1 text-[11px] text-content-muted">
                    <Clock className="h-3 w-3" />
                    {new Date(item.createdAt).toLocaleString()}
                  </p>

                  {isInvite && (
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      <Button
                        size="sm"
                        loading={busyId === item.id}
                        onClick={() => void handleDecision(item, 'ACCEPTED')}
                      >
                        Accept Invitation
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyId === item.id}
                        onClick={() => void handleDecision(item, 'DECLINED')}
                        leftIcon={<X className="h-3.5 w-3.5" />}
                      >
                        Decline
                      </Button>
                    </div>
                  )}

                  {item.type === 'COLLABORATION_INVITATION_ACCEPTED' &&
                    item.relatedProjectId &&
                    onOpenProject && (
                      <div className="pt-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onOpenProject(item.relatedProjectId!)}
                        >
                          Open project
                        </Button>
                      </div>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
                  {!item.read && (
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      onClick={() => void markRead(item.id)}
                    >
                      Mark read
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => void removeNotification(item.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-content-muted hover:text-status-error" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
