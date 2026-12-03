import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileCode2,
  FolderGit2,
  GitBranch,
  Loader2,
  Lock,
  Globe,
  Search,
  X,
} from 'lucide-react';
import {
  extractApiError,
  fetchGitHubBranches,
  fetchGitHubRepositories,
  fetchGitHubTree,
  importGitHubRepository,
  previewGitHubFile,
} from '../../lib/api';
import type {
  GitHubBranch,
  GitHubFilePreview,
  GitHubRepo,
  GitHubTreeEntry,
  ImportRepositoryResponse,
} from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface GitHubImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (result: ImportRepositoryResponse) => void;
}

export function GitHubImportModal({ open, onClose, onImported }: GitHubImportModalProps) {
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [search, setSearch] = useState('');
  const [loadingRepos, setLoadingRepos] = useState(false);

  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);
  const [branches, setBranches] = useState<GitHubBranch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [tree, setTree] = useState<GitHubTreeEntry[]>([]);
  const [loadingTree, setLoadingTree] = useState(false);

  const [preview, setPreview] = useState<GitHubFilePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [projectName, setProjectName] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingRepos(true);
    setError(null);
    void fetchGitHubRepositories(search)
      .then((list) => {
        if (!cancelled) setRepos(list);
      })
      .catch((err) => {
        if (!cancelled) setError(extractApiError(err).message);
      })
      .finally(() => {
        if (!cancelled) setLoadingRepos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, search]);

  const handleSelectRepo = async (repo: GitHubRepo) => {
    setSelectedRepo(repo);
    setProjectName(repo.name);
    setSelectedBranch(repo.defaultBranch);
    setPreview(null);
    setTree([]);
    setBranches([]);
    setError(null);
    setLoadingTree(true);
    try {
      const [branchList, treeEntries] = await Promise.all([
        fetchGitHubBranches(repo.owner, repo.name),
        fetchGitHubTree(repo.owner, repo.name, repo.defaultBranch),
      ]);
      setBranches(branchList);
      setTree(treeEntries.filter((e) => e.type === 'blob'));
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoadingTree(false);
    }
  };

  const handleBranchChange = async (branch: string) => {
    if (!selectedRepo) return;
    setSelectedBranch(branch);
    setPreview(null);
    setLoadingTree(true);
    setError(null);
    try {
      const treeEntries = await fetchGitHubTree(selectedRepo.owner, selectedRepo.name, branch);
      setTree(treeEntries.filter((e) => e.type === 'blob'));
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoadingTree(false);
    }
  };

  const handlePreviewFile = async (filePath: string) => {
    if (!selectedRepo) return;
    setLoadingPreview(true);
    setError(null);
    try {
      const data = await previewGitHubFile(
        selectedRepo.owner,
        selectedRepo.name,
        filePath,
        selectedBranch || selectedRepo.defaultBranch,
      );
      setPreview(data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleImport = async () => {
    if (!selectedRepo) return;
    setImporting(true);
    setError(null);
    try {
      const res = await importGitHubRepository({
        owner: selectedRepo.owner,
        repo: selectedRepo.name,
        branch: selectedBranch || selectedRepo.defaultBranch,
        projectName: projectName.trim() || selectedRepo.name,
        description: selectedRepo.description ?? undefined,
      });
      onImported(res);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setImporting(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import GitHub Repository"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <FolderGit2 className="h-5 w-5 text-accent-primary" />
            <div>
              <h2 className="text-sm font-semibold text-content-primary">
                Import Repository from GitHub
              </h2>
              <p className="text-[11px] text-content-secondary">
                Select a repository, inspect files &amp; branches, and load it into an ASTROCODE workspace.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="rounded-md p-1.5 text-content-muted hover:bg-panel hover:text-content-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-status-error/40 bg-status-error/10 px-5 py-2 text-xs text-status-error"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
          {/* Left: Repo List */}
          <div className="flex flex-col border-b border-border-subtle md:col-span-4 md:border-b-0 md:border-r">
            <div className="border-b border-border-subtle p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-content-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter repositories..."
                  aria-label="Search GitHub repositories"
                  className="h-8 w-full rounded-md border border-border-subtle bg-canvas pl-8 pr-2.5 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
              {loadingRepos && (
                <div className="flex items-center gap-2 p-2 text-xs text-content-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading repositories...
                </div>
              )}
              {!loadingRepos && repos.length === 0 && (
                <p className="p-2 text-xs text-content-muted">
                  No repositories found for this filter.
                </p>
              )}
              {repos.map((repo) => {
                const active = selectedRepo?.id === repo.id;
                return (
                  <button
                    key={repo.id}
                    type="button"
                    onClick={() => void handleSelectRepo(repo)}
                    className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-accent-primary bg-accent-primary/10'
                        : 'border-border-subtle bg-canvas hover:border-border-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-medium text-content-primary">
                        {repo.fullName}
                      </span>
                      {repo.isPrivate ? (
                        <Lock className="h-3 w-3 shrink-0 text-status-warning" />
                      ) : (
                        <Globe className="h-3 w-3 shrink-0 text-content-muted" />
                      )}
                    </div>
                    {repo.description && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-content-secondary">
                        {repo.description}
                      </p>
                    )}
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] text-content-muted">
                      <span>{repo.language || 'Code'}</span>
                      <span>•</span>
                      <span>{repo.defaultBranch}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Branch + File Browser + Preview */}
          <div className="flex flex-col overflow-hidden md:col-span-8">
            {!selectedRepo ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-content-muted">
                <FolderGit2 className="mb-2 h-8 w-8 text-content-muted/70" />
                <p>Select a repository on the left to inspect its files and branches.</p>
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="grid gap-3 border-b border-border-subtle bg-canvas p-3 sm:grid-cols-2">
                  <Input
                    label="ASTROCODE Project Name"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                  />
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-content-secondary">
                      Branch
                    </label>
                    <div className="flex items-center gap-1.5">
                      <GitBranch className="h-3.5 w-3.5 text-content-muted" />
                      <select
                        aria-label="Repository branch"
                        value={selectedBranch}
                        onChange={(e) => void handleBranchChange(e.target.value)}
                        className="h-9 flex-1 rounded-md border border-border-subtle bg-surface px-2.5 text-xs text-content-primary"
                      >
                        {branches.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid flex-1 grid-cols-1 overflow-hidden sm:grid-cols-2">
                  <div className="overflow-y-auto border-b border-border-subtle p-2.5 sm:border-b-0 sm:border-r">
                    <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-medium text-content-muted">
                      <span>Repository Files ({tree.length})</span>
                      {loadingTree && <Loader2 className="h-3 w-3 animate-spin" />}
                    </div>
                    <div className="space-y-0.5">
                      {tree.map((entry) => (
                        <button
                          key={entry.path}
                          type="button"
                          onClick={() => void handlePreviewFile(entry.path)}
                          className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left font-mono text-[11px] transition-colors ${
                            preview?.path === entry.path
                              ? 'bg-accent-primary/15 text-content-primary'
                              : 'text-content-secondary hover:bg-panel hover:text-content-primary'
                          }`}
                        >
                          <FileCode2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">{entry.path}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col overflow-hidden bg-canvas p-2.5">
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-content-muted">
                      <span className="truncate font-mono">
                        {preview ? preview.path : 'Click a file to preview'}
                      </span>
                      {preview && <Badge variant="default">{preview.language}</Badge>}
                    </div>
                    {loadingPreview ? (
                      <div className="flex flex-1 items-center justify-center text-xs text-content-muted">
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Loading file...
                      </div>
                    ) : preview ? (
                      <pre className="flex-1 overflow-auto rounded border border-border-subtle bg-surface p-2.5 font-mono text-[11px] text-content-secondary">
                        {preview.content}
                      </pre>
                    ) : (
                      <div className="flex flex-1 items-center justify-center text-[11px] text-content-muted">
                        Select any file in the repository tree to inspect its contents before importing.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border-subtle bg-canvas px-5 py-3">
          <span className="text-[11px] text-content-muted">
            {selectedRepo
              ? `Ready to import ${selectedRepo.fullName} (${selectedBranch || selectedRepo.defaultBranch})`
              : 'Pick a repository to import'}
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!selectedRepo || importing}
              loading={importing}
              onClick={() => void handleImport()}
            >
              Load into ASTROCODE
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
