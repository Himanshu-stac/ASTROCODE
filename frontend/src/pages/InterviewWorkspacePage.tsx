import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Flag,
  Lock,
  Play,
  Save,
  Send,
  Terminal,
} from 'lucide-react';
import { CodeEditorPane, type CodeEditorHandle } from '../components/ide/CodeEditorPane';
import { InterviewNotesPanel } from '../components/interview/InterviewNotesPanel';
import { InterviewProblemPanel } from '../components/interview/InterviewProblemPanel';
import {
  formatCountdown,
  InterviewTimerBanner,
} from '../components/interview/InterviewTimerBanner';

const InterviewSummaryModal = lazy(() =>
  import('../components/interview/InterviewSummaryModal').then((m) => ({
    default: m.InterviewSummaryModal,
  })),
);
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { useCodeExecution } from '../hooks/useCodeExecution';
import {
  compactDocumentState,
  controlInterviewTimer,
  createInterviewInvitation,
  createInterviewNote,
  deleteInterviewNote,
  endInterviewSession,
  extractApiError,
  fetchInterviewDetail,
  fetchInterviewSummary,
  submitInterviewSolution,
  updateInterviewProblem,
} from '../lib/api';
import { getInterviewWebSocketUrl } from '../lib/collaboration';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import type {
  ActiveCollaborator,
  CrdtConnectionStatus,
  InterviewDetail,
  InterviewRecommendation,
  InterviewReport,
  InterviewSubmission,
  TimerStatus,
} from '../types/api';

const INTERVIEW_LANGUAGES = [
  { key: 'java', label: 'Java' },
  { key: 'python', label: 'Python' },
  { key: 'cpp', label: 'C++' },
  { key: 'c', label: 'C' },
  { key: 'javascript', label: 'JavaScript' },
  { key: 'typescript', label: 'TypeScript' },
];

export function InterviewWorkspacePage() {
  const { interviewId } = useParams<{ interviewId: string }>();
  const { user, accessToken } = useAuthStore();
  const {
    files,
    draftContents,
    openProject,
    setDraftContent,
    saveFileContent,
    updateFileLanguage,
  } = useProjectStore();

  const [session, setSession] = useState<InterviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [timerBusy, setTimerBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [liveRemaining, setLiveRemaining] = useState(0);
  const [crdtStatus, setCrdtStatus] = useState<CrdtConnectionStatus>('connecting');
  const [collaborators, setCollaborators] = useState<ActiveCollaborator[]>([]);
  const [rightTab, setRightTab] = useState<'notes' | 'submissions'>('notes');
  const [showEndModal, setShowEndModal] = useState(false);
  const [endRecommendation, setEndRecommendation] =
    useState<InterviewRecommendation>('HIRE');
  const [endScore, setEndScore] = useState(8);
  const [endSummaryText, setEndSummaryText] = useState('');
  const [endingSession, setEndingSession] = useState(false);
  const [summaryReport, setSummaryReport] = useState<InterviewReport | null>(null);

  const editorHandleRef = useRef<CodeEditorHandle | null>(null);

  const loadSession = useCallback(async () => {
    if (!interviewId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const detail = await fetchInterviewDetail(interviewId);
      setSession(detail);
      setLiveRemaining(detail.remainingSeconds);
      if (detail.currentUserRole === 'CANDIDATE') {
        setRightTab('submissions');
      }
      await openProject(detail.projectId);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [interviewId, openProject]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  // Synchronized live countdown tick
  useEffect(() => {
    if (!session) return;
    setLiveRemaining(session.remainingSeconds);
    if (session.timerStatus !== 'RUNNING') return;

    const syncedAt = Date.now();
    const baseRemaining = session.remainingSeconds;
    const interval = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - syncedAt) / 1000);
      setLiveRemaining(Math.max(0, baseRemaining - elapsedSec));
    }, 500);

    return () => window.clearInterval(interval);
  }, [session?.timerStatus, session?.remainingSeconds, session?.timerStartedAt]);

  // Real-time interview WebSocket (timer, problem statement, participants, submissions, session end)
  useEffect(() => {
    if (!interviewId || !accessToken) return;
    const ws = new WebSocket(getInterviewWebSocketUrl(interviewId, accessToken));

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        const type = String(msg.type ?? '');
        if (type === 'INTERVIEW_TIMER_UPDATED') {
          const nextRemaining = Number(msg.remainingSeconds ?? 0);
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  timerStatus: msg.timerStatus as TimerStatus,
                  durationSeconds: Number(msg.durationSeconds ?? prev.durationSeconds),
                  remainingSeconds: nextRemaining,
                  timerStartedAt: (msg.timerStartedAt as string | null) ?? null,
                }
              : prev,
          );
          setLiveRemaining(nextRemaining);
        } else if (type === 'INTERVIEW_PROBLEM_UPDATED') {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  problemTitle: String(msg.problemTitle ?? prev.problemTitle),
                  problemDescription: String(msg.problemDescription ?? prev.problemDescription),
                  defaultLanguage: String(msg.defaultLanguage ?? prev.defaultLanguage),
                }
              : prev,
          );
        } else if (type === 'INTERVIEW_PARTICIPANT_JOINED') {
          void fetchInterviewDetail(interviewId)
            .then((fresh) => setSession(fresh))
            .catch(() => undefined);
        } else if (type === 'INTERVIEW_SUBMISSION_CREATED' && msg.submission) {
          const incoming = msg.submission as InterviewSubmission;
          setSession((prev) => {
            if (!prev) return prev;
            if (prev.submissions.some((s) => s.id === incoming.id)) return prev;
            return { ...prev, submissions: [incoming, ...prev.submissions] };
          });
        } else if (type === 'INTERVIEW_PRESENCE' && Array.isArray(msg.onlineUserIds)) {
          const onlineSet = new Set(msg.onlineUserIds.map(String));
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  participants: prev.participants.map((p) => ({
                    ...p,
                    online: onlineSet.has(p.userId),
                  })),
                }
              : prev,
          );
        } else if (type === 'INTERVIEW_ENDED') {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'COMPLETED',
                  timerStatus: 'ENDED',
                  endedAt: (msg.endedAt as string | null) ?? prev.endedAt,
                }
              : prev,
          );
          setStatusBanner('This interview session has been completed by the interviewer.');
        }
      } catch {
        // Ignore malformed WS events
      }
    };

    return () => {
      try {
        ws.close();
      } catch {
        // Ignore close failures
      }
    };
  }, [interviewId, accessToken]);

  const solutionFile = useMemo(() => {
    if (session?.solutionFileId) {
      const exact = files.find((f) => f.id === session.solutionFileId);
      if (exact) return exact;
    }
    return files.find((f) => f.nodeType === 'FILE') ?? null;
  }, [files, session?.solutionFileId]);

  const activeContent = solutionFile
    ? draftContents[solutionFile.id] ?? solutionFile.content
    : '';
  const activeLanguage = (solutionFile?.language || session?.defaultLanguage || 'java').toLowerCase();

  const {
    stdin,
    setStdin,
    executing,
    executionResult,
    executionError,
    runCode,
  } = useCodeExecution({
    projectId: session?.projectId,
    selectedFile: solutionFile,
    language: activeLanguage,
    sourceCode: activeContent,
  });

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas text-xs text-content-secondary">
        Loading interview workspace...
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas p-6">
        <Card className="w-full max-w-md border-status-error/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm text-status-error">
              <AlertCircle className="h-4 w-4" />
              Unable to Open Interview Room
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <p className="text-content-secondary">{loadError ?? 'Session unavailable.'}</p>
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

  const isInterviewer = session.currentUserRole === 'INTERVIEWER';
  const isCompleted = session.status === 'COMPLETED';
  const canEditCode = !isCompleted;

  const handleTimerAction = async (
    action: 'START' | 'PAUSE' | 'RESET' | 'ADD_TIME',
    extraMinutes?: number,
  ) => {
    if (!isInterviewer || timerBusy) return;
    setTimerBusy(true);
    setActionError(null);
    try {
      const updated = await controlInterviewTimer(session.id, action, extraMinutes);
      setSession(updated);
      setLiveRemaining(updated.remainingSeconds);
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setTimerBusy(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!isInterviewer) return;
    setActionError(null);
    try {
      let token = session.invitations.find((inv) => !inv.revoked)?.token;
      if (!token) {
        const createdInvite = await createInterviewInvitation(session.id, { expiresInHours: 72 });
        token = createdInvite.token;
        setSession((prev) =>
          prev ? { ...prev, invitations: [createdInvite, ...prev.invitations] } : prev,
        );
      }
      const inviteUrl = `${window.location.origin}/interviews/join/${token}`;
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      setStatusBanner(`Copied candidate invitation link (${session.roomCode})`);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch (err) {
      setActionError(extractApiError(err).message);
    }
  };

  const handleSaveCode = async () => {
    if (!solutionFile || !canEditCode) return;
    setActionError(null);
    try {
      const stateBase64 = editorHandleRef.current?.getEncodedStateBase64();
      await saveFileContent(solutionFile.id, activeContent);
      if (stateBase64) {
        try {
          await compactDocumentState(solutionFile.id, stateBase64, activeContent);
        } catch {
          // Non-fatal
        }
      }
      setStatusBanner(`Saved ${solutionFile.name}`);
    } catch (err) {
      setActionError(extractApiError(err).message);
    }
  };

  const handleSubmitSolution = async () => {
    if (!solutionFile || isCompleted || submitting) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await saveFileContent(solutionFile.id, activeContent);
      const created = await submitInterviewSolution(session.id, {
        language: activeLanguage,
        fileName: solutionFile.name,
        sourceCode: activeContent,
        stdin: stdin || undefined,
        executionStatus: executionResult?.status ?? undefined,
        stdout: executionResult?.stdout ?? undefined,
        stderr: executionResult?.stderr ?? undefined,
        compileOutput: executionResult?.compileOutput ?? undefined,
        executionTime: executionResult?.executionTime ?? undefined,
        memoryUsageKb: executionResult?.memoryUsageKb ?? undefined,
      });
      setSession((prev) => {
        if (!prev) return prev;
        if (prev.submissions.some((s) => s.id === created.id)) return prev;
        return { ...prev, submissions: [created, ...prev.submissions] };
      });
      setStatusBanner('Solution submitted successfully.');
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEndSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isInterviewer || endingSession) return;
    setEndingSession(true);
    setActionError(null);
    try {
      const report = await endInterviewSession(session.id, {
        recommendation: endRecommendation,
        overallScore: endScore,
        summaryText: endSummaryText.trim() || undefined,
      });
      setShowEndModal(false);
      setSummaryReport(report);
      const fresh = await fetchInterviewDetail(session.id);
      setSession(fresh);
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setEndingSession(false);
    }
  };

  const handleOpenSummary = async () => {
    setActionError(null);
    try {
      const report = await fetchInterviewSummary(session.id);
      setSummaryReport(report);
    } catch (err) {
      setActionError(extractApiError(err).message);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-content-primary">
      {/* Interview Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface px-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-content-secondary hover:bg-panel hover:text-content-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </Link>
          <span className="h-4 w-px bg-border-subtle" />
          <span className="truncate text-xs font-semibold text-content-primary">
            {session.title}
          </span>
          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            {session.roomCode}
          </span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
              isInterviewer
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
            }`}
          >
            {session.currentUserRole}
          </span>
          {isCompleted && (
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
              COMPLETED
            </span>
          )}
        </div>

        <InterviewTimerBanner
          timerStatus={session.timerStatus}
          remainingSeconds={liveRemaining}
          durationSeconds={session.durationSeconds}
          isInterviewer={isInterviewer}
          isCompleted={isCompleted}
          busy={timerBusy}
          onTimerAction={(action, mins) => void handleTimerAction(action, mins)}
        />

        <div className="flex items-center gap-1.5">
          {isInterviewer && !isCompleted && (
            <button
              type="button"
              onClick={() => void handleCopyInviteLink()}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
            >
              {copiedInvite ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedInvite ? 'Copied Link' : 'Invite Candidate'}
            </button>
          )}

          {!isCompleted && (
            <button
              type="button"
              onClick={() => void handleSubmitSolution()}
              disabled={submitting || !solutionFile}
              className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Submitting...' : 'Submit Solution'}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleOpenSummary()}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Summary
          </button>

          {isInterviewer && !isCompleted && (
            <button
              type="button"
              onClick={() => setShowEndModal(true)}
              className="inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500"
            >
              <Flag className="h-3.5 w-3.5" />
              End Interview
            </button>
          )}
        </div>
      </header>

      {(actionError || statusBanner) && (
        <div
          className={`flex items-center justify-between border-b px-4 py-1.5 text-xs ${
            actionError
              ? 'border-rose-500/30 bg-rose-950/40 text-rose-200'
              : 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
          }`}
        >
          <span>{actionError ?? statusBanner}</span>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setStatusBanner(null);
            }}
            className="text-[11px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Dedicated 3-Column Interview Layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Problem Statement & Participants */}
        <div className="w-72 shrink-0 overflow-hidden lg:w-80">
          <InterviewProblemPanel
            problemTitle={session.problemTitle}
            problemDescription={session.problemDescription}
            defaultLanguage={session.defaultLanguage}
            participants={session.participants}
            isInterviewer={isInterviewer}
            isCompleted={isCompleted}
            onUpdateProblem={async (payload) => {
              const updated = await updateInterviewProblem(session.id, payload);
              setSession(updated);
              setStatusBanner('Problem statement updated live.');
            }}
          />
        </div>

        {/* Center: Shared Editor + Language Switcher + Code Execution Output */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono text-slate-200">
                {solutionFile?.name ?? 'Solution'}
              </span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                CRDT: {crdtStatus}
              </span>
              {collaborators.length > 0 && (
                <span className="text-[11px] text-cyan-300">
                  {collaborators.length} remote cursor{collaborators.length === 1 ? '' : 's'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Interview editor language"
                value={activeLanguage}
                disabled={!canEditCode || !solutionFile}
                onChange={(e) => {
                  if (solutionFile) {
                    void updateFileLanguage(solutionFile.id, e.target.value);
                  }
                }}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
              >
                {INTERVIEW_LANGUAGES.map((lang) => (
                  <option key={lang.key} value={lang.key}>
                    {lang.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleSaveCode()}
                disabled={!canEditCode || !solutionFile}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>

              <button
                type="button"
                onClick={() => void runCode()}
                disabled={executing || !solutionFile}
                className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {executing ? 'Running...' : 'Run Code'}
              </button>
            </div>
          </div>

          <div className="relative min-h-0 flex-1 bg-canvas">
            {solutionFile ? (
              <CodeEditorPane
                key={solutionFile.id}
                ref={editorHandleRef}
                fileId={solutionFile.id}
                initialContent={solutionFile.content}
                language={activeLanguage}
                value={activeContent}
                theme="vs-dark"
                fontSize={14}
                minimapEnabled={false}
                readOnly={!canEditCode}
                accessToken={accessToken}
                currentUser={
                  user
                    ? {
                        id: user.id,
                        username: user.username,
                        fullName: user.fullName,
                        role: session.currentUserRole,
                      }
                    : null
                }
                onChange={(nextVal) => setDraftContent(solutionFile.id, nextVal)}
                onCursorChange={() => undefined}
                onConnectionChange={setCrdtStatus}
                onSyncedChange={() => undefined}
                onCollaboratorsChange={setCollaborators}
                onSaveShortcut={() => void handleSaveCode()}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Initializing shared interview workspace file...
              </div>
            )}
          </div>

          {/* Execution Input / Output Dock */}
          <div className="flex h-48 shrink-0 flex-col border-t border-slate-800 bg-slate-950/90">
            <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                Execution Output
              </span>
              {executionResult && (
                <span className="text-[11px] text-slate-300">
                  {executionResult.status}
                  {executionResult.executionTime ? ` • ${executionResult.executionTime}s` : ''}
                  {executionResult.memoryUsageKb !== null
                    ? ` • ${executionResult.memoryUsageKb} KB`
                    : ''}
                </span>
              )}
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-0 md:grid-cols-3">
              <div className="flex flex-col border-b border-slate-800 p-2 md:border-b-0 md:border-r">
                <label className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                  Custom Stdin
                </label>
                <textarea
                  value={stdin}
                  onChange={(e) => setStdin(e.target.value)}
                  placeholder="Optional test input..."
                  className="flex-1 resize-none rounded border border-slate-800 bg-slate-900 p-1.5 font-mono text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="overflow-auto p-2 font-mono text-xs md:col-span-2">
                {executionError && (
                  <p className="text-rose-400">{executionError}</p>
                )}
                {!executionError && !executionResult && (
                  <p className="text-slate-500">
                    Click &ldquo;Run Code&rdquo; to compile and execute the active solution.
                  </p>
                )}
                {executionResult && (
                  <div className="space-y-1.5">
                    {executionResult.compileOutput && (
                      <pre className="whitespace-pre-wrap text-amber-300">
                        {executionResult.compileOutput}
                      </pre>
                    )}
                    {executionResult.stderr && (
                      <pre className="whitespace-pre-wrap text-rose-300">
                        {executionResult.stderr}
                      </pre>
                    )}
                    {executionResult.stdout && (
                      <pre className="whitespace-pre-wrap text-emerald-300">
                        {executionResult.stdout}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Submissions + Interviewer-Only Private Notes */}
        <aside className="flex w-72 shrink-0 flex-col overflow-hidden border-l border-slate-800 bg-surface lg:w-80">
          <div className="flex border-b border-slate-800 bg-canvas p-1 text-xs">
            {isInterviewer && (
              <button
                type="button"
                onClick={() => setRightTab('notes')}
                className={`flex flex-1 items-center justify-center gap-1 rounded py-1.5 font-medium ${
                  rightTab === 'notes'
                    ? 'bg-panel text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Lock className="h-3 w-3" />
                Private Notes ({session.notes.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setRightTab('submissions')}
              className={`flex flex-1 items-center justify-center gap-1 rounded py-1.5 font-medium ${
                rightTab === 'submissions'
                  ? 'bg-panel text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <CheckCircle2 className="h-3 w-3" />
              Submissions ({session.submissions.length})
            </button>
          </div>

          {isInterviewer && rightTab === 'notes' ? (
            <InterviewNotesPanel
              notes={session.notes}
              onAddNote={async (category, content) => {
                const created = await createInterviewNote(session.id, category, content);
                setSession((prev) =>
                  prev ? { ...prev, notes: [created, ...prev.notes] } : prev,
                );
              }}
              onDeleteNote={async (noteId) => {
                await deleteInterviewNote(session.id, noteId);
                setSession((prev) =>
                  prev
                    ? { ...prev, notes: prev.notes.filter((n) => n.id !== noteId) }
                    : prev,
                );
              }}
            />
          ) : (
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
              {session.submissions.length === 0 ? (
                <div className="rounded border border-dashed border-slate-800 p-4 text-center text-slate-500">
                  No solutions submitted yet.
                </div>
              ) : (
                session.submissions.map((sub, idx) => (
                  <div
                    key={sub.id}
                    className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-emerald-300">
                        #{session.submissions.length - idx} &bull; {sub.language}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Elapsed {formatCountdown(sub.elapsedSeconds)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">
                      @{sub.submittedByUsername} &bull; {sub.fileName}
                    </p>
                    {sub.executionStatus && (
                      <p className="mt-0.5 text-[11px] text-indigo-300">{sub.executionStatus}</p>
                    )}
                    <pre className="mt-2 max-h-32 overflow-auto rounded border border-slate-800 bg-slate-950 p-1.5 font-mono text-[11px] text-slate-200">
                      {sub.sourceCode}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}
        </aside>
      </div>

      {/* End Interview Modal (Interviewer Only) */}
      {showEndModal && isInterviewer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="End Interview Session"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleEndSession}
            className="w-full max-w-md space-y-3.5 rounded-xl border border-slate-800 bg-slate-900 p-5 text-xs shadow-2xl"
          >
            <h2 className="text-sm font-semibold text-slate-100">
              Complete Interview &amp; Record Evaluation
            </h2>
            <p className="text-slate-400">
              Ending the interview stops the timer, locks candidate editing, and compiles the
              session summary report.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-slate-300">Recommendation</label>
                <select
                  value={endRecommendation}
                  onChange={(e) => setEndRecommendation(e.target.value as InterviewRecommendation)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                >
                  <option value="STRONG_HIRE">Strong Hire</option>
                  <option value="HIRE">Hire</option>
                  <option value="LEAN_HIRE">Lean Hire</option>
                  <option value="NO_HIRE">No Hire</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Overall Score (1-10)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={endScore}
                  onChange={(e) => setEndScore(Number(e.target.value) || 1)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-slate-300">Final Summary (Private)</label>
              <textarea
                rows={3}
                value={endSummaryText}
                onChange={(e) => setEndSummaryText(e.target.value)}
                placeholder="Strengths, growth areas, hiring signal..."
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowEndModal(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={endingSession}>
                End &amp; Generate Summary
              </Button>
            </div>
          </form>
        </div>
      )}

      {summaryReport && (
        <Suspense fallback={null}>
          <InterviewSummaryModal report={summaryReport} onClose={() => setSummaryReport(null)} />
        </Suspense>
      )}
    </div>
  );
}
