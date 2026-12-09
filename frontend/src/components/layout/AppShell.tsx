import type { ReactNode } from 'react';
import { Navbar } from './Navbar';
import { Sidebar, type WorkspaceSection } from './Sidebar';

interface AppShellProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  children: ReactNode;
}

export function AppShell({ activeSection, onSelectSection, children }: AppShellProps) {
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-content-primary">
      <Navbar showSidebarToggle />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar activeSection={activeSection} onSelectSection={onSelectSection} />
        <main className="flex-1 overflow-y-auto bg-canvas p-6">{children}</main>
      </div>
    </div>
  );
}
