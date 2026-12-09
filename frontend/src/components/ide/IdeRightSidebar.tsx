import { memo, useMemo } from 'react';
import { Bot, Shield, UserPlus, Users } from 'lucide-react';
import type { ActiveCollaborator, ProjectFileNode, ProjectMember } from '../../types/api';
import { AiAssistantPanel } from '../ai/AiAssistantPanel';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export type RightSidebarTab = 'ai' | 'collaborators';

interface IdeRightSidebarProps {
  activeTab: RightSidebarTab;
  onTabChange: (tab: RightSidebarTab) => void;
  projectId?: string;
  selectedFile: ProjectFileNode | null;
  activeLanguage?: string;
  selectedCode?: string;
  fileContent?: string;
  compilationError?: string;
  members: ProjectMember[];
  activeCollaborators: ActiveCollaborator[];
  currentUserId?: string;
  isOwner: boolean;
  onManageCollaborators: () => void;
}

export const IdeRightSidebar = memo(function IdeRightSidebar({
  activeTab,
  onTabChange,
  projectId,
  selectedFile,
  activeLanguage,
  selectedCode,
  fileContent,
  compilationError,
  members,
  activeCollaborators,
  currentUserId,
  isOwner,
  onManageCollaborators,
}: IdeRightSidebarProps) {
  const onlineByUserId = useMemo(() => {
    const map = new Map<string, ActiveCollaborator>();
    for (const collab of activeCollaborators) {
      map.set(collab.userId, collab);
    }
    return map;
  }, [activeCollaborators]);

  return (
    <aside
      aria-label="IDE Right Sidebar"
      className="flex h-full flex-col border-l border-border-subtle bg-surface"
    >
      {/* Mode Switcher */}
      <div className="flex border-b border-border-subtle bg-canvas p-1">
        <button
          type="button"
          onClick={() => onTabChange('ai')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded py-1.5 text-[11px] font-medium transition-colors ${
            activeTab === 'ai'
              ? 'bg-panel text-content-primary'
              : 'text-content-secondary hover:text-content-primary'
          }`}
        >
          <Bot className={`h-3.5 w-3.5 ${activeTab === 'ai' ? 'text-accent-primary' : ''}`} />
          <span>AI Assistant</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('collaborators')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded py-1.5 text-[11px] font-medium transition-colors ${
            activeTab === 'collaborators'
              ? 'bg-panel text-content-primary'
              : 'text-content-secondary hover:text-content-primary'
          }`}
        >
          <Users
            className={`h-3.5 w-3.5 ${activeTab === 'collaborators' ? 'text-accent-secondary' : ''}`}
          />
          <span>Team ({members.length})</span>
        </button>
      </div>

      {/* Content */}
      {activeTab === 'ai' && (
        <div className="flex-1 overflow-hidden">
          <AiAssistantPanel
            projectId={projectId}
            fileName={selectedFile?.name}
            language={activeLanguage}
            selectedCode={selectedCode}
            fileContent={fileContent}
            compilationError={compilationError}
          />
        </div>
      )}

      {activeTab === 'collaborators' && (
        <div className="flex flex-1 flex-col justify-between overflow-hidden p-3">
          <div className="space-y-3 overflow-y-auto pr-1">
            {activeCollaborators.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                  Active in File ({activeCollaborators.length})
                </p>
                {activeCollaborators.map((collab) => (
                  <div
                    key={collab.clientId}
                    className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        style={{ backgroundColor: collab.color }}
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                      />
                      <span className="truncate text-xs text-content-primary">
                        {collab.name}
                        {collab.isSelf ? ' (You)' : ''}
                      </span>
                    </div>
                    <Badge variant="success" className="py-0 text-[10px]">
                      Online
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                Project Members
              </p>

              {members.map((member) => {
                const isSelf = member.userId === currentUserId;
                const livePresence = onlineByUserId.get(member.userId);
                const isOnline = Boolean(livePresence) || isSelf;
                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-canvas px-2.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        title={isOnline ? 'Online' : 'Offline'}
                        style={livePresence ? { backgroundColor: livePresence.color } : undefined}
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          livePresence
                            ? ''
                            : isOnline
                              ? 'bg-status-success'
                              : 'bg-content-muted'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-content-primary">
                          {member.fullName}
                          {isSelf ? ' (You)' : ''}
                        </p>
                        <p className="truncate font-mono text-[10px] text-content-muted">
                          @{member.username} · {isOnline ? 'Online' : 'Offline'}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant={
                        member.role === 'OWNER'
                          ? 'accent'
                          : member.role === 'EDITOR'
                            ? 'cyan'
                            : 'default'
                      }
                    >
                      <Shield className="h-2.5 w-2.5" />
                      {member.role}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </div>

          {isOwner && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-3 w-full"
              leftIcon={<UserPlus className="h-3.5 w-3.5" />}
              onClick={onManageCollaborators}
            >
              Manage Collaborators
            </Button>
          )}
        </div>
      )}
    </aside>
  );
});
