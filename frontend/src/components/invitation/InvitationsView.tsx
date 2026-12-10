import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  FolderGit2,
  Inbox,
  MailCheck,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  acceptCollaborationInvitation,
  cancelCollaborationInvitation,
  declineCollaborationInvitation,
  extractApiError,
  fetchReceivedInvitations,
  fetchSentInvitations,
  resendCollaborationInvitation,
} from '../../lib/api';
import { useProjectStore } from '../../store/useProjectStore';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import type {
  CollaborationInvitation,
  CollaborationInvitationStatus,
} from '../../types/api';

interface InvitationsViewProps {
  onOpenProject: (projectId: string) => void;
}

type InviteTab = 'received' | 'sent' | 'history';

const STATUS_FILTERS: Array<{ label: string; value?: CollaborationInvitationStatus }> = [
  { label: 'All', value: undefined },
  { label: 'Pending', value: 'PENDING' },
  { label: 'Accepted', value: 'ACCEPTED' },
  { label: 'Declined', value: 'DECLINED' },
  { label: 'Expired', value: 'EXPIRED' },
  { label: 'Cancelled', value: 'CANCELLED' },
];

function statusVariant(status: CollaborationInvitationStatus) {
  switch (status) {
    case 'ACCEPTED':
      return 'success' as const;
    case 'PENDING':
      return 'accent' as const;
    case 'DECLINED':
    case 'CANCELLED':
      return 'error' as const;
    case 'EXPIRED':
      return 'warning' as const;
  }
}

export function InvitationsView({ onOpenProject }: InvitationsViewProps) {
  const loadProjects = useProjectStore((s) => s.loadProjects);

  const [tab, setTab] = useState<InviteTab>('received');
  const [statusFilter, setStatusFilter] = useState<CollaborationInvitationStatus | undefined>('PENDING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [items, setItems] = useState<CollaborationInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const effectiveStatus = tab === 'history' ? statusFilter : statusFilter;
      const res =
        tab === 'sent'
          ? await fetchSentInvitations({
              status: effectiveStatus,
              search: search.trim() || undefined,
              page,
              size: 12,
            })
          : await fetchReceivedInvitations({
              status: effectiveStatus,
              search: search.trim() || undefined,
              page,
              size: 12,
            });
      setItems(res.items);
      setTotalPages(res.totalPages);
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [tab, statusFilter, search, page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleTabChange = (next: InviteTab) => {
    setTab(next);
    setPage(0);
    setBannerMessage(null);
    setErrorMessage(null);
    setStatusFilter(next === 'history' ? undefined : 'PENDING');
  };

  const handleAccept = async (inv: CollaborationInvitation) => {
    setBusyId(inv.id);
    setBannerMessage(null);
    setErrorMessage(null);
    try {
      await acceptCollaborationInvitation(inv.id);
      await Promise.all([loadProjects(), loadData()]);
      setBannerMessage(`Joined "${inv.projectName}" as ${inv.requestedRole}.`);
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (inv: CollaborationInvitation) => {
    setBusyId(inv.id);
    setBannerMessage(null);
    setErrorMessage(null);
    try {
      await declineCollaborationInvitation(inv.id);
      await loadData();
      setBannerMessage(`Declined invitation for "${inv.projectName}".`);
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleResend = async (inv: CollaborationInvitation) => {
    setBusyId(inv.id);
    setBannerMessage(null);
    setErrorMessage(null);
    try {
      await resendCollaborationInvitation(inv.id);
      await loadData();
      setBannerMessage(`Invitation resent to ${inv.recipientEmail}.`);
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (inv: CollaborationInvitation) => {
    setBusyId(inv.id);
    setBannerMessage(null);
    setErrorMessage(null);
    try {
      await cancelCollaborationInvitation(inv.id);
      await loadData();
      setBannerMessage(`Cancelled invitation to ${inv.recipientEmail}.`);
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-md border border-border-subtle bg-surface p-0.5 text-xs">
          <button
            type="button"
            onClick={() => handleTabChange('received')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors ${
              tab === 'received'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            Received
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('sent')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors ${
              tab === 'sent'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Sent
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('history')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors ${
              tab === 'history'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            History
          </button>
        </div>

        <div className="w-full sm:w-64">
          <Input
            placeholder="Filter by project or email..."
            aria-label="Search invitations"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            leftIcon={<Search className="h-3.5 w-3.5" />}
            className="h-8 text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            onClick={() => {
              setStatusFilter(filter.value);
              setPage(0);
            }}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              statusFilter === filter.value
                ? 'border-accent-primary/40 bg-accent-primary/15 text-accent-primary'
                : 'border-border-subtle bg-surface text-content-secondary hover:text-content-primary'
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {bannerMessage && (
        <div
          role="status"
          className="rounded-md border border-status-success/40 bg-status-success/10 px-3 py-2 text-xs text-status-success"
        >
          {bannerMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-xs text-status-error"
        >
          {errorMessage}
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          <div className="h-20 animate-pulse rounded-panel bg-surface" />
          <div className="h-20 animate-pulse rounded-panel bg-surface" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-panel border border-dashed border-border-subtle bg-surface/60 px-6 py-12 text-center">
          <MailCheck className="mx-auto h-7 w-7 text-content-muted" />
          <p className="mt-3 text-sm font-medium text-content-primary">
            No collaboration invitations found
          </p>
          <p className="mt-1 text-xs text-content-secondary">
            {tab === 'sent'
              ? 'Invitations you send from a project’s Collaborators modal will appear here.'
              : 'When a teammate invites you to collaborate on a project, you can review and accept or decline it here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-border-subtle bg-surface p-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <FolderGit2 className="h-4 w-4 text-accent-primary" />
                  <span className="text-sm font-semibold text-content-primary">
                    {inv.projectName}
                  </span>
                  <Badge variant={statusVariant(inv.status)}>{inv.status}</Badge>
                  <Badge variant="default">{inv.requestedRole}</Badge>
                </div>

                <p className="text-xs text-content-secondary">
                  {tab === 'sent' ? (
                    <>
                      Invited{' '}
                      <span className="font-medium text-content-primary">
                        {inv.recipientUsername ? `@${inv.recipientUsername}` : inv.recipientEmail}
                      </span>
                    </>
                  ) : (
                    <>
                      From{' '}
                      <span className="font-medium text-content-primary">
                        {inv.inviterFullName} (@{inv.inviterUsername})
                      </span>
                    </>
                  )}
                  {' · '}
                  Sent {new Date(inv.createdAt).toLocaleDateString()}
                  {' · '}
                  Expires {new Date(inv.expiresAt).toLocaleDateString()}
                </p>

                {inv.message && (
                  <p className="mt-1 rounded border border-border-subtle bg-panel/60 px-2.5 py-1.5 text-xs text-content-secondary">
                    “{inv.message}”
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {tab !== 'sent' && inv.status === 'PENDING' && (
                  <>
                    <Button
                      size="sm"
                      loading={busyId === inv.id}
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      onClick={() => void handleAccept(inv)}
                    >
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === inv.id}
                      leftIcon={<X className="h-3.5 w-3.5" />}
                      onClick={() => void handleDecline(inv)}
                    >
                      Decline
                    </Button>
                  </>
                )}

                {tab === 'sent' && inv.status === 'PENDING' && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === inv.id}
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      onClick={() => void handleResend(inv)}
                    >
                      Resend
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busyId === inv.id}
                      leftIcon={<X className="h-3.5 w-3.5" />}
                      onClick={() => void handleCancel(inv)}
                    >
                      Cancel
                    </Button>
                  </>
                )}

                {inv.status === 'ACCEPTED' && (
                  <Button size="sm" variant="secondary" onClick={() => onOpenProject(inv.projectId)}>
                    Open Workspace
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 pt-2 text-xs text-content-secondary">
          <Button
            size="sm"
            variant="ghost"
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Previous
          </Button>
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <Button
            size="sm"
            variant="ghost"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
