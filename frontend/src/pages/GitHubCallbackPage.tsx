import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FolderGit2, Loader2 } from 'lucide-react';
import { completeGitHubOAuthCallback, extractApiError } from '../lib/api';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';

export function GitHubCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    const oauthError = searchParams.get('error_description') || searchParams.get('error');
    if (oauthError) {
      setError(`GitHub authorization failed: ${oauthError}`);
      return;
    }

    const code = searchParams.get('code');
    const state = searchParams.get('state');
    if (!code || !state) {
      setError('Missing OAuth code or state parameter in GitHub callback URL.');
      return;
    }

    let cancelled = false;
    void completeGitHubOAuthCallback(code, state)
      .then((status) => {
        if (cancelled) return;
        setUsername(status.githubUsername);
        window.setTimeout(() => {
          navigate('/dashboard?tab=settings', { replace: true });
        }, 900);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(extractApiError(err).message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-content-primary">
      <Card variant="surface" className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FolderGit2 className="h-5 w-5 text-accent-primary" />
            GitHub OAuth Authorization
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {error ? (
            <>
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-status-error/40 bg-status-error/10 p-3 text-status-error"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              <Link to="/dashboard">
                <Button size="sm">Back to Dashboard</Button>
              </Link>
            </>
          ) : username ? (
            <div className="flex items-center gap-2 text-status-success">
              <CheckCircle2 className="h-4 w-4" />
              <span>Connected GitHub account @{username}. Redirecting...</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-content-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
              <span>Completing GitHub OAuth handshake cleanly...</span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
