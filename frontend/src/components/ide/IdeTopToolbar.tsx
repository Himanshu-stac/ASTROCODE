import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Code2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pencil,
  Play,
  Share2,
  Shield,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ActiveCollaborator, CrdtConnectionStatus, ProjectSummary } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface IdeTopToolbarProps {
  project: ProjectSummary;
  memberCount: number;
  connectionStatus: CrdtConnectionStatus;
  crdtSynced: boolean;
  activeCollaborators: ActiveCollaborator[];
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleBottom: () => void;
  onOpenCollaborators: () => void;
  onRunCode: () => void;
  executing?: boolean;
  onRenameProject: () => void;
  onDeleteProject: () => void;
}

export function IdeTopToolbar({
  project,
  memberCount,
  connectionStatus,
  crdtSynced,
  activeCollaborators,
  leftOpen,
  rightOpen,
  bottomOpen,
  onToggleLeft,
  onToggleRight,
  onToggleBottom,
  onOpenCollaborators,
  onRunCode,
  executing = false,
  onRenameProject,
  onDeleteProject,
}: IdeTopToolbarProps) {
  const [copiedShare, setCopiedShare] = useState(false);
  const isOwner = project.currentUserRole === 'OWNER';

  const handleShare = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
    } catch {
      // Clipboard API may be unavailable in non-HTTPS or test environments
    }
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 2000);
  };

  const remoteCount = activeCollaborators.filter((c) => !c.isSelf).length;

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface px-3">
      {/* Left: ASTROCODE logo + Project Name + CRDT Room Status */}
      <div className="flex min-w-0 items-center gap-2.5">
        <Link
          to="/dashboard"
          title="Back to ASTROCODE Dashboard"
          className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-panel"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-accent-primary/40 bg-accent-primary/15 text-accent-primary">
            <Code2 className="h-4 w-4" />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-content-primary sm:inline">
            ASTROCODE
          </span>
        </Link>

        <span className="text-border-strong">/</span>

        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-xs font-semibold text-content-primary sm:text-sm">
            {project.name}
          </h1>
          <Badge variant="default" className="hidden font-mono uppercase md:inline-flex">
            {project.defaultLanguage}
          </Badge>
          <Badge
            variant={
              isOwner
                ? 'accent'
                : project.currentUserRole === 'EDITOR'
                  ? 'cyan'
                  : 'default'
            }
          >
            <Shield className="h-3 w-3" />
            {project.currentUserRole}
          </Badge>
          <Badge
            variant={
              connectionStatus === 'connected' && crdtSynced
                ? 'success'
                : connectionStatus === 'connecting'
                  ? 'warning'
                  : 'error'
            }
            className="hidden lg:inline-flex"
          >
            {connectionStatus === 'connected' ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            {connectionStatus === 'connected' && crdtSynced
              ? `Live CRDT${remoteCount > 0 ? ` (${remoteCount + 1} active)` : ''}`
              : connectionStatus === 'connecting'
                ? 'Syncing...'
                : 'Offline'}
          </Badge>
        </div>
      </div>

      {/* Right: Active Avatars, Layout Toggles, Collaborators, Run, Share, Owner Actions */}
      <div className="flex shrink-0 items-center gap-1.5">
        {activeCollaborators.length > 0 && (
          <div
            aria-label="Online collaborators"
            className="hidden items-center -space-x-1.5 pr-1 xl:flex"
          >
            {activeCollaborators.slice(0, 5).map((collab) => (
              <span
                key={collab.clientId}
                title={`${collab.name}${collab.isSelf ? ' (You)' : ''} · ${collab.role}`}
                style={{ backgroundColor: collab.color }}
                className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface text-[10px] font-bold text-canvas"
              >
                {collab.name.slice(0, 2).toUpperCase()}
              </span>
            ))}
          </div>
        )}

        <div className="hidden items-center gap-0.5 rounded-md border border-border-subtle bg-canvas p-0.5 sm:flex">
          <button
            type="button"
            onClick={onToggleLeft}
            title="Toggle left sidebar (Ctrl+B)"
            aria-label="Toggle left sidebar"
            className={`rounded p-1 transition-colors ${
              leftOpen ? 'bg-panel text-accent-primary' : 'text-content-muted hover:text-content-primary'
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleBottom}
            title="Toggle bottom panel (Ctrl+`)"
            aria-label="Toggle bottom panel"
            className={`rounded p-1 transition-colors ${
              bottomOpen ? 'bg-panel text-accent-primary' : 'text-content-muted hover:text-content-primary'
            }`}
          >
            <PanelBottom className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleRight}
            title="Toggle right sidebar"
            aria-label="Toggle right sidebar"
            className={`rounded p-1 transition-colors ${
              rightOpen ? 'bg-panel text-accent-primary' : 'text-content-muted hover:text-content-primary'
            }`}
          >
            <PanelRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Users className="h-3.5 w-3.5" />}
          onClick={onOpenCollaborators}
        >
          <span className="hidden md:inline">Collaborators</span> ({memberCount})
        </Button>

        <Button
          variant="primary"
          size="sm"
          loading={executing}
          leftIcon={<Play className="h-3.5 w-3.5" />}
          onClick={onRunCode}
        >
          {executing ? 'Running...' : 'Run'}
        </Button>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={
            copiedShare ? (
              <Check className="h-3.5 w-3.5 text-status-success" />
            ) : (
              <Share2 className="h-3.5 w-3.5" />
            )
          }
          onClick={() => void handleShare()}
        >
          {copiedShare ? 'Copied' : 'Share'}
        </Button>

        {isOwner && (
          <div className="hidden items-center gap-1 border-l border-border-subtle pl-1.5 md:flex">
            <button
              type="button"
              onClick={onRenameProject}
              title="Rename project"
              aria-label="Rename project"
              className="rounded p-1.5 text-content-secondary hover:bg-panel hover:text-content-primary"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onDeleteProject}
              title="Delete project"
              aria-label="Delete project"
              className="rounded p-1.5 text-content-secondary hover:bg-status-error/15 hover:text-status-error"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
