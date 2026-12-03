import { Link } from 'react-router-dom';
import { Activity, Blocks, Code, Cpu, FolderGit2, Layers, User } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export type WorkspaceSection = 'diagnostics' | 'editor' | 'design-system';

interface SidebarProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
}

const navItems: Array<{ id: WorkspaceSection; label: string; icon: typeof Activity }> = [
  { id: 'diagnostics', label: 'System Diagnostics', icon: Activity },
  { id: 'editor', label: 'Monaco Sandbox', icon: Code },
  { id: 'design-system', label: 'Design System', icon: Layers },
];

const upcomingModules = [
  { label: 'Yjs Collaboration', phase: 'Active', icon: Blocks },
  { label: 'OnlineCompiler.io Engine', phase: 'Active', icon: Cpu },
];

export function Sidebar({ activeSection, onSelectSection }: SidebarProps) {
  const { sidebarCollapsed } = useAppStore();

  if (sidebarCollapsed) {
    return (
      <aside className="flex w-14 flex-col items-center border-r border-border-subtle bg-surface py-3 gap-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              title={item.label}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                active
                  ? 'bg-accent-primary/15 text-accent-primary border border-accent-primary/30'
                  : 'text-content-secondary hover:bg-panel hover:text-content-primary'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
        <Link
          to="/profile"
          title="Developer Profile"
          className="flex h-9 w-9 items-center justify-center rounded-md text-content-secondary hover:bg-panel hover:text-content-primary"
        >
          <User className="h-4 w-4" />
        </Link>
      </aside>
    );
  }

  return (
    <aside className="flex w-60 flex-col justify-between border-r border-border-subtle bg-surface p-3">
      <div className="space-y-6">
        <div>
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
            Workspace Environment
          </p>
          <div className="mt-2 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'bg-accent-primary/15 text-content-primary border border-accent-primary/30'
                      : 'text-content-secondary hover:bg-panel hover:text-content-primary border border-transparent'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-accent-primary' : 'text-content-muted'}`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <Link
              to="/dashboard"
              className="flex w-full items-center gap-2.5 rounded-md border border-transparent px-2.5 py-2 text-left text-xs font-medium text-content-secondary transition-colors hover:bg-panel hover:text-content-primary"
            >
              <FolderGit2 className="h-4 w-4 text-content-muted" />
              <span>Projects Dashboard</span>
            </Link>
            <Link
              to="/profile"
              className="flex w-full items-center gap-2.5 rounded-md border border-transparent px-2.5 py-2 text-left text-xs font-medium text-content-secondary transition-colors hover:bg-panel hover:text-content-primary"
            >
              <User className="h-4 w-4 text-content-muted" />
              <span>Account & Profile</span>
            </Link>
          </div>
        </div>

        <div>
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
            Upcoming Modules
          </p>
          <div className="mt-2 space-y-1">
            {upcomingModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.label}
                  className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-content-muted"
                >
                  <div className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5" />
                    <span>{mod.label}</span>
                  </div>
                  <span className="font-mono text-[10px] text-content-muted">{mod.phase}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rounded-md border border-border-subtle bg-canvas p-3">
        <p className="text-xs font-medium text-content-primary">ASTROCODE</p>
        <p className="mt-1 text-[11px] leading-relaxed text-content-secondary">
          CHILL, PILL and CODE — Collaborative IDE, AI assistant, GitHub sync & OnlineCompiler.io execution.
        </p>
      </div>
    </aside>
  );
}
