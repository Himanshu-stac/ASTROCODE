import { useState, type FormEvent } from 'react';
import { Bot, Send, Shield, Sparkles, UserPlus, Users } from 'lucide-react';
import type { ActiveCollaborator, ProjectFileNode, ProjectMember } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export type RightSidebarTab = 'ai' | 'collaborators';

interface IdeRightSidebarProps {
  activeTab: RightSidebarTab;
  onTabChange: (tab: RightSidebarTab) => void;
  selectedFile: ProjectFileNode | null;
  members: ProjectMember[];
  activeCollaborators: ActiveCollaborator[];
  currentUserId?: string;
  isOwner: boolean;
  onManageCollaborators: () => void;
}

const AI_QUICK_ACTIONS = [
  'Explain selected file',
  'Find potential bugs',
  'Optimize time complexity',
  'Generate unit tests',
];

export function IdeRightSidebar({
  activeTab,
  onTabChange,
  selectedFile,
  members,
  activeCollaborators,
  currentUserId,
  isOwner,
  onManageCollaborators,
}: IdeRightSidebarProps) {
  const [prompt, setPrompt] = useState('');
  const [promptHistory, setPromptHistory] = useState<Array<{ query: string; note: string }>>([]);

  const onlineByUserId = new Map<string, ActiveCollaborator>();
  for (const collab of activeCollaborators) {
    onlineByUserId.set(collab.userId, collab);
  }

  const submitPrompt = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const contextLabel = selectedFile ? selectedFile.name : 'workspace';
    setPromptHistory((prev) => [
      ...prev,
      {
        query: trimmed,
        note: `AI Assistant (Phase 9) will route "${trimmed}" with context (${contextLabel}) through Spring Boot's configurable LLM endpoint (/api/ai/chat).`,
      },
    ]);
    setPrompt('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitPrompt(prompt);
  };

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
        <div className="flex flex-1 flex-col justify-between overflow-hidden p-3">
          <div className="space-y-3 overflow-y-auto pr-1">
            <div className="rounded-md border border-border-subtle bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-content-primary">
                  <Sparkles className="h-3.5 w-3.5 text-accent-primary" />
                  AI Assistant Preview
                </span>
                <Badge variant="default" className="font-mono text-[10px]">
                  Phase 9
                </Badge>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-content-secondary">
                Context:{' '}
                <span className="font-mono text-content-primary">
                  {selectedFile ? selectedFile.name : 'No file selected'}
                </span>
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-content-muted">Quick Actions</p>
              <div className="grid grid-cols-1 gap-1.5">
                {AI_QUICK_ACTIONS.map((action) => (
                  <button
                    key={action}
                    type="button"
                    onClick={() => submitPrompt(action)}
                    className="rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5 text-left text-[11px] text-content-secondary transition-colors hover:border-accent-primary/50 hover:text-content-primary"
                  >
                    {action}
                  </button>
                ))}
              </div>
            </div>

            {promptHistory.length > 0 && (
              <div className="space-y-2 pt-1">
                {promptHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="space-y-1.5 rounded-md border border-border-subtle bg-canvas p-2.5 text-[11px]"
                  >
                    <p className="font-medium text-content-primary">You: {item.query}</p>
                    <p className="leading-relaxed text-content-secondary">{item.note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-1.5 border-t border-border-subtle pt-3">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask AI about this file..."
              aria-label="AI assistant prompt"
              className="h-8 min-w-0 flex-1 rounded-md border border-border-subtle bg-canvas px-2.5 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
            />
            <Button type="submit" size="sm" aria-label="Send AI prompt" className="h-8 px-2.5">
              <Send className="h-3.5 w-3.5" />
            </Button>
          </form>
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
}
