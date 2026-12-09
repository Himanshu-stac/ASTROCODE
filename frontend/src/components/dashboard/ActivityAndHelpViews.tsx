import { Briefcase, Clock, Code2, Keyboard, Radio, Shield } from 'lucide-react';
import type {
  InterviewSummaryListItem,
  ProjectSummary,
  RoomSummary,
} from '../../types/api';

interface ActivityFeedProps {
  projects: ProjectSummary[];
  rooms: RoomSummary[];
  interviews: InterviewSummaryListItem[];
  onOpenProject: (id: string) => void;
  onOpenRoom: (id: string) => void;
  onOpenInterview: (id: string) => void;
}

interface FeedItem {
  id: string;
  kind: 'project' | 'room' | 'interview';
  title: string;
  subtitle: string;
  timestamp: string;
  onOpen: () => void;
}

export function ActivityFeedView({
  projects,
  rooms,
  interviews,
  onOpenProject,
  onOpenRoom,
  onOpenInterview,
}: ActivityFeedProps) {
  const items: FeedItem[] = [
    ...projects.map((p) => ({
      id: `p-${p.id}`,
      kind: 'project' as const,
      title: p.name,
      subtitle: `Project workspace · ${p.defaultLanguage.toUpperCase()} · ${p.currentUserRole}`,
      timestamp: p.lastOpenedAt || p.updatedAt,
      onOpen: () => onOpenProject(p.id),
    })),
    ...rooms.map((r) => ({
      id: `r-${r.id}`,
      kind: 'room' as const,
      title: r.name,
      subtitle: `Coding room (${r.roomCode}) · ${r.status}`,
      timestamp: r.updatedAt || r.createdAt,
      onOpen: () => onOpenRoom(r.id),
    })),
    ...interviews.map((i) => ({
      id: `i-${i.id}`,
      kind: 'interview' as const,
      title: i.title,
      subtitle: `Interview · ${i.problemTitle} · ${i.status}`,
      timestamp: i.endedAt || i.createdAt,
      onOpen: () => onOpenInterview(i.id),
    })),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  if (items.length === 0) {
    return (
      <div className="rounded-panel border border-border-subtle bg-surface p-10 text-center">
        <Clock className="mx-auto h-7 w-7 text-content-muted" />
        <p className="mt-3 text-sm font-medium text-content-primary">No recent activity</p>
        <p className="mt-1 text-xs text-content-secondary">
          Activity appears automatically as you open projects, join coding rooms, or host interviews.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-panel border border-border-subtle bg-surface divide-y divide-border-subtle">
      {items.slice(0, 25).map((item) => {
        const Icon =
          item.kind === 'project' ? Code2 : item.kind === 'room' ? Radio : Briefcase;
        return (
          <button
            key={item.id}
            type="button"
            onClick={item.onOpen}
            className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-panel/60"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-canvas text-accent-primary">
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-content-primary">{item.title}</p>
                <p className="truncate text-[11px] text-content-secondary">{item.subtitle}</p>
              </div>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-content-muted">
              {new Date(item.timestamp).toLocaleDateString()}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + S', action: 'Save active file & sync snapshot' },
  { keys: 'Ctrl / Cmd + F', action: 'Find in active file' },
  { keys: 'Ctrl / Cmd + H', action: 'Find & replace in active file' },
  { keys: 'Shift + Alt + F', action: 'Format code document' },
  { keys: 'Ctrl / Cmd + B', action: 'Toggle left workspace sidebar' },
  { keys: 'Ctrl / Cmd + `', action: 'Toggle terminal & output drawer' },
];

export function HelpReferenceView() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="rounded-panel border border-border-subtle bg-surface p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-content-primary">
          <Keyboard className="h-4 w-4 text-accent-primary" />
          Editor Keyboard Shortcuts
        </div>
        <p className="mt-1 text-xs text-content-secondary">
          Available across project workspaces, coding rooms, and interviews.
        </p>
        <div className="mt-4 divide-y divide-border-subtle text-xs">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between py-2.5">
              <span className="text-content-secondary">{s.action}</span>
              <kbd className="rounded border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] text-content-primary">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-panel border border-border-subtle bg-surface p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-content-primary">
          <Shield className="h-4 w-4 text-accent-primary" />
          Workspace Roles &amp; Permissions
        </div>
        <div className="mt-4 space-y-3 text-xs leading-relaxed text-content-secondary">
          <div>
            <p className="font-medium text-content-primary">Projects &amp; Coding Rooms</p>
            <p>
              Owners manage collaborators and settings. Editors edit files and run code. Viewers
              have read-only inspection access.
            </p>
          </div>
          <div>
            <p className="font-medium text-content-primary">Technical Interviews</p>
            <p>
              Interviewers control session timers, lifecycle state, hidden test cases, private
              notes, and rubric scoring. Candidates see only permitted languages, public tests, and
              shared chat.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
