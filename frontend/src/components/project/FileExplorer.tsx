import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FolderPlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { FileNodeType, ProjectFileNode } from '../../types/api';
import { FileIcon } from './FileIcon';

interface TreeNode extends ProjectFileNode {
  children: TreeNode[];
}

interface FileExplorerProps {
  files: ProjectFileNode[];
  selectedFileId: string | null;
  canEdit: boolean;
  onSelectFile: (fileId: string) => void;
  onCreateNode: (parentId: string | null, nodeType: FileNodeType, name: string) => Promise<void>;
  onRenameNode: (fileId: string, name: string) => Promise<void>;
  onDeleteNode: (node: ProjectFileNode) => Promise<void>;
}

function buildFileTree(files: ProjectFileNode[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  for (const file of files) {
    map.set(file.id, { ...file, children: [] });
  }

  const roots: TreeNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.nodeType !== b.nodeType) {
        return a.nodeType === 'FOLDER' ? -1 : 1;
      }
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    for (const child of nodes) {
      if (child.children.length > 0) {
        sortNodes(child.children);
      }
    }
  };

  sortNodes(roots);
  return roots;
}

export const FileExplorer = memo(function FileExplorer({
  files,
  selectedFileId,
  canEdit,
  onSelectFile,
  onCreateNode,
  onRenameNode,
  onDeleteNode,
}: FileExplorerProps) {
  const tree = useMemo(() => buildFileTree(files), [files]);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const file of files) {
      if (file.nodeType === 'FOLDER' && !file.parentId) {
        initial.add(file.id);
      }
    }
    return initial;
  });
  const [creatingState, setCreatingState] = useState<{
    parentId: string | null;
    nodeType: FileNodeType;
  } | null>(null);
  const [createName, setCreateName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Auto-expand top-level folders when files first load
  useEffect(() => {
    setExpandedIds((prev) => {
      if (prev.size > 0) return prev;
      const next = new Set<string>();
      for (const file of files) {
        if (file.nodeType === 'FOLDER' && !file.parentId) {
          next.add(file.id);
        }
      }
      return next;
    });
  }, [files]);

  const toggleFolder = (folderId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  const startCreate = (parentId: string | null, nodeType: FileNodeType) => {
    setActionError(null);
    setRenamingId(null);
    setCreatingState({ parentId, nodeType });
    setCreateName('');
    if (parentId) {
      setExpandedIds((prev) => new Set(prev).add(parentId));
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!creatingState || !createName.trim()) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await onCreateNode(creatingState.parentId, creatingState.nodeType, createName.trim());
      setCreatingState(null);
      setCreateName('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to create item');
    } finally {
      setSubmitting(false);
    }
  };

  const startRename = (node: ProjectFileNode) => {
    setActionError(null);
    setCreatingState(null);
    setRenamingId(node.id);
    setRenameValue(node.name);
  };

  const handleRenameSubmit = async (e: FormEvent, fileId: string) => {
    e.preventDefault();
    if (!renameValue.trim()) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await onRenameNode(fileId, renameValue.trim());
      setRenamingId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to rename item');
    } finally {
      setSubmitting(false);
    }
  };

  const renderInlineCreateInput = (depth: number) => {
    if (!creatingState) return null;
    return (
      <form
        onSubmit={handleCreateSubmit}
        style={{ paddingLeft: `${depth * 14 + 12}px` }}
        className="flex items-center gap-1.5 py-1 pr-2"
      >
        <FileIcon name="" nodeType={creatingState.nodeType} />
        <input
          autoFocus
          value={createName}
          onChange={(e) => setCreateName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setCreatingState(null);
              setActionError(null);
            }
          }}
          placeholder={
            creatingState.nodeType === 'FOLDER' ? 'folder-name' : 'filename.ext'
          }
          aria-label={
            creatingState.nodeType === 'FOLDER' ? 'New folder name' : 'New file name'
          }
          disabled={submitting}
          className="h-6 min-w-0 flex-1 rounded border border-accent-primary bg-canvas px-2 text-xs text-content-primary focus:outline-none"
        />
        <button
          type="submit"
          disabled={submitting || !createName.trim()}
          className="rounded bg-accent-primary px-2 py-0.5 text-[11px] font-medium text-content-primary hover:bg-accent-primaryHover disabled:opacity-50"
        >
          Add
        </button>
      </form>
    );
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const isFolder = node.nodeType === 'FOLDER';
    const isExpanded = expandedIds.has(node.id);
    const isSelected = !isFolder && selectedFileId === node.id;
    const isRenaming = renamingId === node.id;

    return (
      <div key={node.id}>
        <div
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className={`group flex items-center justify-between gap-1 rounded-md py-1 pr-2 text-xs transition-colors ${
            isSelected
              ? 'bg-accent-primary/15 text-content-primary'
              : 'text-content-secondary hover:bg-panel hover:text-content-primary'
          }`}
        >
          {isRenaming ? (
            <form
              onSubmit={(e) => void handleRenameSubmit(e, node.id)}
              className="flex flex-1 items-center gap-1.5"
            >
              <FileIcon name={renameValue} nodeType={node.nodeType} expanded={isExpanded} />
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setRenamingId(null);
                    setActionError(null);
                  }
                }}
                aria-label={`Rename input for ${node.name}`}
                disabled={submitting}
                className="h-6 min-w-0 flex-1 rounded border border-accent-primary bg-canvas px-2 text-xs text-content-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting || !renameValue.trim()}
                className="rounded bg-accent-primary px-2 py-0.5 text-[11px] font-medium text-content-primary"
              >
                Save
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={() => (isFolder ? toggleFolder(node.id) : onSelectFile(node.id))}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                {isFolder ? (
                  isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-content-muted" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-content-muted" />
                  )
                ) : (
                  <span className="w-3.5 shrink-0" />
                )}
                <FileIcon
                  name={node.name}
                  nodeType={node.nodeType}
                  language={node.language}
                  expanded={isExpanded}
                />
                <span className="truncate font-mono text-[12px]">{node.name}</span>
              </button>

              {canEdit && (
                <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                  {isFolder && (
                    <>
                      <button
                        type="button"
                        onClick={() => startCreate(node.id, 'FILE')}
                        title={`New file in ${node.name}`}
                        aria-label={`New file in ${node.name}`}
                        className="rounded p-1 text-content-muted hover:bg-canvas hover:text-content-primary"
                      >
                        <FilePlus2 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startCreate(node.id, 'FOLDER')}
                        title={`New folder in ${node.name}`}
                        aria-label={`New folder in ${node.name}`}
                        className="rounded p-1 text-content-muted hover:bg-canvas hover:text-content-primary"
                      >
                        <FolderPlus className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => startRename(node)}
                    title={`Rename ${node.name}`}
                    aria-label={`Rename ${node.name}`}
                    className="rounded p-1 text-content-muted hover:bg-canvas hover:text-content-primary"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteNode(node)}
                    title={`Delete ${node.name}`}
                    aria-label={`Delete ${node.name}`}
                    className="rounded p-1 text-content-muted hover:bg-status-error/15 hover:text-status-error"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {isFolder && isExpanded && (
          <div>
            {creatingState?.parentId === node.id && renderInlineCreateInput(depth + 1)}
            {node.children.map((child) => renderNode(child, depth + 1))}
            {node.children.length === 0 && creatingState?.parentId !== node.id && (
              <div
                style={{ paddingLeft: `${(depth + 1) * 14 + 26}px` }}
                className="py-0.5 text-[11px] italic text-content-muted"
              >
                Empty folder
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col border-r border-border-subtle bg-surface">
      <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
          Explorer
        </span>
        {canEdit && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => startCreate(null, 'FILE')}
              title="New root file"
              aria-label="New root file"
              className="rounded p-1 text-content-secondary hover:bg-panel hover:text-content-primary"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => startCreate(null, 'FOLDER')}
              title="New root folder"
              aria-label="New root folder"
              className="rounded p-1 text-content-secondary hover:bg-panel hover:text-content-primary"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {actionError && (
        <div
          role="alert"
          className="mx-2 mt-2 rounded border border-status-error/40 bg-status-error/10 px-2.5 py-1.5 text-[11px] text-status-error"
        >
          {actionError}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {creatingState?.parentId === null && renderInlineCreateInput(0)}
        {tree.length === 0 && !creatingState ? (
          <div className="px-3 py-6 text-center text-xs text-content-muted">
            No files yet.
          </div>
        ) : (
          tree.map((node) => renderNode(node, 0))
        )}
      </div>
    </div>
  );
});
