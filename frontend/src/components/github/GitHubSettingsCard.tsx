import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Link2Off,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  disconnectGitHub,
  extractApiError,
  fetchGitHubAuthorizeUrl,
  fetchGitHubStatus,
} from '../../lib/api';
import type { GitHubStatus } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/Card';

interface GitHubSettingsCardProps {
  onStatusChange?: (status: GitHubStatus) => void;
  onOpenImport?: () => void;
}

export function GitHubSettingsCard({
  onStatusChange,
  onOpenImport,
}: GitHubSettingsCardProps) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchGitHubStatus();
      setStatus(next);
      onStatusChange?.(next);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [onStatusChange]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleConnect = async () => {
    setActing(true);
    setError(null);
    try {
      const { authorizeUrl } = await fetchGitHubAuthorizeUrl();
      window.location.assign(authorizeUrl);
    } catch (err) {
      setError(extractApiError(err).message);
      setActing(false);
    }
  };

  const handleDisconnect = async () => {
    setActing(true);
    setError(null);
    try {
      await disconnectGitHub();
      await loadStatus();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setActing(false);
    }
  };

  return (
    <Card variant="surface">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-accent-primary" />
            GitHub Integration
          </CardTitle>
          <CardDescription>
            Connect via GitHub OAuth to import repositories, browse branches, and push commits from ASTROCODE.
          </CardDescription>
        </div>

        <Badge
          variant={
            status?.connected
              ? 'success'
              : status?.status === 'REVOKED'
                ? 'warning'
                : 'default'
          }
        >
          {loading ? 'Checking...' : status?.status ?? 'DISCONNECTED'}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-4 text-xs">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 p-2.5 text-status-error"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!loading && status && !status.oauthConfigured && (
          <div className="rounded-md border border-status-warning/40 bg-status-warning/10 p-2.5 text-status-warning">
            GitHub OAuth client credentials (<code>GITHUB_CLIENT_ID</code> / <code>GITHUB_CLIENT_SECRET</code>) are not configured on the backend.
          </div>
        )}

        {status?.status === 'REVOKED' && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-status-warning/40 bg-status-warning/10 p-2.5 text-status-warning"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Your GitHub authorization expired or was revoked. Reconnect your GitHub account to continue syncing repositories.
            </span>
          </div>
        )}

        {status?.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border-subtle bg-canvas p-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-status-success" />
              <div>
                <p className="font-medium text-content-primary">
                  Connected as @{status.githubUsername}
                </p>
                <p className="text-[11px] text-content-muted">
                  Scopes: {status.scopes || 'repo'} · Token stored encrypted on backend
                </p>
              </div>
            </div>

            {status.profileUrl && (
              <a
                href={status.profileUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-accent-primary hover:underline"
              >
                <span>GitHub Profile</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        ) : (
          <p className="text-content-secondary">
            Access tokens remain encrypted strictly in the Spring Boot backend database and are never exposed to browser JavaScript.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!status?.connected ? (
            <Button
              size="sm"
              loading={acting}
              leftIcon={<FolderGit2 className="h-3.5 w-3.5" />}
              onClick={() => void handleConnect()}
            >
              {status?.status === 'REVOKED' ? 'Reconnect GitHub' : 'Connect GitHub'}
            </Button>
          ) : (
            <>
              {onOpenImport && (
                <Button
                  size="sm"
                  onClick={onOpenImport}
                  leftIcon={<FolderGit2 className="h-3.5 w-3.5" />}
                >
                  Import Repository
                </Button>
              )}
              <Button
                size="sm"
                variant="danger"
                loading={acting}
                leftIcon={<Link2Off className="h-3.5 w-3.5" />}
                onClick={() => void handleDisconnect()}
              >
                Disconnect GitHub
              </Button>
            </>
          )}

          <Button
            size="sm"
            variant="ghost"
            disabled={loading}
            leftIcon={
              loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )
            }
            onClick={() => void loadStatus()}
          >
            Refresh Status
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
