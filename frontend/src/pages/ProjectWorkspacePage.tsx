import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, FileCode2 } from 'lucide-react';
import { Navbar } from '../components/layout/Navbar';
import { CodeEditorPane, type CodeEditorHandle } from '../components/ide/CodeEditorPane';
import { EditorTabs } from '../components/ide/EditorTabs';
import { IdeBottomPanel, type BottomPanelTab, type WorkspaceLogEntry } from '../components/ide/IdeBottomPanel';
import { IdeLeftSidebar, type LeftSidebarTab } from '../components/ide/IdeLeftSidebar';
import { IdeRightSidebar, type RightSidebarTab } from '../components/ide/IdeRightSidebar';
import { IdeTopToolbar } from '../components/ide/IdeTopToolbar';
import { detectLanguageKey } from '../components/project/FileIcon';
import {
  CollaboratorsModal,
  DeleteProjectModal,
  RenameProjectModal,
} from '../components/project/ProjectModals';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { compactDocumentState, createProjectVersion, extractApiError } from '../lib/api';
import { analyzeProblems, buildFilePath, type EditorProblem } from '../lib/codeUtils';
import { useCodeExecution } from '../hooks/useCodeExecution';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import type { ActiveCollaborator, CrdtConnectionStatus, ProjectFileNode } from '../types/api';

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour12: false });
}

export function ProjectWorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>();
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
    members,
    files,
    activeProjectLoading,
    activeProjectError,
    selectedFileId,
    openTabIds,
    draftContents,
    savingFileIds,
    saveErrors,
    openProject,
    selectFile,
    closeTab,
    setDraftContent,
    clearActiveProject,
    updateProject,
    deleteProject,
    updateCollaboratorRole,
    removeCollaborator,
    createNode,
    renameNode,
    saveFileContent,
    updateFileLanguage,
    deleteNode,
  } = useProjectStore();

  const editorHandleRef = useRef<CodeEditorHandle | null>(null);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(272);
  const [rightWidth, setRightWidth] = useState(280);
  const [bottomHeight, setBottomHeight] = useState(185);

  const [leftTab, setLeftTab] = useState<LeftSidebarTab>('explorer');
  const [rightTab, setRightTab] = useState<RightSidebarTab>('ai');
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [versionRefreshKey, setVersionRefreshKey] = useState(0);
  const autoCheckpointTimerRef = useRef<number | null>(null);
  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('terminal');

  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });
  const [selectedCode, setSelectedCode] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<CrdtConnectionStatus>('disconnected');
  const [crdtSynced, setCrdtSynced] = useState(false);
  const [activeCollaborators, setActiveCollaborators] = useState<ActiveCollaborator[]>([]);

  const [collabOpen, setCollabOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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
    if (projectId) {
      void openProject(projectId).then(() => {
        appendLog('info', `Loaded project workspace ${projectId}`);
      });
    }
    return () => {
      clearActiveProject();
    };
  }, [projectId, openProject, clearActiveProject, appendLog]);

  useEffect(() => {
    setSelectedCode('');
  }, [selectedFileId]);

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

  const canEdit =
    activeProject?.currentUserRole === 'OWNER' || activeProject?.currentUserRole === 'EDITOR';
  const isOwner = activeProject?.currentUserRole === 'OWNER';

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

  const scheduleAutoCheckpoint = useCallback(() => {
    if (!activeProject || !canEdit) return;
    if (autoCheckpointTimerRef.current !== null) {
      window.clearTimeout(autoCheckpointTimerRef.current);
    }
    const targetProjectId = activeProject.id;
    autoCheckpointTimerRef.current = window.setTimeout(() => {
      void createProjectVersion(targetProjectId, 'Auto-saved workspace changes', true)
        .then((res) => {
          if (res.created) {
            setVersionRefreshKey((k) => k + 1);
          }
        })
        .catch(() => {
          // Non-fatal; debounced/manual checkpoints handle recovery
        });
    }, 20000);
  }, [activeProject, canEdit]);

  useEffect(() => {
    return () => {
      if (autoCheckpointTimerRef.current !== null) {
        window.clearTimeout(autoCheckpointTimerRef.current);
      }
    };
  }, []);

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
        appendLog('success', `Synchronized workspace to version v${versionNumber}`);
      } else {
        appendLog('info', 'Workspace resynchronized after version restore');
      }
    },
    [activeProject, openProject, appendLog],
  );

  const persistFileAndCompact = useCallback(
    async (fileId: string, fileName: string, content: string) => {
      const stateBase64 = editorHandleRef.current?.getEncodedStateBase64();
      await saveFileContent(fileId, content);
      if (stateBase64) {
        try {
          await compactDocumentState(fileId, stateBase64, content);
        } catch {
          // Non-fatal; debounced WebSocket batches already persist CRDT updates
        }
      }
      appendLog('success', `Saved ${fileName}`);
      scheduleAutoCheckpoint();
    },
    [saveFileContent, appendLog, scheduleAutoCheckpoint],
  );

  const handleSaveActiveFile = useCallback(async () => {
    if (!selectedFile || !canEdit) return;
    const latestDraft = useProjectStore.getState().draftContents[selectedFile.id];
    const currentText = latestDraft ?? selectedFile.content;
    if (currentText === selectedFile.content) return;
    try {
      await persistFileAndCompact(selectedFile.id, selectedFile.name, currentText);
    } catch (err) {
      appendLog('error', `Failed to save ${selectedFile.name}: ${extractApiError(err).message}`);
    }
  }, [selectedFile, canEdit, persistFileAndCompact, appendLog]);

  // Debounced auto-save for active file
  useEffect(() => {
    if (!autoSaveEnabled || !canEdit || !selectedFile) return;
    if (activeDraftContent === selectedFile.content) return;

    const targetId = selectedFile.id;
    const targetName = selectedFile.name;
    const timer = window.setTimeout(() => {
      const stateBase64 = editorHandleRef.current?.getEncodedStateBase64();
      void saveFileContent(targetId, activeDraftContent)
        .then(async () => {
          if (stateBase64) {
            try {
              await compactDocumentState(targetId, stateBase64, activeDraftContent);
            } catch {
              // Non-fatal
            }
          }
          appendLog('success', `Auto-saved ${targetName}`);
          scheduleAutoCheckpoint();
        })
        .catch((err) => {
          appendLog('error', `Auto-save failed for ${targetName}: ${extractApiError(err).message}`);
        });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [autoSaveEnabled, canEdit, selectedFile, activeDraftContent, saveFileContent, appendLog]);

  const handleSelectFile = useCallback(
    (fileId: string, line?: number) => {
      if (autoSaveEnabled && canEdit && selectedFile && selectedFile.id !== fileId) {
        const prevDraft = useProjectStore.getState().draftContents[selectedFile.id];
        if (prevDraft !== undefined && prevDraft !== selectedFile.content) {
          void saveFileContent(selectedFile.id, prevDraft);
        }
      }
      selectFile(fileId);
      if (line !== undefined) {
        window.setTimeout(() => {
          editorHandleRef.current?.revealLine(line);
        }, 40);
      }
    },
    [autoSaveEnabled, canEdit, selectedFile, saveFileContent, selectFile],
  );

  // Global IDE keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveActiveFile();
      } else if (mod && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setLeftOpen((prev) => !prev);
      } else if (mod && event.key === '`') {
        event.preventDefault();
        setBottomOpen((prev) => !prev);
      } else if (mod && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setLeftOpen(true);
        setLeftTab('search');
      } else if (event.altKey && event.key.toLowerCase() === 'w') {
        if (selectedFileId) {
          event.preventDefault();
          closeTab(selectedFileId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveActiveFile, selectedFileId, closeTab]);

  const startResizeLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const onMove = (moveEvent: MouseEvent) => {
      setLeftWidth(Math.min(480, Math.max(180, startW + (moveEvent.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeRight = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (moveEvent: MouseEvent) => {
      setRightWidth(Math.min(440, Math.max(200, startW - (moveEvent.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeBottom = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = bottomHeight;
    const onMove = (moveEvent: MouseEvent) => {
      setBottomHeight(Math.min(420, Math.max(110, startH - (moveEvent.clientY - startY))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSelectProblem = (problem: EditorProblem) => {
    handleSelectFile(problem.fileId, problem.line);
  };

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

  if (activeProjectLoading) {
    return (
      <div className="flex h-screen flex-col bg-canvas text-content-primary">
        <Navbar />
        <div className="flex flex-1 items-center justify-center text-xs text-content-secondary">
          Loading project workspace...
        </div>
      </div>
    );
  }

  if (activeProjectError || !activeProject) {
    return (
      <div className="flex h-screen flex-col bg-canvas text-content-primary">
        <Navbar />
        <div className="flex flex-1 items-center justify-center p-6">
          <Card variant="surface" className="w-full max-w-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-status-error">
                <AlertCircle className="h-5 w-5" />
                Project Unavailable
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs leading-relaxed text-content-secondary">
                {activeProjectError ||
                  'You do not have permission to access this project or it no longer exists.'}
              </p>
              <Link to="/dashboard">
                <Button size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
                  Back to Dashboard
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const activeSaveError = selectedFile ? saveErrors[selectedFile.id] : '';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-content-primary">
      {/* Top IDE Toolbar */}
      <IdeTopToolbar
        project={activeProject}
        memberCount={members.length}
        connectionStatus={connectionStatus}
        crdtSynced={crdtSynced}
        activeCollaborators={activeCollaborators}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        bottomOpen={bottomOpen}
        onToggleLeft={() => setLeftOpen((prev) => !prev)}
        onToggleRight={() => setRightOpen((prev) => !prev)}
        onToggleBottom={() => setBottomOpen((prev) => !prev)}
        onOpenCollaborators={() => setCollabOpen(true)}
        onRunCode={() => void runCode()}
        executing={executing}
        onRenameProject={() => setRenameOpen(true)}
        onDeleteProject={() => setDeleteOpen(true)}
      />

      {(actionError || activeSaveError) && (
        <div
          role="alert"
          className="border-b border-status-error/40 bg-status-error/10 px-4 py-1.5 text-xs text-status-error"
        >
          {actionError || activeSaveError}
        </div>
      )}

      {/* Main 3-Column + Bottom IDE Shell */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar */}
        {leftOpen && (
          <>
            <div style={{ width: `${leftWidth}px` }} className="shrink-0 overflow-hidden">
              <IdeLeftSidebar
                activeTab={leftTab}
                onTabChange={setLeftTab}
                projectId={activeProject.id}
                files={files}
                draftContents={draftContents}
                versionRefreshKey={versionRefreshKey}
                onVersionRestored={handleVersionRestored}
                selectedFileId={selectedFileId}
                canEdit={canEdit}
                onSelectFile={handleSelectFile}
                onLogEvent={appendLog}
                onCreateNode={async (parentId, nodeType, name) => {
                  try {
                    const created = await createNode(activeProject.id, {
                      parentId,
                      nodeType,
                      name,
                      content: '',
                    });
                    if (created) {
                      appendLog('success', `Created ${nodeType.toLowerCase()} ${created.name}`);
                    }
                  } catch (err) {
                    throw new Error(extractApiError(err).message);
                  }
                }}
                onRenameNode={async (fileId, name) => {
                  try {
                    const renamed = await renameNode(fileId, name);
                    if (renamed) {
                      appendLog('info', `Renamed item to ${renamed.name}`);
                    }
                  } catch (err) {
                    throw new Error(extractApiError(err).message);
                  }
                }}
                onDeleteNode={async (node) => {
                  setActionError(null);
                  try {
                    await deleteNode(activeProject.id, node.id);
                    appendLog('info', `Deleted ${node.name}`);
                  } catch (err) {
                    setActionError(extractApiError(err).message);
                  }
                }}
              />
            </div>

            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize left sidebar"
              onMouseDown={startResizeLeft}
              className="w-1 shrink-0 cursor-col-resize bg-border-subtle transition-colors hover:bg-accent-primary"
            />
          </>
        )}

        {/* Center Editor + Bottom Panel */}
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
            onSelectTab={(id) => handleSelectFile(id)}
            onCloseTab={(id) => closeTab(id)}
            onLanguageChange={(fileId, lang) => {
              void updateFileLanguage(fileId, lang)
                .then(() => appendLog('info', `Language set to ${lang}`))
                .catch((err) => setActionError(extractApiError(err).message));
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
              <ErrorBoundary compact fallbackTitle="Editor failed to render">
                <CodeEditorPane
                  key={`${selectedFile.id}-${editorEpoch}`}
                  ref={editorHandleRef}
                  fileId={selectedFile.id}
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
                          role: activeProject.currentUserRole,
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
              </ErrorBoundary>
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <FileCode2 className="h-10 w-10 text-content-muted" />
                <p className="mt-3 text-sm font-medium text-content-primary">No file open</p>
                <p className="mt-1 max-w-xs text-xs text-content-secondary">
                  Select a file from the explorer or create a new file to start editing.
                </p>
              </div>
            )}
          </div>

          {bottomOpen && (
            <>
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize bottom panel"
                onMouseDown={startResizeBottom}
                className="h-1 shrink-0 cursor-row-resize bg-border-subtle transition-colors hover:bg-accent-primary"
              />
              <div style={{ height: `${bottomHeight}px` }} className="shrink-0 overflow-hidden">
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
            </>
          )}
        </div>

        {/* Right Sidebar */}
        {rightOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right sidebar"
              onMouseDown={startResizeRight}
              className="w-1 shrink-0 cursor-col-resize bg-border-subtle transition-colors hover:bg-accent-primary"
            />
            <div style={{ width: `${rightWidth}px` }} className="shrink-0 overflow-hidden">
              <IdeRightSidebar
                activeTab={rightTab}
                onTabChange={setRightTab}
                projectId={activeProject.id}
                selectedFile={selectedFile}
                activeLanguage={activeLang}
                selectedCode={selectedCode}
                fileContent={activeDraftContent}
                compilationError={
                  executionResult?.compileOutput || executionResult?.stderr || executionError || undefined
                }
                members={members}
                activeCollaborators={activeCollaborators}
                currentUserId={user?.id}
                isOwner={isOwner}
                onManageCollaborators={() => setCollabOpen(true)}
              />
            </div>
          </>
        )}
      </div>

      {/* IDE Status Bar */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-border-subtle bg-surface px-3 font-mono text-[11px] text-content-muted">
        <div className="flex items-center gap-3">
          <span className="text-content-secondary">ASTROCODE IDE</span>
          <span>
            {connectionStatus === 'connected' && crdtSynced
              ? 'Sync: Connected'
              : connectionStatus === 'connecting'
                ? 'Sync: Connecting'
                : 'Sync: Offline'}
          </span>
          <button
            type="button"
            onClick={() => {
              setBottomOpen(true);
              setBottomTab('problems');
            }}
            className="hover:text-content-primary"
          >
            Problems: {problems.length}
          </button>
          {!canEdit && (
            <Badge variant="default" className="py-0 text-[10px]">
              Read-only (Viewer)
            </Badge>
          )}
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
          <span>UTF-8</span>
          <span>{editorTheme === 'vs-dark' ? 'Dark' : 'Light'}</span>
        </div>
      </footer>

      {/* Project Modals */}
      <CollaboratorsModal
        open={collabOpen}
        onClose={() => setCollabOpen(false)}
        project={activeProject}
        members={members}
        onUpdateCollaboratorRole={(memberId, role) =>
          updateCollaboratorRole(activeProject.id, memberId, role)
        }
        onRemoveCollaborator={(memberId) => removeCollaborator(activeProject.id, memberId)}
      />

      <RenameProjectModal
        project={renameOpen ? activeProject : null}
        onClose={() => setRenameOpen(false)}
        onRename={updateProject}
      />

      <DeleteProjectModal
        project={deleteOpen ? activeProject : null}
        onClose={() => setDeleteOpen(false)}
        onConfirmDelete={async (id) => {
          await deleteProject(id);
          navigate('/dashboard', { replace: true });
        }}
      />
    </div>
  );
}
