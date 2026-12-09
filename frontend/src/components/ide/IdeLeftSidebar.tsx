import { lazy, Suspense, useMemo, useState } from 'react';
import { Files, FolderTree, GitBranch, History, Search } from 'lucide-react';
import { buildFilePath } from '../../lib/codeUtils';
import type { FileNodeType, ProjectFileNode } from '../../types/api';
import { FileExplorer } from '../project/FileExplorer';
import { FileIcon } from '../project/FileIcon';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { PanelLoader } from '../ui/PageLoader';

const SourceControlPanel = lazy(() =>
  import('../github/SourceControlPanel').then((m) => ({
    default: m.SourceControlPanel,
  })),
);
const VersionHistoryPanel = lazy(() =>
  import('../version/VersionHistoryPanel').then((m) => ({
    default: m.VersionHistoryPanel,
  })),
);

export type LeftSidebarTab = 'explorer' | 'search' | 'files' | 'git' | 'versions';

interface IdeLeftSidebarProps {
  activeTab: LeftSidebarTab;
  onTabChange: (tab: LeftSidebarTab) => void;
  projectId?: string;
  files: ProjectFileNode[];
  draftContents: Record<string, string>;
  versionRefreshKey?: number;
  onVersionRestored?: (versionNumber: number) => void | Promise<void>;
  selectedFileId: string | null;
  canEdit: boolean;
  onSelectFile: (fileId: string, line?: number) => void;
  onCreateNode: (parentId: string | null, nodeType: FileNodeType, name: string) => Promise<void>;
  onRenameNode: (fileId: string, name: string) => Promise<void>;
  onDeleteNode: (node: ProjectFileNode) => Promise<void>;
  onLogEvent?: (level: 'info' | 'success' | 'error', message: string) => void;
}

export function IdeLeftSidebar({
  activeTab,
  onTabChange,
  projectId,
  files,
  draftContents,
  versionRefreshKey,
  onVersionRestored,
  selectedFileId,
  canEdit,
  onSelectFile,
  onCreateNode,
  onRenameNode,
  onDeleteNode,
  onLogEvent,
}: IdeLeftSidebarProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const filesById = useMemo(() => {
    const map = new Map<string, ProjectFileNode>();
    for (const f of files) map.set(f.id, f);
    return map;
  }, [files]);

  const onlyFiles = useMemo(
    () =>
      files
        .filter((f) => f.nodeType === 'FILE')
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [files],
  );

  const searchResults = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return [];
    const results: Array<{
      file: ProjectFileNode;
      path: string;
      matches: Array<{ line: number; text: string }>;
    }> = [];

    for (const file of onlyFiles) {
      const content = draftContents[file.id] ?? file.content;
      const lines = content.split('\n');
      const lineMatches: Array<{ line: number; text: string }> = [];
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].toLowerCase().includes(query)) {
          lineMatches.push({ line: i + 1, text: lines[i].trim() });
          if (lineMatches.length >= 5) break;
        }
      }
      const nameMatch = file.name.toLowerCase().includes(query);
      if (nameMatch || lineMatches.length > 0) {
        results.push({
          file,
          path: buildFilePath(file, filesById),
          matches: lineMatches,
        });
      }
    }
    return results;
  }, [searchTerm, onlyFiles, draftContents, filesById]);

  return (
    <aside
      aria-label="IDE Left Sidebar"
      className="flex h-full flex-col border-r border-border-subtle bg-surface"
    >
      {/* Mode Switcher */}
      <div className="flex border-b border-border-subtle bg-canvas p-1">
        {(
          [
            { id: 'explorer', label: 'Explorer', icon: FolderTree },
            { id: 'search', label: 'Search', icon: Search },
            { id: 'files', label: 'Files', icon: Files },
            { id: 'git', label: 'Git', icon: GitBranch },
            { id: 'versions', label: 'History', icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded px-1 py-1 text-[10px] font-medium transition-colors ${
                active
                  ? 'bg-panel text-content-primary'
                  : 'text-content-secondary hover:text-content-primary'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-accent-primary' : ''}`} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-hidden">
        {activeTab === 'explorer' && (
          <FileExplorer
            files={files}
            selectedFileId={selectedFileId}
            canEdit={canEdit}
            onSelectFile={(id) => onSelectFile(id)}
            onCreateNode={onCreateNode}
            onRenameNode={onRenameNode}
            onDeleteNode={onDeleteNode}
          />
        )}

        {activeTab === 'search' && (
          <div className="flex h-full flex-col p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-content-muted" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search files & code..."
                aria-label="Search in project files"
                className="h-8 w-full rounded-md border border-border-subtle bg-canvas pl-8 pr-2.5 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
              />
            </div>

            <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto">
              {!searchTerm.trim() ? (
                <p className="px-1 text-[11px] text-content-muted">
                  Type to search across {onlyFiles.length} project file(s).
                </p>
              ) : searchResults.length === 0 ? (
                <p className="px-1 text-[11px] text-content-muted">
                  No matches for &quot;{searchTerm.trim()}&quot;.
                </p>
              ) : (
                searchResults.map(({ file, path, matches }) => (
                  <div
                    key={file.id}
                    className="rounded-md border border-border-subtle bg-canvas p-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectFile(file.id, matches[0]?.line)}
                      className="flex w-full items-center gap-1.5 text-left hover:text-accent-primary"
                    >
                      <FileIcon name={file.name} nodeType="FILE" language={file.language} />
                      <span className="truncate font-mono text-[11px] font-medium text-content-primary">
                        {path}
                      </span>
                    </button>
                    {matches.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        {matches.map((m) => (
                          <button
                            key={`${file.id}-${m.line}`}
                            type="button"
                            onClick={() => onSelectFile(file.id, m.line)}
                            className="flex w-full items-baseline gap-2 rounded px-1.5 py-0.5 text-left font-mono text-[11px] text-content-secondary hover:bg-panel hover:text-content-primary"
                          >
                            <span className="shrink-0 text-content-muted">:{m.line}</span>
                            <span className="truncate">{m.text}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'files' && (
          <div className="h-full overflow-y-auto p-2 space-y-1">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
              Project Files ({onlyFiles.length})
            </p>
            {onlyFiles.map((file) => {
              const active = selectedFileId === file.id;
              const path = buildFilePath(file, filesById);
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => onSelectFile(file.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                    active
                      ? 'bg-accent-primary/15 text-content-primary'
                      : 'text-content-secondary hover:bg-panel hover:text-content-primary'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileIcon name={file.name} nodeType="FILE" language={file.language} />
                    <span className="truncate font-mono text-[11px]">{path}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] uppercase text-content-muted">
                    {file.language || 'txt'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'git' && projectId && (
          <ErrorBoundary compact fallbackTitle="Git panel failed to load">
            <Suspense fallback={<PanelLoader label="Loading Git panel..." />}>
              <SourceControlPanel
                projectId={projectId}
                files={files}
                draftContents={draftContents}
                canEdit={canEdit}
                onLogEvent={onLogEvent}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'versions' && (
          <ErrorBoundary compact fallbackTitle="Version history failed to load">
            <Suspense fallback={<PanelLoader label="Loading version history..." />}>
              <VersionHistoryPanel
                projectId={projectId ?? null}
                canEdit={canEdit}
                refreshKey={versionRefreshKey}
                onVersionRestored={onVersionRestored}
                onLogEvent={onLogEvent ? (msg) => onLogEvent('info', msg) : undefined}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </aside>
  );
}
