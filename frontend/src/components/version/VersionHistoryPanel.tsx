import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileDiff as FileDiffIcon,
  GitCompare,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {
  compareProjectVersions,
  createProjectVersion,
  extractApiError,
  fetchProjectVersions,
  restoreProjectVersion,
} from '../../lib/api';
import type {
  FileChangeType,
  SnapshotType,
  VersionComparison,
  VersionSummary,
} from '../../types/api';

const VersionDiffModal = lazy(() =>
  import('./VersionDiffModal').then((m) => ({
    default: m.VersionDiffModal,
  })),
);

interface VersionHistoryPanelProps {
  projectId: string | null;
  canEdit: boolean;
  refreshKey?: number;
  onVersionRestored?: (versionNumber: number) => void | Promise<void>;
  onLogEvent?: (message: string) => void;
}

function snapshotTypeLabel(type: SnapshotType): string {
  switch (type) {
    case 'MANUAL':
      return 'Checkpoint';
    case 'AUTO_CHECKPOINT':
      return 'Auto';
    case 'PRE_RESTORE':
      return 'Pre-Restore';
    case 'RESTORE':
      return 'Restored';
    default:
      return type;
  }
}

function snapshotBadgeClass(type: SnapshotType): string {
  switch (type) {
    case 'RESTORE':
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
    case 'PRE_RESTORE':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'AUTO_CHECKPOINT':
      return 'bg-slate-700/60 text-slate-300 border-slate-600/50';
    default:
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  }
}

function fileChangeClass(changeType: FileChangeType): string {
  switch (changeType) {
    case 'ADDED':
      return 'text-emerald-400';
    case 'DELETED':
      return 'text-rose-400';
    default:
      return 'text-amber-300';
  }
}

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function VersionHistoryPanel({
  projectId,
  canEdit,
  refreshKey = 0,
  onVersionRestored,
  onLogEvent,
}: VersionHistoryPanelProps) {
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [comparison, setComparison] = useState<VersionComparison | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadVersions = useCallback(async () => {
    if (!projectId) {
      setVersions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchProjectVersions(projectId);
      setVersions(list);
      if (list.length > 0) {
        setExpandedId((prev) => prev ?? list[0].id);
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadVersions();
  }, [loadVersions, refreshKey]);

  const orderedSelectedPair = useMemo(() => {
    if (selectedIds.length !== 2) {
      return null;
    }
    const first = versions.find((v) => v.id === selectedIds[0]);
    const second = versions.find((v) => v.id === selectedIds[1]);
    if (!first || !second) {
      return null;
    }
    return first.versionNumber <= second.versionNumber
      ? { base: first, target: second }
      : { base: second, target: first };
  }, [selectedIds, versions]);

  const handleToggleSelect = (versionId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(versionId)) {
        return prev.filter((id) => id !== versionId);
      }
      if (prev.length >= 2) {
        return [prev[1], versionId];
      }
      return [...prev, versionId];
    });
  };

  const handleCreateCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !canEdit || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await createProjectVersion(
        projectId,
        description.trim() || 'Manual checkpoint',
        false,
      );
      setDescription('');
      await loadVersions();
      setExpandedId(res.version.id);
      setStatusMessage(
        res.created
          ? `Saved checkpoint v${res.version.versionNumber}.`
          : `No changes since v${res.version.versionNumber}.`,
      );
      onLogEvent?.(
        res.created
          ? `Version checkpoint v${res.version.versionNumber} saved (${res.version.description}).`
          : `Version checkpoint skipped (workspace matches v${res.version.versionNumber}).`,
      );
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleCompareSelected = async () => {
    if (!projectId || !orderedSelectedPair || comparing) {
      return;
    }
    setComparing(true);
    setError(null);
    try {
      const diff = await compareProjectVersions(
        projectId,
        orderedSelectedPair.base.id,
        orderedSelectedPair.target.id,
      );
      setComparison(diff);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setComparing(false);
    }
  };

  const handleCompareVsLive = async (version: VersionSummary) => {
    if (!projectId || comparing) {
      return;
    }
    setComparing(true);
    setError(null);
    try {
      const diff = await compareProjectVersions(projectId, version.id);
      setComparison(diff);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setComparing(false);
    }
  };

  const handleRestore = async (version: VersionSummary) => {
    if (!projectId || !canEdit || restoringId) {
      return;
    }
    setRestoringId(version.id);
    setError(null);
    setStatusMessage(null);
    try {
      const result = await restoreProjectVersion(projectId, version.id);
      setStatusMessage(
        `Restored workspace to v${result.restoredToVersionNumber} (recorded as v${result.restoreSnapshot.versionNumber}).`,
      );
      onLogEvent?.(
        `Restored project to v${result.restoredToVersionNumber} (${result.restoredFilesCount} restored, ${result.deletedFilesCount} removed).`,
      );
      await loadVersions();
      await onVersionRestored?.(result.restoredToVersionNumber);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setRestoringId(null);
    }
  };

  if (!projectId) {
    return (
      <div className="p-4 text-xs text-slate-400">
        Open a project or coding room to inspect version history.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-950/40 text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Version History
          </span>
        </div>
        <button
          type="button"
          onClick={() => void loadVersions()}
          disabled={loading}
          title="Refresh versions"
          aria-label="Refresh versions"
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {canEdit ? (
        <form onSubmit={handleCreateCheckpoint} className="border-b border-slate-800/80 p-3">
          <label htmlFor="checkpoint-description" className="sr-only">
            Snapshot description
          </label>
          <input
            id="checkpoint-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Checkpoint description (e.g. Fixed auth flow)"
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {saving ? 'Saving Checkpoint...' : 'Create Snapshot'}
          </button>
        </form>
      ) : (
        <div className="border-b border-slate-800/80 bg-slate-900/60 px-3 py-2 text-[11px] text-slate-400">
          Read-only access: only project owners and editors can create or restore snapshots.
        </div>
      )}

      {orderedSelectedPair && (
        <div className="flex items-center justify-between border-b border-indigo-500/30 bg-indigo-950/30 px-3 py-2 text-xs">
          <span className="text-indigo-200">
            v{orderedSelectedPair.base.versionNumber} &harr; v
            {orderedSelectedPair.target.versionNumber}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCompareSelected()}
              disabled={comparing}
              className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <GitCompare className="h-3 w-3" />
              Compare Selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded px-1.5 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="mx-3 mt-2 flex items-start gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-2 text-[11px] text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mx-3 mt-2 rounded-md border border-rose-500/40 bg-rose-950/50 px-2.5 py-2 text-[11px] text-rose-200"
        >
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 py-3">
        {loading && versions.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">Loading version timeline...</div>
        ) : versions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
            No version snapshots recorded yet. Create your first checkpoint above.
          </div>
        ) : (
          <ol className="relative space-y-3 border-l border-slate-800 pl-4">
            {versions.map((version) => {
              const isSelected = selectedIds.includes(version.id);
              const isExpanded = expandedId === version.id;
              return (
                <li key={version.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[21px] top-2.5 h-2.5 w-2.5 rounded-full border ${
                      isSelected
                        ? 'border-indigo-300 bg-indigo-500'
                        : 'border-slate-600 bg-slate-900'
                    }`}
                  />
                  <div
                    className={`rounded-lg border p-2.5 transition ${
                      isSelected
                        ? 'border-indigo-500/50 bg-indigo-950/20'
                        : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(version.id)}
                          aria-label={`Select version v${version.versionNumber} for comparison`}
                          className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-indigo-500"
                        />
                        <span className="font-mono text-xs font-semibold text-slate-100">
                          v{version.versionNumber}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${snapshotBadgeClass(
                            version.snapshotType,
                          )}`}
                        >
                          {snapshotTypeLabel(version.snapshotType)}
                        </span>
                        <span className="rounded border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {version.fullSnapshot ? 'Full' : 'Delta'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : version.id)}
                        className="shrink-0 whitespace-nowrap text-[11px] text-slate-400 hover:text-slate-200"
                      >
                        {isExpanded
                          ? 'Hide'
                          : `${version.changedFilesCount} ${version.changedFilesCount === 1 ? 'file' : 'files'}`}
                      </button>
                    </div>

                    <p className="mt-1.5 text-xs font-medium text-slate-200">
                      {version.description}
                    </p>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                      <span>@{version.contributorUsername}</span>
                      <span>&bull;</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatTimestamp(version.createdAt)}
                      </span>
                    </div>

                    {isExpanded && version.changedFiles.length > 0 && (
                      <ul className="mt-2 space-y-1 rounded border border-slate-800/90 bg-slate-950/70 p-2">
                        {version.changedFiles.map((file) => (
                          <li
                            key={`${version.id}-${file.filePath}`}
                            className="flex items-center justify-between gap-2 font-mono text-[11px]"
                          >
                            <span className="truncate text-slate-300" title={file.filePath}>
                              <span className={`mr-1.5 font-semibold ${fileChangeClass(file.changeType)}`}>
                                {file.changeType[0]}
                              </span>
                              {file.filePath}
                            </span>
                            <span className="shrink-0 text-[10px]">
                              <span className="text-emerald-400">+{file.additions}</span>{' '}
                              <span className="text-rose-400">-{file.deletions}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCompareVsLive(version)}
                        disabled={comparing}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                      >
                        <FileDiffIcon className="h-3 w-3" />
                        Compare vs Live
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleRestore(version)}
                          disabled={Boolean(restoringId)}
                          className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {restoringId === version.id ? 'Restoring...' : 'Restore'}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {comparison && (
        <Suspense fallback={null}>
          <VersionDiffModal comparison={comparison} onClose={() => setComparison(null)} />
        </Suspense>
      )}
    </div>
  );
}
