import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  FileCode2,
  LogOut,
  MessageSquare,
  PowerOff,
  Radio,
  Shield,
  Users,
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
import { compactDocumentState, extractApiError } from '../lib/api';
import { analyzeProblems, buildFilePath, type EditorProblem } from '../lib/codeUtils';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import { useRoomStore } from '../store/useRoomStore';
import type { ActiveCollaborator, CrdtConnectionStatus, ProjectFileNode } from '../types/api';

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
  const [rightTab, setRightTab] = useState<'chat' | 'participants'>('chat');
  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('terminal');

  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });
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

  useEffect(() => {
    if (!roomId || !user) return;
    let cancelled = false;

    void loadRoomDetail(roomId)
      .then(async (detail) => {
        if (cancelled) return;
        await openProject(detail.room.projectId);
        if (!cancelled && detail.room.status === 'ACTIVE') {
          connectRoomSocket(detail.room.id, user.id);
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
    user,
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
    } catch (err) {
      appendLog('error', `Save failed: ${extractApiError(err).message}`);
    }
  }, [selectedFile, canEdit, saveFileContent, appendLog]);

  useEffect(() => {
    if (!autoSaveEnabled || !canEdit || !selectedFile) return;
    if (activeDraftContent === selectedFile.content) return;

    const targetId = selectedFile.id;
    const targetName = selectedFile.name;
    const timer = window.setTimeout(() => {
      void saveFileContent(targetId, activeDraftContent)
        .then(() => appendLog('success', `Auto-saved ${targetName}`))
        .catch((err) => appendLog('error', `Auto-save failed: ${extractApiError(err).message}`));
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [autoSaveEnabled, canEdit, selectedFile, activeDraftContent, saveFileContent, appendLog]);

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

      {(actionError || closedReason) && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-status-warning/40 bg-status-warning/10 px-4 py-1.5 text-xs text-status-warning"
        >
          <span>{closedReason || actionError}</span>
          {!closedReason && (
            <button type="button" onClick={() => setActionError(null)} className="underline">
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Main Split Area */}
      <div className="flex flex-1 overflow-hidden">
        {leftOpen && (
          <div className="w-64 shrink-0 overflow-hidden">
            <IdeLeftSidebar
              activeTab={leftTab}
              onTabChange={setLeftTab}
              files={files}
              selectedFileId={selectedFileId}
              draftContents={draftContents}
              canEdit={canEdit}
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
                ref={editorHandleRef}
                fileId={selectedFile.id}
                roomId={activeRoom.id}
                initialContent={selectedFile.content}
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
                onClearOutput={() => setOutputLines([])}
                onSelectProblem={handleSelectProblem}
                onCollapse={() => setBottomOpen(false)}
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
            CRDT:{' '}
            {connectionStatus === 'connected' && crdtSynced
              ? 'Synced'
              : connectionStatus === 'connecting'
                ? 'Connecting'
                : 'Offline'}
          </span>
          <span>
            Room WS: {wsStatus}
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
