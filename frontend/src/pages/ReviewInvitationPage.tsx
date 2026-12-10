import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Check, Clock, FolderGit2, Shield, X } from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import {
  acceptCollaborationInvitation,
  declineCollaborationInvitation,
  extractApiError,
  fetchCollaborationInvitation,
} from '../lib/api';
import type { CollaborationInvitation } from '../types/api';

export function ReviewInvitationPage() {
  const { invitationId } = useParams<{ invitationId: string }>();
  const navigate = useNavigate();

  const [invitation, setInvitation] = useState<CollaborationInvitation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    if (!invitationId) {
      setLoading(false);
      setError('Invitation identifier is missing.');
      return;
    }

    setLoading(true);
    fetchCollaborationInvitation(invitationId)
      .then((res) => {
        if (active) setInvitation(res);
      })
      .catch((err) => {
        if (active) setError(extractApiError(err).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [invitationId]);

  const handleAccept = async () => {
    if (!invitation) return;
    setSubmitting(true);
    setError(null);
    try {
      await acceptCollaborationInvitation(invitation.id);
      navigate(`/projects/${invitation.projectId}`, { replace: true });
    } catch (err) {
      setError(extractApiError(err).message);
      setSubmitting(false);
    }
  };

  const handleDecline = async () => {
    if (!invitation) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await declineCollaborationInvitation(invitation.id);
      setInvitation(updated);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-content-primary">
      <Navbar />
      <main className="mx-auto flex max-w-lg flex-col justify-center px-6 py-12">
        <Card>
          <CardHeader>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-accent-primary/30 bg-accent-primary/15 text-accent-primary">
              <FolderGit2 className="h-5 w-5" />
            </div>
            <CardTitle className="text-lg">Collaboration Invitation</CardTitle>
            <CardDescription>
              Review project access details carefully before deciding to join.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {loading ? (
              <div className="space-y-2 py-4">
                <div className="h-5 w-2/3 animate-pulse rounded bg-panel" />
                <div className="h-12 w-full animate-pulse rounded bg-panel" />
              </div>
            ) : error ? (
              <div className="space-y-4">
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2.5 text-xs text-status-error"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <Link to="/dashboard?tab=invitations" className="block">
                  <Button variant="secondary" className="w-full">
                    Go to Invitations
                  </Button>
                </Link>
              </div>
            ) : invitation ? (
              <div className="space-y-4">
                <div className="rounded-panel border border-border-subtle bg-panel/50 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-content-primary">
                      {invitation.projectName}
                    </h2>
                    <Badge variant={invitation.status === 'PENDING' ? 'accent' : 'default'}>
                      {invitation.status}
                    </Badge>
                  </div>

                  {invitation.projectDescription && (
                    <p className="text-xs text-content-secondary">{invitation.projectDescription}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-xs text-content-secondary">
                    <span>
                      Invited by{' '}
                      <strong className="text-content-primary">
                        {invitation.inviterFullName}
                      </strong>{' '}
                      (@{invitation.inviterUsername})
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Shield className="h-3 w-3 text-accent-primary" />
                      Role: <strong>{invitation.requestedRole}</strong>
                    </span>
                  </div>

                  {invitation.message && (
                    <blockquote className="rounded border border-border-subtle bg-surface px-3 py-2 text-xs text-content-secondary">
                      “{invitation.message}”
                    </blockquote>
                  )}

                  <p className="inline-flex items-center gap-1 text-[11px] text-content-muted">
                    <Clock className="h-3 w-3" />
                    Expires {new Date(invitation.expiresAt).toLocaleString()}
                  </p>
                </div>

                {invitation.status === 'PENDING' ? (
                  <div className="flex items-center gap-2.5">
                    <Button
                      className="flex-1"
                      loading={submitting}
                      leftIcon={<Check className="h-4 w-4" />}
                      onClick={() => void handleAccept()}
                    >
                      Accept &amp; Join Project
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={submitting}
                      leftIcon={<X className="h-4 w-4" />}
                      onClick={() => void handleDecline()}
                    >
                      Decline
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-content-secondary">
                      This invitation is {invitation.status.toLowerCase()}.
                    </p>
                    <Link
                      to={
                        invitation.status === 'ACCEPTED'
                          ? `/projects/${invitation.projectId}`
                          : '/dashboard?tab=invitations'
                      }
                      className="block"
                    >
                      <Button className="w-full" variant="secondary">
                        {invitation.status === 'ACCEPTED'
                          ? 'Open Project Workspace'
                          : 'Back to Invitations'}
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
