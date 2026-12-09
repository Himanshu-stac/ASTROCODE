import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Bot,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Flag,
  FlaskConical,
  Lock,
  MessageSquare,
  PauseCircle,
  Play,
  PlayCircle,
  Save,
  Send,
  Settings,
  ShieldOff,
  Terminal,
  Video,
} from 'lucide-react';
import { CodeEditorPane, type CodeEditorHandle } from '../components/ide/CodeEditorPane';
import { InterviewAssessmentPanel } from '../components/interview/InterviewAssessmentPanel';
import { InterviewEvaluationPanel } from '../components/interview/InterviewEvaluationPanel';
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

const MeetingStage = lazy(() =>
  import('../components/rtc/MeetingStage').then((m) => ({
    default: m.MeetingStage,
  })),
);

import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { useCodeExecution } from '../hooks/useCodeExecution';
import { useWebRtcCall } from '../hooks/useWebRtcCall';
import * as api from '../lib/api';
import {
  compactDocumentState,
  controlInterviewLifecycle,
  controlInterviewTimer,
  createInterviewInvitation,
  createInterviewNote,
  deleteInterviewNote,
  deleteInterviewTestCase,
  endInterviewSession,
  extractApiError,
  fetchInterviewDetail,
  fetchInterviewSummary,
  requestInterviewAiEvaluation,
  revokeInterviewInvitation,
  runInterviewTests,
  sendInterviewAiAssist,
  sendInterviewChat,
  submitInterviewSolution,
  updateInterviewEvaluation,
  updateInterviewProblem,
  updateInterviewSettings,
  addInterviewTestCase,
} from '../lib/api';
import type { RtcSignalMessage } from '../lib/rtc/RtcTransport';
import { getInterviewWebSocketUrl } from '../lib/collaboration';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import type {
  ActiveCollaborator,
  ChatMessage,
  CrdtConnectionStatus,
  InterviewChatMessage,
  InterviewDetail,
  InterviewDifficulty,
  InterviewRecommendation,
  InterviewReport,
  InterviewStatus,
  InterviewSubmission,
  InterviewTestCase,
  InterviewTestSuiteRun,
  RoomRole,
  RoomSummary,
  RoomWsStatus,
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

type RightTab = 'notes' | 'evaluation' | 'submissions' | 'chat' | 'ai';
type BottomTab = 'output' | 'tests';

export function InterviewWorkspacePage() {
  const { interviewId } = useParams<{ interviewId: string }>();
  const { editorTheme } = useAppStore();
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
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showManageDrawer, setShowManageDrawer] = useState(false);

  const [liveRemaining, setLiveRemaining] = useState(0);
  const [crdtStatus, setCrdtStatus] = useState<CrdtConnectionStatus>('connecting');
  const [wsStatus, setWsStatus] = useState<RoomWsStatus>('connecting');
  const [wsReconnecting, setWsReconnecting] = useState(false);
  const [collaborators, setCollaborators] = useState<ActiveCollaborator[]>([]);
  const [rightTab, setRightTab] = useState<RightTab>('notes');
  const [bottomTab, setBottomTab] = useState<BottomTab>('output');

  const [runningTests, setRunningTests] = useState(false);
  const [lastTestRun, setLastTestRun] = useState<InterviewTestSuiteRun | null>(null);

  const [chatMessages, setChatMessages] = useState<InterviewChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const [candidateAiPrompt, setCandidateAiPrompt] = useState('');
  const [candidateAiReply, setCandidateAiReply] = useState<string | null>(null);
  const [candidateAiBusy, setCandidateAiBusy] = useState(false);
  const [candidateAiError, setCandidateAiError] = useState<string | null>(null);

  const [showEndModal, setShowEndModal] = useState(false);
  const [endRecommendation, setEndRecommendation] =
    useState<InterviewRecommendation>('HIRE');
  const [endScore, setEndScore] = useState(8);
  const [endSummaryText, setEndSummaryText] = useState('');
  const [endingSession, setEndingSession] = useState(false);
  const [summaryReport, setSummaryReport] = useState<InterviewReport | null>(null);
  const [showCallStage, setShowCallStage] = useState(false);

  const editorHandleRef = useRef<CodeEditorHandle | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const rtcListenersRef = useRef<Set<(signal: RtcSignalMessage) => void>>(new Set());

  const sendInterviewWsFrame = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const registerInterviewRtcListener = useCallback(
    (listener: (signal: RtcSignalMessage) => void) => {
      rtcListenersRef.current.add(listener);
      return () => {
        rtcListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const customRtcChannel = useMemo(
    () => ({
      loadRtcConfig: (id: string) =>
        typeof api.fetchInterviewRtcConfig === 'function'
          ? api.fetchInterviewRtcConfig(id).catch(() => ({
              mode: 'mesh',
              maxMeshParticipants: 4,
              sfuConfigured: false,
              livekitUrl: null,
              iceServers: [],
            }))
          : Promise.resolve({
              mode: 'mesh',
              maxMeshParticipants: 4,
              sfuConfigured: false,
              livekitUrl: null,
              iceServers: [],
            }),
      loadCallParticipants: (id: string) =>
        typeof api.fetchInterviewCallParticipants === 'function'
          ? api.fetchInterviewCallParticipants(id).catch(() => [])
          : Promise.resolve([]),
      sendWsFrame: sendInterviewWsFrame,
      registerSignalListener: registerInterviewRtcListener,
    }),
    [sendInterviewWsFrame, registerInterviewRtcListener],
  );

  const rtcCall = useWebRtcCall({
    roomId: session?.id,
    currentUser: user ? { id: user.id, username: user.username, fullName: user.fullName } : null,
    customChannel: customRtcChannel,
  });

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
      if (typeof api.fetchInterviewChat === 'function') {
        void api.fetchInterviewChat(interviewId).then(setChatMessages).catch(() => undefined);
      }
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

  // Real-time auto-reconnecting interview WebSocket
  useEffect(() => {
    if (!interviewId || !accessToken) return;
    let disposed = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let hadConnectedOnce = false;

    const connect = () => {
      if (disposed) return;
      setWsStatus('connecting');
      setWsReconnecting(reconnectAttempt > 0);
      const ws = new WebSocket(getInterviewWebSocketUrl(interviewId, accessToken));
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        const isReconnect = hadConnectedOnce;
        hadConnectedOnce = true;
        reconnectAttempt = 0;
        setWsStatus('connected');
        setWsReconnecting(false);

        if (isReconnect) {
          rtcListenersRef.current.forEach((fn) => fn({ type: 'WS_RECONNECTED' } as RtcSignalMessage));
          void fetchInterviewDetail(interviewId)
            .then((fresh) => {
              setSession(fresh);
              setLiveRemaining(fresh.remainingSeconds);
            })
            .catch(() => undefined);
          if (typeof api.fetchInterviewChat === 'function') {
            void api.fetchInterviewChat(interviewId).then(setChatMessages).catch(() => undefined);
          }
        }

        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'PING' }));
            } catch {
              // Ignore ping failure
            }
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          const type = String(msg.type ?? '');

          if (
            type === 'CALL_STATE' ||
            type === 'CALL_PEER_JOINED' ||
            type === 'CALL_PEER_LEFT' ||
            type === 'CALL_MEDIA_STATE' ||
            type === 'RTC_OFFER' ||
            type === 'RTC_ANSWER' ||
            type === 'RTC_ICE_CANDIDATE'
          ) {
            rtcListenersRef.current.forEach((fn) => fn(msg as unknown as RtcSignalMessage));
            return;
          }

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
          } else if (type === 'INTERVIEW_LIFECYCLE_UPDATED') {
            const nextStatus = msg.status as InterviewStatus;
            const nextRemaining = Number(msg.remainingSeconds ?? 0);
            setSession((prev) =>
              prev
                ? {
                    ...prev,
                    status: nextStatus,
                    timerStatus: (msg.timerStatus as TimerStatus) ?? prev.timerStatus,
                    remainingSeconds: nextRemaining,
                    scheduledAt: (msg.scheduledAt as string | null) ?? prev.scheduledAt,
                    startedAt: (msg.startedAt as string | null) ?? prev.startedAt,
                    endedAt: (msg.endedAt as string | null) ?? prev.endedAt,
                  }
                : prev,
            );
            setLiveRemaining(nextRemaining);
            if (nextStatus === 'PAUSED') {
              setStatusBanner('Interview paused by interviewer. Candidate editing is temporarily locked.');
            } else if (nextStatus === 'CANCELLED') {
              setStatusBanner('This interview session was cancelled by the interviewer.');
            } else if (nextStatus === 'ACTIVE') {
              setStatusBanner('Interview is active.');
            }
          } else if (type === 'INTERVIEW_SETTINGS_UPDATED') {
            setSession((prev) =>
              prev
                ? {
                    ...prev,
                    title: String(msg.title ?? prev.title),
                    description: (msg.description as string | null) ?? prev.description,
                    difficulty: (msg.difficulty as InterviewDifficulty) ?? prev.difficulty,
                    allowedLanguages: Array.isArray(msg.allowedLanguages)
                      ? msg.allowedLanguages.map(String)
                      : prev.allowedLanguages,
                    allowCandidateAi: Boolean(msg.allowCandidateAi),
                    executionTimeLimitMs: Number(
                      msg.executionTimeLimitMs ?? prev.executionTimeLimitMs ?? 5000,
                    ),
                    memoryLimitKb: Number(msg.memoryLimitKb ?? prev.memoryLimitKb ?? 262144),
                  }
                : prev,
            );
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
          } else if (type === 'INTERVIEW_TEST_CASES_UPDATED' && Array.isArray(msg.testCases)) {
            const updatedCases = msg.testCases as InterviewTestCase[];
            setSession((prev) => (prev ? { ...prev, testCases: updatedCases } : prev));
          } else if (type === 'INTERVIEW_CHAT_MESSAGE' && msg.message) {
            const incoming = msg.message as InterviewChatMessage;
            setChatMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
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

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (disposed) {
          setWsStatus('disconnected');
          setWsReconnecting(false);
          return;
        }
        const delayMs = Math.min(10000, 1000 * Math.pow(2, reconnectAttempt));
        reconnectAttempt += 1;
        setWsStatus('disconnected');
        setWsReconnecting(true);
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // Ignore close failures
      }
      wsRef.current = null;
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
  const isCompleted = session.status === 'COMPLETED' || session.status === 'CANCELLED';
  const isCandidateLocked = !isInterviewer && session.status !== 'ACTIVE';
  const canEditCode = !isCompleted && !isCandidateLocked;

  const availableLanguages =
    session.allowedLanguages && session.allowedLanguages.length > 0
      ? INTERVIEW_LANGUAGES.filter(
          (l) => session.allowedLanguages?.includes(l.key) || l.key === activeLanguage,
        )
      : INTERVIEW_LANGUAGES;

  const handleLifecycleAction = async (
    action: 'START' | 'PAUSE' | 'RESUME' | 'CANCEL',
  ) => {
    if (!isInterviewer || lifecycleBusy) return;
    setLifecycleBusy(true);
    setActionError(null);
    try {
      const updated = await controlInterviewLifecycle(session.id, { action });
      setSession(updated);
      setLiveRemaining(updated.remainingSeconds);
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setLifecycleBusy(false);
    }
  };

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

  const handleRunTests = async (publicOnly: boolean) => {
    if (!solutionFile || isCompleted || runningTests) return;
    setRunningTests(true);
    setActionError(null);
    setBottomTab('tests');
    try {
      const result = await runInterviewTests(session.id, {
        language: activeLanguage,
        sourceCode: activeContent,
        publicOnly,
      });
      setLastTestRun(result);
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setRunningTests(false);
    }
  };

  const handleSubmitSolution = async () => {
    if (!solutionFile || !canEditCode || submitting) return;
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
      setStatusBanner(
        created.executionStatus
          ? `Solution submitted — Status: ${created.executionStatus}`
          : 'Solution submitted successfully.',
      );
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!chatDraft.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      const created = await sendInterviewChat(session.id, chatDraft.trim());
      setChatMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
      setChatDraft('');
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setSendingChat(false);
    }
  };

  const handleCandidateAiAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidateAiPrompt.trim() || candidateAiBusy) return;
    setCandidateAiBusy(true);
    setCandidateAiError(null);
    try {
      const res = await sendInterviewAiAssist(session.id, {
        actionType: 'CHAT',
        language: activeLanguage,
        fileName: solutionFile?.name,
        fileContent: activeContent,
        prompt: candidateAiPrompt.trim(),
      });
      setCandidateAiReply(res.assistantMessage.content);
    } catch (err) {
      setCandidateAiError(extractApiError(err).message);
    } finally {
      setCandidateAiBusy(false);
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

  const meetingRoomStub: RoomSummary = {
    id: session.id,
    name: session.title,
    roomCode: session.roomCode,
    description: session.description ?? session.problemTitle,
    projectId: session.projectId,
    projectName: session.title,
    visibility: 'PRIVATE',
    status: 'ACTIVE',
    ownerId: session.participants.find((p) => p.role === 'INTERVIEWER')?.userId ?? user?.id ?? '',
    ownerUsername:
      session.participants.find((p) => p.role === 'INTERVIEWER')?.username ?? user?.username ?? '',
    currentUserRole: (isInterviewer ? 'OWNER' : 'EDITOR') as RoomRole,
    memberCount: session.participants.length,
    onlineCount: session.participants.filter((p) => p.online).length,
    closedAt: session.endedAt ?? null,
    createdAt: session.startedAt ?? new Date().toISOString(),
    updatedAt: session.startedAt ?? new Date().toISOString(),
  };

  const mappedChatMessages: ChatMessage[] = chatMessages.map((m) => ({
    id: m.id,
    roomId: m.sessionId,
    senderId: m.senderId,
    senderUsername: m.senderUsername,
    senderName: m.senderName,
    messageType: 'CHAT',
    content: m.content,
    createdAt: m.createdAt,
  }));

  const mappedParticipants = session.participants.map((p) => ({
    id: p.userId,
    userId: p.userId,
    username: p.username,
    email: '',
    fullName: p.fullName,
    role: (p.role === 'INTERVIEWER' ? 'OWNER' : 'EDITOR') as RoomRole,
    online: p.online,
    joinedAt: p.joinedAt,
  }));

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-content-primary">
      {/* Interview Header */}
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface px-3 py-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            to="/dashboard"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-xs text-content-secondary hover:bg-panel hover:text-content-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </Link>
          <span className="h-4 w-px bg-border-subtle" />
          <span className="truncate text-xs font-semibold text-content-primary">
            {session.title}
          </span>
          <span className="shrink-0 whitespace-nowrap rounded border border-border-subtle bg-panel px-1.5 py-0.5 font-mono text-[10px] text-content-secondary">
            {session.roomCode}
          </span>
          <span
            className={`shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
              isInterviewer
                ? 'border-accent-primary/40 bg-accent-primary/15 text-accent-primary'
                : 'border-accent-secondary/40 bg-accent-secondary/15 text-accent-secondary'
            }`}
          >
            {session.currentUserRole}
          </span>
          <span
            className={`shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
              session.status === 'ACTIVE'
                ? 'border-status-success/40 bg-status-success/15 text-status-success'
                : session.status === 'PAUSED' || session.status === 'SCHEDULED'
                  ? 'border-status-warning/40 bg-status-warning/15 text-status-warning'
                  : 'border-border-subtle bg-panel text-content-secondary'
            }`}
          >
            {session.status}
          </span>
          {wsReconnecting && (
            <span className="shrink-0 whitespace-nowrap rounded border border-status-warning/40 bg-status-warning/15 px-1.5 py-0.5 text-[10px] text-status-warning">
              Reconnecting WS...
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

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (!rtcCall.inCall && !showCallStage) {
                void rtcCall.startOrJoinCall();
              }
              setShowCallStage((v) => !v);
            }}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2.5 py-1 text-[11px] font-medium ${
              rtcCall.inCall
                ? 'border-status-success/50 bg-status-success/15 text-status-success'
                : 'border-border-subtle bg-panel text-content-primary hover:bg-surface'
            }`}
          >
            <Video className="h-3.5 w-3.5" />
            {rtcCall.inCall ? `In Call (${rtcCall.tiles.length})` : 'Join Call'}
          </button>

          {isInterviewer && !isCompleted && (
            <>
              {session.status === 'SCHEDULED' && (
                <button
                  type="button"
                  disabled={lifecycleBusy}
                  onClick={() => void handleLifecycleAction('START')}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-status-success px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  <PlayCircle className="h-3.5 w-3.5" /> Start Session
                </button>
              )}
              {session.status === 'ACTIVE' && (
                <button
                  type="button"
                  disabled={lifecycleBusy}
                  onClick={() => void handleLifecycleAction('PAUSE')}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-status-warning/40 bg-status-warning/15 px-2.5 py-1 text-[11px] font-medium text-status-warning hover:bg-status-warning/25 disabled:opacity-50"
                >
                  <PauseCircle className="h-3.5 w-3.5" /> Pause
                </button>
              )}
              {session.status === 'PAUSED' && (
                <button
                  type="button"
                  disabled={lifecycleBusy}
                  onClick={() => void handleLifecycleAction('RESUME')}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-status-success px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  <PlayCircle className="h-3.5 w-3.5" /> Resume
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowManageDrawer((v) => !v)}
                aria-label="Interview Settings and Invitations"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-border-subtle bg-panel px-2 py-1 text-[11px] text-content-primary hover:bg-surface"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-border-subtle bg-panel px-2.5 py-1 text-[11px] font-medium text-content-primary hover:bg-surface"
              >
                {copiedInvite ? <Check className="h-3.5 w-3.5 text-status-success" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedInvite ? 'Copied Link' : 'Invite Candidate'}
              </button>
            </>
          )}

          {!isCompleted && (
            <button
              type="button"
              onClick={() => void handleSubmitSolution()}
              disabled={submitting || !solutionFile || !canEditCode}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-status-success px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Submitting...' : 'Submit Solution'}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleOpenSummary()}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-border-subtle bg-panel px-2.5 py-1 text-[11px] font-medium text-content-primary hover:bg-surface"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Summary
          </button>

          {isInterviewer && !isCompleted && (
            <button
              type="button"
              onClick={() => setShowEndModal(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-status-error px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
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
              ? 'border-status-error/30 bg-status-error/10 text-status-error'
              : 'border-status-success/30 bg-status-success/10 text-status-success'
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

      {showManageDrawer && isInterviewer && !isCompleted && (
        <div className="border-b border-border-subtle bg-surface px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-content-primary">
                <input
                  type="checkbox"
                  checked={Boolean(session.allowCandidateAi)}
                  onChange={(e) => {
                    void updateInterviewSettings(session.id, {
                      allowCandidateAi: e.target.checked,
                    })
                      .then((updated) => {
                        setSession(updated);
                        setStatusBanner(
                          updated.allowCandidateAi
                            ? 'Candidate AI assistant enabled.'
                            : 'Candidate AI assistant restricted.',
                        );
                      })
                      .catch((err) => setActionError(extractApiError(err).message));
                  }}
                />
                Allow Candidate AI Assistant
              </label>

              {session.status !== 'CANCELLED' && (
                <button
                  type="button"
                  disabled={lifecycleBusy}
                  onClick={() => void handleLifecycleAction('CANCEL')}
                  className="rounded border border-status-error/40 bg-status-error/10 px-2.5 py-1 text-[11px] text-status-error hover:bg-status-error/20"
                >
                  Cancel Interview
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-content-muted">
                Active Invitations ({session.invitations.filter((i) => !i.revoked).length}):
              </span>
              {session.invitations.slice(0, 3).map((inv) => (
                <span
                  key={inv.id}
                  className="inline-flex items-center gap-1.5 rounded border border-border-subtle bg-canvas px-2 py-0.5 text-[11px] text-content-secondary"
                >
                  {inv.invitedEmail || 'Open Invite'}
                  {!inv.revoked ? (
                    <button
                      type="button"
                      onClick={() => {
                        void revokeInterviewInvitation(session.id, inv.id)
                          .then(() =>
                            setSession((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    invitations: prev.invitations.map((item) =>
                                      item.id === inv.id ? { ...item, revoked: true } : item,
                                    ),
                                  }
                                : prev,
                            ),
                          )
                          .catch((err) => setActionError(extractApiError(err).message));
                      }}
                      className="text-status-error underline"
                    >
                      Revoke
                    </button>
                  ) : (
                    <span className="text-content-muted">(revoked)</span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {showCallStage && (
        <div className="h-64 shrink-0 border-b border-border-subtle bg-canvas">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-xs text-content-secondary">
                Loading video call stage...
              </div>
            }
          >
            <MeetingStage
              room={meetingRoomStub}
              tiles={rtcCall.tiles}
              callParticipants={rtcCall.callParticipants}
              connectionState={rtcCall.connectionState}
              audioEnabled={rtcCall.audioEnabled}
              videoEnabled={rtcCall.videoEnabled}
              screenSharing={rtcCall.screenSharing}
              rtcError={rtcCall.rtcError}
              strategy={rtcCall.strategy}
              wsStatus={wsStatus}
              messages={mappedChatMessages}
              typingUsers={[]}
              roomParticipants={mappedParticipants}
              invitations={[]}
              currentUserId={user?.id ?? ''}
              compactDock
              onToggleAudio={rtcCall.toggleAudio}
              onToggleVideo={rtcCall.toggleVideo}
              onToggleScreenShare={rtcCall.toggleScreenShare}
              onLeaveCall={() => {
                rtcCall.leaveCall();
                setShowCallStage(false);
              }}
              onDismissError={() => rtcCall.setRtcError(null)}
              onSwitchToCodeView={() => setShowCallStage(false)}
              onSendMessage={async (content) => {
                const created = await sendInterviewChat(session.id, content);
                setChatMessages((prev) =>
                  prev.some((m) => m.id === created.id) ? prev : [...prev, created],
                );
              }}
              onTypingChange={() => undefined}
              onAddMember={async () => undefined}
              onUpdateRole={async () => undefined}
              onRemoveMember={async () => undefined}
              onCreateInvitation={async () => {
                throw new Error('Use Interview Invite button in header.');
              }}
            />
          </Suspense>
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
            difficulty={session.difficulty}
            allowedLanguages={session.allowedLanguages}
            executionTimeoutSeconds={
              session.executionTimeLimitMs
                ? Math.round(session.executionTimeLimitMs / 1000)
                : undefined
            }
            memoryLimitMb={
              session.memoryLimitKb ? Math.round(session.memoryLimitKb / 1024) : undefined
            }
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

        {/* Center: Shared Editor + Language Switcher + Code Execution / Assessment Dock */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-border-subtle bg-surface px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono text-content-primary">
                {solutionFile?.name ?? 'Solution'}
              </span>
              <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-content-secondary">
                Sync: {crdtStatus}
              </span>
              {isCandidateLocked && (
                <span className="rounded border border-status-warning/40 bg-status-warning/15 px-1.5 py-0.5 text-[10px] text-status-warning">
                  Read-only ({session.status})
                </span>
              )}
              {collaborators.length > 0 && (
                <span className="text-[11px] text-accent-secondary">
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
                className="rounded border border-border-subtle bg-canvas px-2 py-1 text-xs text-content-primary"
              >
                {availableLanguages.map((lang) => (
                  <option key={lang.key} value={lang.key}>
                    {lang.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleSaveCode()}
                disabled={!canEditCode || !solutionFile}
                className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2.5 py-1 text-xs text-content-primary hover:bg-surface disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>

              <button
                type="button"
                onClick={() => void runCode()}
                disabled={executing || !solutionFile || isCandidateLocked}
                className="inline-flex items-center gap-1 rounded bg-accent-primary px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-primaryHover disabled:opacity-50"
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
                theme={editorTheme}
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
              <div className="flex h-full items-center justify-center text-xs text-content-secondary">
                Initializing shared interview workspace file...
              </div>
            )}
          </div>

          {/* Bottom Dock: Execution Output & Test Cases */}
          <div className="flex h-52 shrink-0 flex-col border-t border-border-subtle bg-surface">
            <div className="flex items-center justify-between border-b border-border-subtle px-3 py-1 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBottomTab('output')}
                  className={`inline-flex items-center gap-1.5 rounded px-2 py-1 font-semibold ${
                    bottomTab === 'output'
                      ? 'bg-panel text-accent-primary'
                      : 'text-content-muted hover:text-content-primary'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  Execution Output
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab('tests')}
                  className={`inline-flex items-center gap-1.5 rounded px-2 py-1 font-semibold ${
                    bottomTab === 'tests'
                      ? 'bg-panel text-accent-secondary'
                      : 'text-content-muted hover:text-content-primary'
                  }`}
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  Test Cases ({session.testCases?.length ?? 0})
                </button>
              </div>
              {executionResult && bottomTab === 'output' && (
                <span className="text-[11px] text-content-secondary">
                  {executionResult.status}
                  {executionResult.executionTime ? ` • ${executionResult.executionTime}s` : ''}
                  {executionResult.memoryUsageKb !== null
                    ? ` • ${executionResult.memoryUsageKb} KB`
                    : ''}
                </span>
              )}
            </div>

            {bottomTab === 'output' ? (
              <div className="grid min-h-0 flex-1 grid-cols-1 gap-0 md:grid-cols-3">
                <div className="flex flex-col border-b border-border-subtle p-2 md:border-b-0 md:border-r">
                  <label className="mb-1 text-[10px] font-semibold uppercase text-content-muted">
                    Custom Stdin
                  </label>
                  <textarea
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    placeholder="Optional test input..."
                    className="flex-1 resize-none rounded border border-border-subtle bg-canvas p-1.5 font-mono text-xs text-content-primary focus:border-accent-primary focus:outline-none"
                  />
                </div>

                <div className="overflow-auto p-2 font-mono text-xs md:col-span-2">
                  {executionError && <p className="text-status-error">{executionError}</p>}
                  {!executionError && !executionResult && (
                    <p className="text-content-muted">
                      Click &ldquo;Run Code&rdquo; to compile and execute the active solution.
                    </p>
                  )}
                  {executionResult && (
                    <div className="space-y-1.5">
                      {executionResult.compileOutput && (
                        <pre className="whitespace-pre-wrap text-status-warning">
                          {executionResult.compileOutput}
                        </pre>
                      )}
                      {executionResult.stderr && (
                        <pre className="whitespace-pre-wrap text-status-error">
                          {executionResult.stderr}
                        </pre>
                      )}
                      {executionResult.stdout && (
                        <pre className="whitespace-pre-wrap text-status-success">
                          {executionResult.stdout}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <InterviewAssessmentPanel
                  testCases={session.testCases ?? []}
                  lastRun={lastTestRun}
                  running={runningTests}
                  isInterviewer={isInterviewer}
                  isEditable={canEditCode}
                  onRunTests={handleRunTests}
                  onAddTestCase={async (payload) => {
                    const created = await addInterviewTestCase(session.id, payload);
                    setSession((prev) =>
                      prev ? { ...prev, testCases: [...(prev.testCases ?? []), created] } : prev,
                    );
                  }}
                  onDeleteTestCase={async (tcId) => {
                    await deleteInterviewTestCase(session.id, tcId);
                    setSession((prev) =>
                      prev
                        ? {
                            ...prev,
                            testCases: (prev.testCases ?? []).filter((tc) => tc.id !== tcId),
                          }
                        : prev,
                    );
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Notes, Rubric Evaluation, Submissions, Chat, AI Help */}
        <aside className="flex w-72 shrink-0 flex-col overflow-hidden border-l border-border-subtle bg-surface lg:w-80">
          <div className="flex flex-wrap border-b border-border-subtle bg-canvas p-1 text-[11px]">
            {isInterviewer && (
              <>
                <button
                  type="button"
                  onClick={() => setRightTab('notes')}
                  className={`flex flex-1 items-center justify-center gap-1 rounded px-1.5 py-1.5 font-medium ${
                    rightTab === 'notes'
                      ? 'bg-panel text-status-warning'
                      : 'text-content-muted hover:text-content-primary'
                  }`}
                >
                  <Lock className="h-3 w-3" />
                  Private Notes ({session.notes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('evaluation')}
                  className={`flex flex-1 items-center justify-center gap-1 rounded px-1.5 py-1.5 font-medium ${
                    rightTab === 'evaluation'
                      ? 'bg-panel text-accent-primary'
                      : 'text-content-muted hover:text-content-primary'
                  }`}
                >
                  <Award className="h-3 w-3" />
                  Rubric
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setRightTab('submissions')}
              className={`flex flex-1 items-center justify-center gap-1 rounded px-1.5 py-1.5 font-medium ${
                rightTab === 'submissions'
                  ? 'bg-panel text-status-success'
                  : 'text-content-muted hover:text-content-primary'
              }`}
            >
              <CheckCircle2 className="h-3 w-3" />
              Submissions ({session.submissions.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('chat')}
              className={`flex items-center justify-center gap-1 rounded px-2 py-1.5 font-medium ${
                rightTab === 'chat'
                  ? 'bg-panel text-accent-secondary'
                  : 'text-content-muted hover:text-content-primary'
              }`}
            >
              <MessageSquare className="h-3 w-3" />
              Chat
            </button>
            {!isInterviewer && (
              <button
                type="button"
                onClick={() => setRightTab('ai')}
                className={`flex items-center justify-center gap-1 rounded px-2 py-1.5 font-medium ${
                  rightTab === 'ai'
                    ? 'bg-panel text-accent-secondary'
                    : 'text-content-muted hover:text-content-primary'
                }`}
              >
                <Bot className="h-3 w-3" />
                AI
              </button>
            )}
          </div>

          {isInterviewer && rightTab === 'notes' && (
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
          )}

          {isInterviewer && rightTab === 'evaluation' && (
            <InterviewEvaluationPanel
              rubric={session.evaluation ?? null}
              recommendation={session.recommendation}
              overallScore={session.overallScore}
              summaryText={session.summaryText}
              activeCode={activeContent}
              activeLanguage={activeLanguage}
              onSaveEvaluation={async (payload) => {
                const updated = await updateInterviewEvaluation(session.id, payload);
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        evaluation: updated,
                        recommendation: updated.recommendation ?? prev.recommendation,
                        overallScore: updated.overallScore ?? prev.overallScore,
                        summaryText: updated.summaryText ?? prev.summaryText,
                      }
                    : prev,
                );
                setStatusBanner('Interview rubric evaluation saved.');
              }}
              onRequestAiEvaluation={async (payload) => {
                const res = await requestInterviewAiEvaluation(session.id, payload);
                if (res.savedNoteId) {
                  const fresh = await fetchInterviewDetail(session.id);
                  setSession(fresh);
                }
                return res;
              }}
            />
          )}

          {rightTab === 'submissions' && (
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
              {session.submissions.length === 0 ? (
                <div className="rounded border border-dashed border-border-subtle p-4 text-center text-content-muted">
                  No solutions submitted yet.
                </div>
              ) : (
                session.submissions.map((sub, idx) => (
                  <div
                    key={sub.id}
                    className="rounded-lg border border-border-subtle bg-panel p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-status-success">
                        #{session.submissions.length - idx} &bull; {sub.language}
                      </span>
                      <span className="text-[10px] text-content-muted">
                        Elapsed {formatCountdown(sub.elapsedSeconds)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-content-secondary">
                      @{sub.submittedByUsername} &bull; {sub.fileName}
                    </p>
                    {sub.executionStatus && (
                      <p className="mt-0.5 text-[11px] text-accent-primary">
                        {sub.executionStatus}
                        {sub.totalTests
                          ? ` (${sub.passedTests ?? 0}/${sub.totalTests} passed)`
                          : ''}
                      </p>
                    )}
                    <pre className="mt-2 max-h-32 overflow-auto rounded border border-border-subtle bg-canvas p-1.5 font-mono text-[11px] text-content-primary">
                      {sub.sourceCode}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}

          {rightTab === 'chat' && (
            <div className="flex flex-1 flex-col overflow-hidden text-xs">
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {chatMessages.length === 0 ? (
                  <p className="text-center text-content-muted">No interview messages yet.</p>
                ) : (
                  chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded border border-border-subtle bg-panel p-2"
                    >
                      <div className="flex items-center justify-between text-[10px] text-content-muted">
                        <span className="font-semibold text-content-primary">
                          {msg.senderName} (@{msg.senderUsername})
                        </span>
                        <span>{new Date(msg.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-content-primary">{msg.content}</p>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleSendChat}
                className="flex gap-1.5 border-t border-border-subtle p-2"
              >
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Message interview room..."
                  className="flex-1 rounded border border-border-subtle bg-canvas px-2 py-1 text-content-primary focus:border-accent-primary focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatDraft.trim()}
                  className="rounded bg-accent-primary px-2.5 py-1 font-medium text-white hover:bg-accent-primaryHover disabled:opacity-50"
                >
                  Send
                </button>
              </form>
            </div>
          )}

          {!isInterviewer && rightTab === 'ai' && (
            <div className="flex flex-1 flex-col space-y-3 overflow-y-auto p-3 text-xs">
              {!session.allowCandidateAi ? (
                <div className="rounded-lg border border-status-warning/30 bg-status-warning/10 p-3 text-status-warning">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <ShieldOff className="h-4 w-4" />
                    AI Assistant Restricted
                  </div>
                  <p className="mt-1 text-[11px] opacity-90">
                    The interviewer has disabled candidate AI assistance for this assessment.
                  </p>
                </div>
              ) : (
                <>
                  <form onSubmit={handleCandidateAiAsk} className="space-y-2">
                    <label className="block font-medium text-content-secondary">
                      Ask ASTROCODE AI (Permitted by Interviewer)
                    </label>
                    <textarea
                      rows={3}
                      value={candidateAiPrompt}
                      onChange={(e) => setCandidateAiPrompt(e.target.value)}
                      placeholder="Ask for a hint or syntax clarification..."
                      className="w-full rounded border border-border-subtle bg-canvas p-2 text-content-primary focus:border-accent-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={candidateAiBusy || !candidateAiPrompt.trim()}
                      className="w-full rounded bg-accent-primary py-1.5 font-medium text-white hover:bg-accent-primaryHover disabled:opacity-50"
                    >
                      {candidateAiBusy ? 'Thinking...' : 'Ask AI Assistant'}
                    </button>
                  </form>
                  {candidateAiError && (
                    <div className="rounded border border-status-error/40 bg-status-error/10 p-2 text-status-error">
                      {candidateAiError}
                    </div>
                  )}
                  {candidateAiReply && (
                    <div className="whitespace-pre-wrap rounded border border-border-subtle bg-panel p-2.5 text-content-primary">
                      {candidateAiReply}
                    </div>
                  )}
                </>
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleEndSession}
            className="w-full max-w-md space-y-3.5 rounded-xl border border-border-subtle bg-surface p-5 text-xs shadow-2xl"
          >
            <h2 className="text-sm font-semibold text-content-primary">
              Complete Interview &amp; Record Evaluation
            </h2>
            <p className="text-content-secondary">
              Ending the interview stops the timer, locks candidate editing, and compiles the
              session summary report.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-content-secondary">Recommendation</label>
                <select
                  value={endRecommendation}
                  onChange={(e) => setEndRecommendation(e.target.value as InterviewRecommendation)}
                  className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary"
                >
                  <option value="STRONG_HIRE">Strong Hire</option>
                  <option value="HIRE">Hire</option>
                  <option value="LEAN_HIRE">Lean Hire</option>
                  <option value="NO_HIRE">No Hire</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-content-secondary">Overall Score (1-10)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={endScore}
                  onChange={(e) => setEndScore(Number(e.target.value) || 1)}
                  className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-content-secondary">Final Summary (Private)</label>
              <textarea
                rows={3}
                value={endSummaryText}
                onChange={(e) => setEndSummaryText(e.target.value)}
                placeholder="Strengths, growth areas, hiring signal..."
                className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary"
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
