import type { ReactNode } from 'react';
import { Navbar } from './Navbar';
import { Sidebar, type WorkspaceSection } from './Sidebar';
import { useAppStore } from '../../store/useAppStore';

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  children: ReactNode;
}

export function AppShell({ activeSection, onSelectSection, children }: AppShellProps) {
  const { health } = useAppStore();

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-content-primary">
      <Navbar showSidebarToggle />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar activeSection={activeSection} onSelectSection={onSelectSection} />
        <main className="flex-1 overflow-y-auto bg-canvas p-6">{children}</main>
      </div>

      <footer className="flex h-7 items-center justify-between border-t border-border-subtle bg-surface px-4 font-mono text-[11px] text-content-muted">
        <div className="flex items-center gap-4">
          <span>ASTROCODE — CHILL, PILL and CODE</span>
          <span>Backend: {health?.service ?? 'astrocode-backend'}</span>
        </div>
        <div className="flex items-center gap-4">
          <span>PostgreSQL: {health?.database ?? 'UNKNOWN'}</span>
          <span>UTF-8</span>
        </div>
      </footer>
    </div>
  );
}
