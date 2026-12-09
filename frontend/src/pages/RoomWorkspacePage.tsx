import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  FileCode2,
  LogOut,
  MessageSquare,
  Play,
  PowerOff,
  Radio,
  Shield,
  Users,
  Video,
} from 'lucide-react';
import { CodeEditorPane, type CodeEditorHandle } from '../components/ide/CodeEditorPane';
import { EditorTabs } from '../components/ide/EditorTabs';
import { IdeBottomPanel, type BottomPanelTab, type WorkspaceLogEntry } from '../components/ide/IdeBottomPanel';
import { IdeLeftSidebar, type LeftSidebarTab } from '../components/ide/IdeLeftSidebar';
import { detectLanguageKey } from '../components/project/FileIcon';
import { RoomChatPanel } from '../components/room/RoomChatPanel';
import { RoomParticipantsPanel } from '../components/room/RoomParticipantsPanel';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { PanelLoader } from '../components/ui/PageLoader';

const AiAssistantPanel = lazy(() =>
  import('../components/ai/AiAssistantPanel').then((m) => ({
    default: m.AiAssistantPanel,
  })),
);
const MeetingStage = lazy(() =>
  import('../components/rtc/MeetingStage').then((m) => ({
    default: m.MeetingStage,
  })),
);
import { compactDocumentState, createProjectVersion, extractApiError } from '../lib/api';
import { analyzeProblems, buildFilePath, type EditorProblem } from '../lib/codeUtils';
import { useCodeExecution } from '../hooks/useCodeExecution';
import { useWebRtcCall } from '../hooks/useWebRtcCall';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ActiveCollaborator,
  CrdtConnectionStatus,
  ProjectFileNode,
  RoomSummary,
} from '../types/api';

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour12: false });
}

export function RoomWorkspacePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { user, accessToken } = useAuthStore();
  const {
    editorTheme,
    editorFontSize,
    minimapEnabled,
    autoSaveEnabled,
    toggleEditorTheme,
    toggleMinimap,
    toggleAutoSave,
  } = useAppStore();

  const {
    activeProject,
    files,
    activeProjectLoading,
    activeProjectError,
    selectedFileId,
    openTabIds,
    draftContents,
    savingFileIds,
    openProject,
    selectFile,
    closeTab,
    setDraftContent,
    clearActiveProject,
    createNode,
    renameNode,
    saveFileContent,
    updateFileLanguage,
    deleteNode,
  } = useProjectStore();

  const {
    activeRoom,
    participants,
    invitations,
    messages,
    typingUsers,
    wsStatus,
    loading: roomLoading,
    error: roomError,
    closedReason,
    loadRoomDetail,
    connectRoomSocket,
    disconnectRoomSocket,
    clearActiveRoom,
    sendChatMessage,
    sendTyping,
    addMember,
    updateMemberRole,
    removeMember,
    createInvitation,
    leaveRoom,
    closeRoom,
  } = useRoomStore();

  const editorHandleRef = useRef<CodeEditorHandle | null>(null);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(false);
  const [leftTab, setLeftTab] = useState<LeftSidebarTab>('explorer');
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [versionRefreshKey, setVersionRefreshKey] = useState(0);
  const autoCheckpointTimerRef = useRef<number | null>(null);
  const [rightTab, setRightTab] = useState<'chat' | 'participants' | 'ai'>('chat');
  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('terminal');
  const [meetingView, setMeetingView] = useState<'code' | 'stage'>('stage');

  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });
  const [selectedCode, setSelectedCode] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<CrdtConnectionStatus>('disconnected');
  const [crdtSynced, setCrdtSynced] = useState(false);
  const [activeCollaborators, setActiveCollaborators] = useState<ActiveCollaborator[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [leavingOrClosing, setLeavingOrClosing] = useState(false);

  const [logs, setLogs] = useState<WorkspaceLogEntry[]>([]);
  const [outputLines, setOutputLines] = useState<string[]>([]);

  const appendLog = useCallback((level: WorkspaceLogEntry['level'], message: string) => {
    setLogs((prev) => [
      ...prev.slice(-99),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: nowTimeLabel(),
        level,
        message,
      },
    ]);
  }, []);

  const userId = user?.id;

  useEffect(() => {
    if (!roomId || !userId) return;
    let cancelled = false;

    void loadRoomDetail(roomId)
      .then(async (detail) => {
        if (cancelled) return;
        await openProject(detail.room.projectId);
        if (!cancelled && detail.room.status === 'ACTIVE') {
          connectRoomSocket(detail.room.id, userId);
        }
        appendLog('info', `Entered room ${detail.room.roomCode} (${detail.room.currentUserRole})`);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      disconnectRoomSocket();
      clearActiveRoom();
      clearActiveProject();
    };
  }, [
    roomId,
    userId,
    loadRoomDetail,
    openProject,
    connectRoomSocket,
    disconnectRoomSocket,
    clearActiveRoom,
    clearActiveProject,
    appendLog,
  ]);

  const filesById = useMemo(() => {
    const map = new Map<string, ProjectFileNode>();
    for (const f of files) map.set(f.id, f);
    return map;
  }, [files]);

  const openTabs = useMemo(
    () =>
      openTabIds
        .map((id) => filesById.get(id))
        .filter((f): f is ProjectFileNode => Boolean(f && f.nodeType === 'FILE')),
    [openTabIds, filesById],
  );

  const selectedFile = useMemo(
    () => (selectedFileId ? filesById.get(selectedFileId) ?? null : null),
    [filesById, selectedFileId],
  );

  const roomRole = activeRoom?.currentUserRole ?? 'VIEWER';
  const isOwner = roomRole === 'OWNER';
  const isRoomActive = activeRoom?.status === 'ACTIVE' && !closedReason;
  const canEdit = isRoomActive && (roomRole === 'OWNER' || roomRole === 'EDITOR');

  const activeDraftContent = selectedFile
    ? draftContents[selectedFile.id] ?? selectedFile.content
    : '';
  const activeFilePath = selectedFile ? buildFilePath(selectedFile, filesById) : '';
  const activeLang = selectedFile
    ? detectLanguageKey(selectedFile.name, selectedFile.language)
    : 'plaintext';
  const activeLineCount = selectedFile ? activeDraftContent.split('\n').length : 0;

  const problems = useMemo(
    () => analyzeProblems(files, draftContents),
    [files, draftContents],
  );

  const openOutputPanel = useCallback(() => {
    setBottomOpen(true);
    setBottomTab('output');
  }, []);

  const {
    stdin,
    setStdin,
    executing,
    executionResult,
    executionError,
    executionHistory,
    runCode,
    clearOutput,
    selectHistoryItem,
  } = useCodeExecution({
    projectId: activeProject?.id,
    selectedFile,
    language: activeLang,
    sourceCode: activeDraftContent,
    onLog: appendLog,
    onOpenOutputPanel: openOutputPanel,
  });

  const {
    inCall,
    joining: joiningCall,
    audioEnabled,
    videoEnabled,
    screenSharing,
    connectionState: rtcConnectionState,
    rtcError,
    setRtcError,
    strategy: rtcStrategy,
    callParticipants,
    tiles: rtcTiles,
    startOrJoinCall,
    leaveCall,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
  } = useWebRtcCall({
    roomId: activeRoom?.id,
    currentUser: user,
  });

  useEffect(() => {
    if (!isRoomActive && inCall) {
      leaveCall();
    }
  }, [isRoomActive, inCall, leaveCall]);

  const handleVersionRestored = useCallback(
    async (versionNumber?: number) => {
      if (!activeProject) return;
      if (autoCheckpointTimerRef.current !== null) {
        window.clearTimeout(autoCheckpointTimerRef.current);
        autoCheckpointTimerRef.current = null;
      }
      await openProject(activeProject.id);
      setEditorEpoch((prev) => prev + 1);
      setVersionRefreshKey((prev) => prev + 1);
      if (versionNumber !== undefined) {
        appendLog('success', `Synchronized room workspace to v${versionNumber}`);
      }
    },
    [activeProject, openProject, appendLog],
  );

  useEffect(() => {
    return () => {
      if (autoCheckpointTimerRef.current !== null) {
        window.clearTimeout(autoCheckpointTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!activeProject?.id) return;
    const unsubscribe = useRoomStore.getState().registerVersionListener((event) => {
      if (event.projectId === activeProject.id) {
        appendLog(
          'info',
          `@${event.restoredByUsername} restored workspace (recorded as v${event.versionNumber})`,
        );
        void handleVersionRestored(event.versionNumber);
      }
    });
    return unsubscribe;
  }, [activeProject?.id, handleVersionRestored, appendLog]);

  const scheduleAutoCheckpoint = useCallback(() => {
    if (!activeProject || !canEdit) return;
    if (autoCheckpointTimerRef.current !== null) {
      window.clearTimeout(autoCheckpointTimerRef.current);
    }
    const targetProjectId = activeProject.id;
    autoCheckpointTimerRef.current = window.setTimeout(() => {
      void createProjectVersion(targetProjectId, 'Auto-saved room changes', true)
        .then((res) => {
          if (res.created) {
            setVersionRefreshKey((k) => k + 1);
          }
        })
        .catch(() => {
          // Non-fatal
        });
    }, 20000);
  }, [activeProject, canEdit]);

  const handleSaveActiveFile = useCallback(async () => {
    if (!selectedFile || !canEdit) return;
    const latestDraft = useProjectStore.getState().draftContents[selectedFile.id];
    const currentText = latestDraft ?? selectedFile.content;
    if (currentText === selectedFile.content) return;
    try {
      const stateBase64 = editorHandleRef.current?.getEncodedStateBase64();
      await saveFileContent(selectedFile.id, currentText);
      if (stateBase64) {
        try {
          await compactDocumentState(selectedFile.id, stateBase64, currentText);
        } catch {
          // Non-fatal
        }
      }
      appendLog('success', `Saved ${selectedFile.name}`);
      scheduleAutoCheckpoint();
    } catch (err) {
      appendLog('error', `Save failed: ${extractApiError(err).message}`);
    }
  }, [selectedFile, canEdit, saveFileContent, appendLog, scheduleAutoCheckpoint]);

  useEffect(() => {
    if (!autoSaveEnabled || !canEdit || !selectedFile) return;
    if (activeDraftContent === selectedFile.content) return;

    const targetId = selectedFile.id;
    const targetName = selectedFile.name;
    const timer = window.setTimeout(() => {
      void saveFileContent(targetId, activeDraftContent)
        .then(() => {
          appendLog('success', `Auto-saved ${targetName}`);
          scheduleAutoCheckpoint();
        })
        .catch((err) => appendLog('error', `Auto-save failed: ${extractApiError(err).message}`));
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    autoSaveEnabled,
    canEdit,
    selectedFile,
    activeDraftContent,
    saveFileContent,
    appendLog,
    scheduleAutoCheckpoint,
  ]);

  const handleCopyRoomCode = async () => {
    if (!activeRoom) return;
    try {
      await navigator.clipboard.writeText(activeRoom.roomCode);
    } catch {
      // Clipboard optional in headless browsers
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    setLeavingOrClosing(true);
    try {
      await leaveRoom(activeRoom.id);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setActionError(extractApiError(err).message);
      setLeavingOrClosing(false);
    }
  };

  const handleCloseRoom = async () => {
    if (!activeRoom) return;
    setLeavingOrClosing(true);
    try {
      await closeRoom(activeRoom.id);
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setLeavingOrClosing(false);
    }
  };

  const handleSelectProblem = (problem: EditorProblem) => {
    selectFile(problem.fileId);
    window.setTimeout(() => editorHandleRef.current?.revealLine(problem.line), 40);
  };

  if (roomLoading && !activeRoom) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas text-xs text-content-secondary">
        Loading coding room workspace...
      </div>
    );
  }

  if (roomError && !activeRoom) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas p-6 text-content-primary">
        <Card variant="surface" className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-status-error">
              <AlertCircle className="h-5 w-5" />
              Room Access Denied or Unavailable
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <p className="text-content-secondary">{roomError}</p>
            <Link to="/dashboard">
              <Button size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
                Back to Dashboard
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!activeRoom || !activeProject || activeProjectLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas text-xs text-content-secondary">
        {activeProjectError ? activeProjectError : 'Synchronizing room project files...'}
      </div>
    );
  }

  const onlineParticipantsCount = participants.filter((p) => p.online).length;
  const activeCallCount = callParticipants.length;

  const handleStartOrJoinCall = async () => {
    setMeetingView('stage');
    await startOrJoinCall();
  };

  const meetingStageProps = {
    room: activeRoom,
    tiles: rtcTiles,
    callParticipants,
    connectionState: rtcConnectionState,
    audioEnabled,
    videoEnabled,
    screenSharing,
    rtcError,
    strategy: rtcStrategy,
    wsStatus,
    messages,
    typingUsers,
    roomParticipants: participants,
    invitations,
    currentUserId: user?.id ?? '',
    onToggleAudio: toggleAudio,
    onToggleVideo: toggleVideo,
    onToggleScreenShare: toggleScreenShare,
    onLeaveCall: leaveCall,
    onDismissError: () => setRtcError(null),
    onSendMessage: (content: string) => sendChatMessage(activeRoom.id, content),
    onTypingChange: sendTyping,
    onAddMember: async (identifier: string, role: RoomSummary['currentUserRole']) => {
      await addMember(activeRoom.id, { identifier, role });
    },
    onUpdateRole: async (memberId: string, role: RoomSummary['currentUserRole']) => {
      await updateMemberRole(activeRoom.id, memberId, role);
    },
    onRemoveMember: async (memberId: string) => {
      await removeMember(activeRoom.id, memberId);
    },
    onCreateInvitation: async (
      identifier: string | undefined,
      role: RoomSummary['currentUserRole']
    ) => createInvitation(activeRoom.id, { identifier, role }),
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-content-primary">
      {/* Room Top Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border-subtle bg-surface px-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs text-content-secondary hover:bg-panel hover:text-content-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dashboard</span>
          </Link>

          <div className="flex min-w-0 items-center gap-2">
            <Radio className="h-4 w-4 shrink-0 text-accent-secondary" />
            <span className="truncate text-xs font-semibold text-content-primary">
              {activeRoom.name}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyRoomCode()}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] text-content-secondary hover:text-content-primary"
              title="Copy room code"
            >
              {activeRoom.roomCode}
              {copiedCode ? (
                <Check className="h-3 w-3 text-status-success" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          </div>

          <Badge variant={activeRoom.status === 'ACTIVE' ? 'success' : 'error'}>
            {activeRoom.status}
          </Badge>
          <Badge variant={roomRole === 'OWNER' ? 'accent' : roomRole === 'EDITOR' ? 'cyan' : 'default'}>
            <Shield className="h-3 w-3" />
            {roomRole}
          </Badge>
          {!canEdit && (
            <Badge variant="warning">
              {roomRole === 'INTERVIEWER' ? 'Read-only (Interviewer)' : 'Read-only (Viewer)'}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!inCall ? (
            <Button
              size="sm"
              variant="secondary"
              loading={joiningCall}
              disabled={!isRoomActive || wsStatus !== 'connected'}
              leftIcon={<Video className="h-3.5 w-3.5 text-status-success" />}
              onClick={() => void handleStartOrJoinCall()}
            >
              {activeCallCount > 0 ? `Join Call (${activeCallCount})` : 'Start Video Call'}
            </Button>
          ) : (
            <Button
              size="sm"
              variant={meetingView === 'stage' ? 'primary' : 'secondary'}
              leftIcon={<Video className="h-3.5 w-3.5" />}
              onClick={() => setMeetingView((v) => (v === 'stage' ? 'code' : 'stage'))}
            >
              {meetingView === 'stage' ? `Code + Call (${rtcTiles.length})` : `Meeting Stage (${rtcTiles.length})`}
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            loading={executing}
            leftIcon={<Play className="h-3.5 w-3.5" />}
            onClick={() => void runCode()}
          >
            {executing ? 'Running...' : 'Run'}
          </Button>
          <Button
            size="sm"
            variant={rightOpen && rightTab === 'chat' ? 'primary' : 'secondary'}
            leftIcon={<MessageSquare className="h-3.5 w-3.5" />}
            onClick={() => {
              setRightOpen(true);
              setRightTab('chat');
            }}
          >
            Chat ({messages.length})
          </Button>
          <Button
            size="sm"
            variant={rightOpen && rightTab === 'participants' ? 'primary' : 'secondary'}
            leftIcon={<Users className="h-3.5 w-3.5" />}
            onClick={() => {
              setRightOpen(true);
              setRightTab('participants');
            }}
          >
            Participants ({onlineParticipantsCount}/{participants.length})
          </Button>

          {isOwner ? (
            isRoomActive && (
              <Button
                size="sm"
                variant="danger"
                loading={leavingOrClosing}
                leftIcon={<PowerOff className="h-3.5 w-3.5" />}
                onClick={() => void handleCloseRoom()}
              >
                Close Room
              </Button>
            )
          ) : (
            <Button
              size="sm"
              variant="secondary"
              loading={leavingOrClosing}
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
              onClick={() => void handleLeaveRoom()}
            >
              Leave Room
            </Button>
          )}
        </div>
      </header>

      {(actionError || closedReason || (rtcError && !(inCall && meetingView === 'stage'))) && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-status-warning/40 bg-status-warning/10 px-4 py-1.5 text-xs text-status-warning"
        >
          <span>{closedReason || actionError || rtcError}</span>
          {!closedReason && (
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setRtcError(null);
              }}
              className="underline"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Persistent Meeting Stage (docked above IDE or full stage) */}
      {inCall && (
        <ErrorBoundary compact fallbackTitle="Meeting stage failed to load">
          <Suspense
            fallback={
              <PanelLoader
                label={
                  meetingView === 'code'
                    ? 'Loading meeting controls...'
                    : 'Loading meeting stage...'
                }
              />
            }
          >
            <MeetingStage
              {...meetingStageProps}
              compactDock={meetingView === 'code'}
              onSwitchToCodeView={() =>
                setMeetingView((current) => (current === 'stage' ? 'code' : 'stage'))
              }
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Persistent Split IDE Area (preserved across meeting view toggles) */}
      <div className={inCall && meetingView === 'stage' ? 'hidden' : 'flex flex-1 overflow-hidden'}>
        {leftOpen && (
          <div className="w-64 shrink-0 overflow-hidden">
            <IdeLeftSidebar
              activeTab={leftTab}
              onTabChange={setLeftTab}
              projectId={activeProject.id}
              files={files}
              selectedFileId={selectedFileId}
              draftContents={draftContents}
              versionRefreshKey={versionRefreshKey}
              onVersionRestored={handleVersionRestored}
              canEdit={canEdit}
              onLogEvent={appendLog}
              onSelectFile={(id, line) => {
                selectFile(id);
                if (line !== undefined) {
                  window.setTimeout(() => editorHandleRef.current?.revealLine(line), 40);
                }
              }}
              onCreateNode={async (parentId, nodeType, name) => {
                setActionError(null);
                try {
                  await createNode(activeProject.id, {
                    name,
                    nodeType,
                    parentId,
                    language: nodeType === 'FILE' ? detectLanguageKey(name, null) : undefined,
                  });
                } catch (err) {
                  setActionError(extractApiError(err).message);
                }
              }}
              onRenameNode={async (fileId, name) => {
                setActionError(null);
                try {
                  await renameNode(fileId, name);
                } catch (err) {
                  setActionError(extractApiError(err).message);
                }
              }}
              onDeleteNode={async (node) => {
                setActionError(null);
                try {
                  await deleteNode(activeProject.id, node.id);
                } catch (err) {
                  setActionError(extractApiError(err).message);
                }
              }}
            />
          </div>
        )}

        {/* Center Editor */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <EditorTabs
            openTabs={openTabs}
            selectedFile={selectedFile}
            activeFilePath={activeFilePath}
            draftContents={draftContents}
            savingFileIds={savingFileIds}
            canEdit={canEdit}
            editorTheme={editorTheme}
            minimapEnabled={minimapEnabled}
            autoSaveEnabled={autoSaveEnabled}
            onSelectTab={(id) => selectFile(id)}
            onCloseTab={(id) => closeTab(id)}
            onLanguageChange={(fileId, lang) => {
              if (!canEdit) return;
              void updateFileLanguage(fileId, lang).catch((err) =>
                setActionError(extractApiError(err).message),
              );
            }}
            onFormatCode={() => editorHandleRef.current?.formatDocument()}
            onOpenFind={() => editorHandleRef.current?.openReplace()}
            onToggleTheme={toggleEditorTheme}
            onToggleMinimap={toggleMinimap}
            onToggleAutoSave={toggleAutoSave}
            onSaveFile={() => void handleSaveActiveFile()}
          />

          <div className="relative flex-1 overflow-hidden bg-canvas">
            {selectedFile ? (
              <CodeEditorPane
                key={`${selectedFile.id}-${editorEpoch}`}
                ref={editorHandleRef}
                fileId={selectedFile.id}
                roomId={activeRoom.id}
                initialContent={selectedFile.content}
                onVersionRestored={() => void handleVersionRestored()}
                language={activeLang}
                value={activeDraftContent}
                theme={editorTheme}
                fontSize={editorFontSize}
                minimapEnabled={minimapEnabled}
                readOnly={!canEdit}
                accessToken={accessToken}
                currentUser={
                  user
                    ? {
                        id: user.id,
                        username: user.username,
                        fullName: user.fullName,
                        role: roomRole,
                      }
                    : null
                }
                onChange={(nextVal) => setDraftContent(selectedFile.id, nextVal)}
                onSaveShortcut={() => void handleSaveActiveFile()}
                onCursorChange={setCursorPos}
                onSelectionChange={setSelectedCode}
                onConnectionChange={setConnectionStatus}
                onSyncedChange={setCrdtSynced}
                onCollaboratorsChange={setActiveCollaborators}
                onLogEvent={appendLog}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <FileCode2 className="h-10 w-10 text-content-muted" />
                <p className="mt-3 text-sm font-medium text-content-primary">No file selected</p>
                <p className="mt-1 text-xs text-content-secondary">
                  Choose a file from the left explorer to collaborate in real time.
                </p>
              </div>
            )}
          </div>

          {bottomOpen && (
            <div className="h-44 shrink-0 overflow-hidden border-t border-border-subtle">
              <IdeBottomPanel
                activeTab={bottomTab}
                onTabChange={setBottomTab}
                logs={logs}
                outputLines={outputLines}
                problems={problems}
                onClearLogs={() => setLogs([])}
                onClearOutput={() => {
                  setOutputLines([]);
                  clearOutput();
                }}
                onSelectProblem={handleSelectProblem}
                onCollapse={() => setBottomOpen(false)}
                stdin={stdin}
                onStdinChange={setStdin}
                executing={executing}
                executionResult={executionResult}
                executionError={executionError}
                executionHistory={executionHistory}
                onSelectHistoryItem={selectHistoryItem}
                onRunCode={() => void runCode()}
              />
            </div>
          )}
        </div>

        {/* Right Room Collaboration Sidebar (Chat & Participants) */}
        {rightOpen && (
          <aside
            aria-label="Room Collaboration Sidebar"
            className="flex w-80 shrink-0 flex-col border-l border-border-subtle bg-surface"
          >
            <div className="flex border-b border-border-subtle text-xs">
              <button
                type="button"
                onClick={() => setRightTab('chat')}
                className={`flex-1 py-2 font-medium transition-colors ${
                  rightTab === 'chat'
                    ? 'border-b-2 border-accent-primary text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Room Chat ({messages.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('participants')}
                className={`flex-1 py-2 font-medium transition-colors ${
                  rightTab === 'participants'
                    ? 'border-b-2 border-accent-primary text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                Participants ({participants.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('ai')}
                className={`flex-1 py-2 font-medium transition-colors ${
                  rightTab === 'ai'
                    ? 'border-b-2 border-accent-primary text-content-primary'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                AI Assistant
              </button>
            </div>

            <div className="flex-1 overflow-hidden">
              {rightTab === 'chat' ? (
                <RoomChatPanel
                  roomId={activeRoom.id}
                  roomStatus={isRoomActive ? 'ACTIVE' : 'CLOSED'}
                  wsStatus={wsStatus}
                  messages={messages}
                  typingUsers={typingUsers}
                  currentUserId={user?.id ?? ''}
                  onSendMessage={(content) => sendChatMessage(activeRoom.id, content)}
                  onTypingChange={sendTyping}
                />
              ) : rightTab === 'ai' ? (
                <ErrorBoundary compact fallbackTitle="AI assistant failed to load">
                  <Suspense fallback={<PanelLoader label="Loading AI Assistant..." />}>
                    <AiAssistantPanel
                      projectId={activeProject.id}
                      fileName={selectedFile?.name}
                      language={activeLang}
                      selectedCode={selectedCode}
                      fileContent={activeDraftContent}
                      compilationError={
                        executionResult?.compileOutput || executionResult?.stderr || executionError || undefined
                      }
                    />
                  </Suspense>
                </ErrorBoundary>
              ) : (
                <RoomParticipantsPanel
                  room={activeRoom}
                  participants={participants}
                  invitations={invitations}
                  currentUserId={user?.id ?? ''}
                  onAddMember={async (identifier, role) => {
                    await addMember(activeRoom.id, { identifier, role });
                  }}
                  onUpdateRole={async (memberId, role) => {
                    await updateMemberRole(activeRoom.id, memberId, role);
                  }}
                  onRemoveMember={async (memberId) => {
                    await removeMember(activeRoom.id, memberId);
                  }}
                  onCreateInvitation={async (identifier, role) =>
                    createInvitation(activeRoom.id, { identifier, role })
                  }
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Footer Status Bar */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-border-subtle bg-surface px-3 font-mono text-[11px] text-content-muted">
        <div className="flex items-center gap-3">
          <span>{activeProject.name}</span>
          <span>
            Sync:{' '}
            {connectionStatus === 'connected' && crdtSynced
              ? 'Connected'
              : connectionStatus === 'connecting'
                ? 'Connecting'
                : 'Offline'}
          </span>
          <span>
            Session: {wsStatus}
          </span>
          <span>Live Cursors: {activeCollaborators.length}</span>
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className="hover:text-content-primary"
          >
            {leftOpen ? 'Hide Explorer' : 'Show Explorer'}
          </button>
          <button
            type="button"
            onClick={() => setBottomOpen((v) => !v)}
            className="hover:text-content-primary"
          >
            {bottomOpen ? 'Hide Logs' : 'Show Logs'}
          </button>
        </div>

        <div className="flex items-center gap-4">
          {selectedFile && (
            <>
              <span>
                Ln {cursorPos.line}, Col {cursorPos.column}
              </span>
              <span>{activeLineCount} lines</span>
              <span className="uppercase">{activeLang}</span>
            </>
          )}
          <span>{roomRole}</span>
        </div>
      </footer>
    </div>
  );
}
