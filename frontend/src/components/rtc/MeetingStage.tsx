import { useMemo, useState } from 'react';
import {
  Code2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Radio,
  ShieldAlert,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type {
  CallParticipant,
  ChatMessage,
  PeerMediaTile,
  RoomInvitation,
  RoomParticipant,
  RoomRole,
  RoomSummary,
  RoomWsStatus,
  RtcConnectionState,
  TypingUser,
} from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { RoomChatPanel } from '../room/RoomChatPanel';
import { RoomParticipantsPanel } from '../room/RoomParticipantsPanel';
import { VideoTile } from './VideoTile';

interface MeetingStageProps {
  room: RoomSummary;
  tiles: PeerMediaTile[];
  callParticipants: CallParticipant[];
  connectionState: RtcConnectionState;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  rtcError: string | null;
  strategy: { modeLabel: string; sfuRecommended: boolean };
  wsStatus: RoomWsStatus;
  messages: ChatMessage[];
  typingUsers: TypingUser[];
  roomParticipants: RoomParticipant[];
  invitations: RoomInvitation[];
  currentUserId: string;
  compactDock?: boolean;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => Promise<void>;
  onLeaveCall: () => void;
  onDismissError: () => void;
  onSwitchToCodeView?: () => void;
  onSendMessage: (content: string) => Promise<void>;
  onTypingChange: (typing: boolean) => void;
  onAddMember: (identifier: string, role: RoomRole) => Promise<void>;
  onUpdateRole: (memberId: string, role: RoomRole) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onCreateInvitation: (identifier: string | undefined, role: RoomRole) => Promise<RoomInvitation>;
}

function getGridClasses(count: number): string {
  if (count <= 1) return 'grid-cols-1 max-w-4xl mx-auto';
  if (count === 2) return 'grid-cols-1 md:grid-cols-2';
  if (count <= 4) return 'grid-cols-1 sm:grid-cols-2';
  if (count <= 6) return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
  return 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4';
}

function statusMeta(state: RtcConnectionState): {
  label: string;
  variant: 'success' | 'warning' | 'error' | 'default';
} {
  switch (state) {
    case 'connected':
      return { label: 'Connected', variant: 'success' };
    case 'connecting':
      return { label: 'Connecting peers...', variant: 'warning' };
    case 'reconnecting':
      return { label: 'Reconnecting...', variant: 'warning' };
    case 'failed':
      return { label: 'Connection issue', variant: 'error' };
    default:
      return { label: 'Ready', variant: 'default' };
  }
}

export function MeetingStage({
  room,
  tiles,
  callParticipants,
  connectionState,
  audioEnabled,
  videoEnabled,
  screenSharing,
  rtcError,
  strategy,
  wsStatus,
  messages,
  typingUsers,
  roomParticipants,
  invitations,
  currentUserId,
  compactDock = false,
  onToggleAudio,
  onToggleVideo,
  onToggleScreenShare,
  onLeaveCall,
  onDismissError,
  onSwitchToCodeView,
  onSendMessage,
  onTypingChange,
  onAddMember,
  onUpdateRole,
  onRemoveMember,
  onCreateInvitation,
}: MeetingStageProps) {
  const [pinnedUserId, setPinnedUserId] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'chat' | 'participants' | null>(null);
  const [fullscreenExpanded, setFullscreenExpanded] = useState(false);

  const effectivePinnedTile = useMemo(() => {
    if (!pinnedUserId) return null;
    return tiles.find((t) => t.userId === pinnedUserId) ?? null;
  }, [pinnedUserId, tiles]);

  const unpinnedTiles = useMemo(() => {
    if (!effectivePinnedTile) return tiles;
    return tiles.filter((t) => t.userId !== effectivePinnedTile.userId);
  }, [effectivePinnedTile, tiles]);

  const conn = statusMeta(connectionState);

  const handleTogglePin = (userId: string) => {
    setPinnedUserId((prev) => (prev === userId ? null : userId));
  };

  if (compactDock && !fullscreenExpanded) {
    return (
      <section
        aria-label="Active Video Call Bar"
        className="flex flex-col border-b border-border-subtle bg-surface"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-2 w-2 rounded-full bg-status-success" />
            <span className="text-xs font-semibold text-content-primary">
              Call in progress ({tiles.length})
            </span>
            <Badge variant={conn.variant}>{conn.label}</Badge>
            <span className="hidden text-[11px] text-content-muted sm:inline">
              {strategy.modeLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={audioEnabled ? 'secondary' : 'danger'}
              onClick={onToggleAudio}
              aria-label={audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
              leftIcon={audioEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            >
              {audioEnabled ? 'Mute' : 'Muted'}
            </Button>
            <Button
              size="sm"
              variant={videoEnabled ? 'secondary' : 'danger'}
              onClick={onToggleVideo}
              aria-label={videoEnabled ? 'Turn camera off' : 'Turn camera on'}
              leftIcon={videoEnabled ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
            >
              {videoEnabled ? 'Cam' : 'Cam Off'}
            </Button>
            <Button
              size="sm"
              variant={screenSharing ? 'primary' : 'secondary'}
              onClick={() => void onToggleScreenShare()}
              aria-label={screenSharing ? 'Stop screen sharing' : 'Share screen'}
              leftIcon={screenSharing ? <MonitorOff className="h-3.5 w-3.5" /> : <MonitorUp className="h-3.5 w-3.5" />}
            >
              {screenSharing ? 'Sharing' : 'Share'}
            </Button>
            {onSwitchToCodeView && (
              <Button
                size="sm"
                variant="secondary"
                onClick={onSwitchToCodeView}
                leftIcon={<Maximize2 className="h-3.5 w-3.5" />}
              >
                Meeting Stage
              </Button>
            )}
            <Button
              size="sm"
              variant="danger"
              onClick={onLeaveCall}
              leftIcon={<PhoneOff className="h-3.5 w-3.5" />}
            >
              Leave Call
            </Button>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto px-4 pb-2.5">
          {tiles.map((tile) => (
            <div key={tile.userId} className="h-24 w-40 shrink-0">
              <VideoTile
                tile={tile}
                compact
                pinned={pinnedUserId === tile.userId}
                onTogglePin={handleTogglePin}
              />
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Video Meeting Interface"
      className={`flex flex-col bg-canvas ${
        fullscreenExpanded ? 'fixed inset-0 z-50' : 'flex-1 overflow-hidden'
      }`}
    >
      {/* Meeting Top Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border-subtle bg-surface px-4">
        <div className="flex items-center gap-2.5">
          <Radio className="h-4 w-4 text-status-success" />
          <span className="text-sm font-semibold text-content-primary">
            {room.name} — Meeting
          </span>
          <Badge variant={conn.variant}>{conn.label}</Badge>
          <span className="hidden rounded border border-border-subtle bg-canvas px-2 py-0.5 text-[11px] text-content-secondary md:inline-flex">
            {strategy.modeLabel}
          </span>
          {strategy.sfuRecommended && (
            <Badge variant="warning">SFU recommended (&gt; mesh threshold)</Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onSwitchToCodeView && (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Code2 className="h-3.5 w-3.5" />}
              onClick={onSwitchToCodeView}
            >
              Back to Code
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setFullscreenExpanded((v) => !v)}
            aria-label={fullscreenExpanded ? 'Exit expanded view' : 'Expand meeting view'}
          >
            {fullscreenExpanded ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {rtcError && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-status-warning/40 bg-status-warning/10 px-4 py-1.5 text-xs text-status-warning"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" />
            {rtcError}
          </span>
          <button type="button" onClick={onDismissError} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Video Grid + Collapsible Side Drawer */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col overflow-auto p-4">
          {effectivePinnedTile ? (
            <div className="flex flex-1 flex-col gap-3">
              <div className="min-h-[320px] flex-1">
                <VideoTile
                  tile={effectivePinnedTile}
                  pinned
                  onTogglePin={handleTogglePin}
                />
              </div>
              {unpinnedTiles.length > 0 && (
                <div className="flex h-36 shrink-0 gap-3 overflow-x-auto">
                  {unpinnedTiles.map((tile) => (
                    <div key={tile.userId} className="w-60 shrink-0">
                      <VideoTile
                        tile={tile}
                        compact
                        pinned={false}
                        onTogglePin={handleTogglePin}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="meeting-video-grid"
              className={`grid flex-1 auto-rows-fr gap-3 ${getGridClasses(tiles.length)}`}
            >
              {tiles.map((tile) => (
                <div key={tile.userId} className="min-h-[200px]">
                  <VideoTile
                    tile={tile}
                    pinned={pinnedUserId === tile.userId}
                    onTogglePin={handleTogglePin}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Collapsible Meeting Panel (Chat or Call Participants) */}
        {sidebarTab && (
          <aside
            aria-label="Meeting Collaboration Panel"
            className="flex w-80 shrink-0 flex-col border-l border-border-subtle bg-surface"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2">
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSidebarTab('chat')}
                  className={`rounded px-2 py-1 font-medium ${
                    sidebarTab === 'chat'
                      ? 'bg-accent-primary/15 text-accent-primary'
                      : 'text-content-secondary hover:text-content-primary'
                  }`}
                >
                  Chat ({messages.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('participants')}
                  className={`rounded px-2 py-1 font-medium ${
                    sidebarTab === 'participants'
                      ? 'bg-accent-primary/15 text-accent-primary'
                      : 'text-content-secondary hover:text-content-primary'
                  }`}
                >
                  People ({callParticipants.length})
                </button>
              </div>
              <button
                type="button"
                aria-label="Close side panel"
                onClick={() => setSidebarTab(null)}
                className="rounded p-1 text-content-muted hover:text-content-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {sidebarTab === 'chat' ? (
              <div className="flex-1 overflow-hidden">
                <RoomChatPanel
                  roomId={room.id}
                  roomStatus={room.status === 'ACTIVE' ? 'ACTIVE' : 'CLOSED'}
                  wsStatus={wsStatus}
                  messages={messages}
                  typingUsers={typingUsers}
                  currentUserId={currentUserId}
                  onSendMessage={onSendMessage}
                  onTypingChange={onTypingChange}
                />
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="border-b border-border-subtle px-3 py-2.5">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                    In Call ({callParticipants.length})
                  </p>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {callParticipants.map((peer) => (
                      <div
                        key={peer.userId}
                        className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-medium text-content-primary">
                          {peer.fullName || peer.username}
                          {peer.userId === currentUserId ? ' (You)' : ''}
                        </span>
                        <div className="flex items-center gap-1.5 text-content-muted">
                          {peer.screenSharing && (
                            <span title="Sharing screen" className="inline-flex">
                              <MonitorUp className="h-3.5 w-3.5 text-accent-cyan" />
                            </span>
                          )}
                          {peer.audioEnabled ? (
                            <Mic className="h-3.5 w-3.5 text-status-success" />
                          ) : (
                            <MicOff className="h-3.5 w-3.5 text-status-error" />
                          )}
                          {peer.videoEnabled ? (
                            <Video className="h-3.5 w-3.5 text-status-success" />
                          ) : (
                            <VideoOff className="h-3.5 w-3.5 text-content-muted" />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex-1 overflow-hidden">
                  <RoomParticipantsPanel
                    room={room}
                    participants={roomParticipants}
                    invitations={invitations}
                    currentUserId={currentUserId}
                    onAddMember={onAddMember}
                    onUpdateRole={onUpdateRole}
                    onRemoveMember={onRemoveMember}
                    onCreateInvitation={onCreateInvitation}
                  />
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Meeting Controls Bar */}
      <footer
        aria-label="Meeting Controls"
        className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-surface px-4 py-3"
      >
        <div className="hidden items-center gap-2 text-xs text-content-secondary sm:flex">
          <span>Room {room.roomCode}</span>
          <span>•</span>
          <span>
            {callParticipants.length}{' '}
            {callParticipants.length === 1 ? 'participant' : 'participants'} in call
          </span>
        </div>

        <div className="mx-auto flex items-center gap-2 sm:mx-0">
          <Button
            size="md"
            variant={audioEnabled ? 'secondary' : 'danger'}
            onClick={onToggleAudio}
            aria-label={audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
            leftIcon={audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          >
            {audioEnabled ? 'Mute' : 'Unmute'}
          </Button>
          <Button
            size="md"
            variant={videoEnabled ? 'secondary' : 'danger'}
            onClick={onToggleVideo}
            aria-label={videoEnabled ? 'Turn camera off' : 'Turn camera on'}
            leftIcon={videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          >
            {videoEnabled ? 'Camera On' : 'Camera Off'}
          </Button>
          <Button
            size="md"
            variant={screenSharing ? 'primary' : 'secondary'}
            onClick={() => void onToggleScreenShare()}
            aria-label={screenSharing ? 'Stop screen sharing' : 'Share screen'}
            leftIcon={screenSharing ? <MonitorOff className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />}
          >
            {screenSharing ? 'Stop Share' : 'Share Screen'}
          </Button>
          <Button
            size="md"
            variant="danger"
            onClick={onLeaveCall}
            leftIcon={<PhoneOff className="h-4 w-4" />}
          >
            Leave Call
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={sidebarTab === 'participants' ? 'primary' : 'secondary'}
            onClick={() =>
              setSidebarTab((prev) => (prev === 'participants' ? null : 'participants'))
            }
            leftIcon={<Users className="h-3.5 w-3.5" />}
          >
            Participants ({callParticipants.length})
          </Button>
          <Button
            size="sm"
            variant={sidebarTab === 'chat' ? 'primary' : 'secondary'}
            onClick={() => setSidebarTab((prev) => (prev === 'chat' ? null : 'chat'))}
            leftIcon={<MessageSquare className="h-3.5 w-3.5" />}
          >
            Chat ({messages.length})
          </Button>
        </div>
      </footer>
    </section>
  );
}
