import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitCommit,
  Loader2,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  extractApiError,
  fetchProjectGitHubState,
  pushProjectToGitHub,
  switchProjectGitHubBranch,
} from '../../lib/api';
import { buildFilePath } from '../../lib/codeUtils';
import type {
  GitHubProjectState,
  GitHubPushResponse,
  ProjectFileNode,
} from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface SourceControlPanelProps {
  projectId: string;
  files: ProjectFileNode[];
  draftContents: Record<string, string>;
  canEdit: boolean;
  onLogEvent?: (level: 'info' | 'success' | 'error', message: string) => void;
}

export function SourceControlPanel({
  projectId,
  files,
  draftContents,
  canEdit,
  onLogEvent,
}: SourceControlPanelProps) {
  const [state, setState] = useState<GitHubProjectState | null>(null);
  const [loading, setLoading] = useState(true);
  const [switchingBranch, setSwitchingBranch] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [lastPush, setLastPush] = useState<GitHubPushResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filesById = useMemo(() => {
    const map = new Map<string, ProjectFileNode>();
    for (const f of files) map.set(f.id, f);
    return map;
  }, [files]);

  const repoFiles = useMemo(
    () =>
      files
        .filter((f) => f.nodeType === 'FILE')
        .map((file) => {
          const modified =
            draftContents[file.id] !== undefined && draftContents[file.id] !== file.content;
          return {
            file,
            path: buildFilePath(file, filesById),
            modified,
          };
        })
        .sort((a, b) => a.path.localeCompare(b.path)),
    [files, filesById, draftContents],
  );

  useEffect(() => {
    setSelectedFileIds(new Set(repoFiles.map((item) => item.file.id)));
  }, [repoFiles.length]);

  const loadGitHubState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchProjectGitHubState(projectId);
      setState(next);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadGitHubState();
  }, [loadGitHubState]);

  const handleToggleFile = (fileId: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const handleSwitchBranch = async (branch: string) => {
    setSwitchingBranch(true);
    setError(null);
    try {
      const updated = await switchProjectGitHubBranch(projectId, branch);
      setState(updated);
      onLogEvent?.('info', `Switched GitHub branch to ${branch}`);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSwitchingBranch(false);
    }
  };

  const handleCommitAndPush = async () => {
    const trimmed = commitMessage.trim();
    if (!trimmed) {
      setError('Enter a commit message before pushing to GitHub.');
      return;
    }
    const fileIds = Array.from(selectedFileIds);
    if (fileIds.length === 0) {
      setError('Select at least one file to include in the commit.');
      return;
    }

    setPushing(true);
    setError(null);
    setLastPush(null);
    try {
      const res = await pushProjectToGitHub(projectId, {
        message: trimmed,
        branch: state?.link?.activeBranch,
        fileIds,
      });
      setLastPush(res);
      setCommitMessage('');
      onLogEvent?.('success', `Pushed ${res.filesCommitted} file(s) to ${res.branch} (${res.shortSha})`);
      await loadGitHubState();
    } catch (err) {
      const msg = extractApiError(err).message;
      setError(msg);
      onLogEvent?.('error', `GitHub push failed: ${msg}`);
    } finally {
      setPushing(false);
    }
  };

  if (loading && !state) {
    return (
      <div className="flex items-center gap-2 p-3 text-xs text-content-muted">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Loading source control...
      </div>
    );
  }

  if (!state?.linked || !state.link) {
    return (
      <div className="space-y-3 p-3 text-xs">
        <div className="rounded-md border border-border-subtle bg-canvas p-3">
          <div className="flex items-center gap-2 font-medium text-content-primary">
            <FolderGit2 className="h-4 w-4 text-accent-primary" />
            <span>No Repository Linked</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-content-secondary">
            Import a GitHub repository from the Dashboard to commit &amp; push edits, switch branches, and inspect commit history.
          </p>
          <Link to="/dashboard" className="mt-2.5 inline-block">
            <Button size="sm" variant="secondary">
              Go to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto p-2.5 text-xs space-y-3">
      {/* Linked Repo + Branch Info */}
      <div className="rounded-md border border-border-subtle bg-canvas p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
            <span className="truncate font-mono text-[11px] font-semibold text-content-primary">
              {state.link.repoFullName}
            </span>
          </div>
          <button
            type="button"
            aria-label="Refresh GitHub state"
            onClick={() => void loadGitHubState()}
            className="rounded p-1 text-content-muted hover:text-content-primary"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5 shrink-0 text-content-muted" />
          <select
            aria-label="Active GitHub branch"
            disabled={!canEdit || switchingBranch || !state.connectionActive}
            value={state.link.activeBranch}
            onChange={(e) => void handleSwitchBranch(e.target.value)}
            className="h-7 flex-1 rounded border border-border-subtle bg-surface px-2 font-mono text-[11px] text-content-primary disabled:opacity-60"
          >
            {state.branches.length > 0 ? (
              state.branches.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))
            ) : (
              <option value={state.link.activeBranch}>{state.link.activeBranch}</option>
            )}
          </select>
        </div>

        {state.link.lastCommitSha && (
          <div className="flex items-center justify-between text-[10px] text-content-muted">
            <span>HEAD: {state.link.lastCommitSha.slice(0, 7)}</span>
            <Badge variant={state.connectionActive ? 'success' : 'warning'}>
              {state.connectionActive ? 'OAuth Active' : 'Reconnect Needed'}
            </Badge>
          </div>
        )}
      </div>

      {!state.connectionActive && (
        <div
          role="alert"
          className="rounded-md border border-status-warning/40 bg-status-warning/10 p-2 text-[11px] text-status-warning"
        >
          Your GitHub OAuth token is missing or revoked. Reconnect in Dashboard &gt; Settings to push commits.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-1.5 rounded-md border border-status-error/40 bg-status-error/10 p-2 text-[11px] text-status-error"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {lastPush && (
        <div className="rounded-md border border-status-success/40 bg-status-success/10 p-2 text-[11px] text-status-success">
          <div className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              Pushed {lastPush.shortSha} to {lastPush.branch}
            </span>
          </div>
          {lastPush.htmlUrl && (
            <a
              href={lastPush.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 underline"
            >
              <span>View Commit</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {/* Commit & Push Box */}
      <div className="space-y-2 rounded-md border border-border-subtle bg-canvas p-2.5">
        <p className="text-[11px] font-medium text-content-primary">
          Changes &amp; Files ({selectedFileIds.size}/{repoFiles.length})
        </p>

        <div className="max-h-32 space-y-1 overflow-y-auto">
          {repoFiles.map(({ file, path, modified }) => (
            <label
              key={file.id}
              className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-surface"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={selectedFileIds.has(file.id)}
                  onChange={() => handleToggleFile(file.id)}
                />
                <span className="truncate font-mono text-[11px] text-content-secondary">
                  {path}
                </span>
              </span>
              {modified && (
                <Badge variant="warning" className="text-[9px]">
                  M
                </Badge>
              )}
            </label>
          ))}
        </div>

        <textarea
          rows={2}
          value={commitMessage}
          disabled={!canEdit || pushing}
          onChange={(e) => setCommitMessage(e.target.value)}
          placeholder="Commit message (e.g. feat: refine algorithm)"
          aria-label="Commit message"
          className="w-full rounded border border-border-subtle bg-surface p-2 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none disabled:opacity-60"
        />

        <Button
          size="sm"
          className="w-full"
          disabled={!canEdit || !state.connectionActive || pushing}
          loading={pushing}
          leftIcon={<UploadCloud className="h-3.5 w-3.5" />}
          onClick={() => void handleCommitAndPush()}
        >
          Commit &amp; Push
        </Button>
      </div>

      {/* Commit History */}
      <div className="space-y-1.5">
        <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
          Commit History ({state.commits.length})
        </p>
        {state.commits.length === 0 ? (
          <p className="text-[11px] text-content-muted">No commits loaded.</p>
        ) : (
          <div className="space-y-1.5">
            {state.commits.map((commit) => (
              <div
                key={commit.sha}
                className="rounded-md border border-border-subtle bg-canvas p-2 text-[11px]"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-accent-primary">
                    <GitCommit className="h-3 w-3" />
                    {commit.shortSha}
                  </span>
                  {commit.htmlUrl && (
                    <a
                      href={commit.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-content-muted hover:text-content-primary"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 font-medium text-content-primary">
                  {commit.message}
                </p>
                <p className="mt-0.5 text-[10px] text-content-muted">
                  {commit.authorName}
                  {commit.authoredAt ? ` · ${new Date(commit.authoredAt).toLocaleDateString()}` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
