import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type {
  AddRoomMemberPayload,
  AiActionType,
  AiChatPayload,
  AiChatResponse,
  AiConversationDetail,
  AiConversationSummary,
  AiProviderStatus,
  ApiErrorResponse,
  AuthResponse,
  CallParticipant,
  ChatMessage,
  CommitPushPayload,
  CreateFilePayload,
  CreateInvitationPayload,
  CreateProjectPayload,
  CreateRoomPayload,
  CreateVersionResponse,
  DocumentMetaResponse,
  EvaluationRubric,
  ExecutionRequestPayload,
  ExecutionResult,
  GitHubAuthorizeUrl,
  GitHubBranch,
  GitHubFilePreview,
  GitHubProjectState,
  GitHubPushResponse,
  GitHubRepo,
  GitHubStatus,
  GitHubTreeEntry,
  HealthResponse,
  ImportRepositoryPayload,
  ImportRepositoryResponse,
  InterviewAiAdvisorResponse,
  InterviewChatMessage,
  InterviewDetail,
  InterviewDifficulty,
  InterviewInvitation,
  InterviewNote,
  InterviewRecommendation,
  InterviewReport,
  InterviewSubmission,
  InterviewSummaryListItem,
  InterviewTestCase,
  InterviewTestCaseInput,
  InterviewTestSuiteRun,
  CreateInterviewPayload,
  SubmitInterviewSolutionPayload,
  JoinRoomPayload,
  LoginPayload,
  ProjectDetail,
  ProjectFileNode,
  ProjectMember,
  ProjectSummary,
  RegisterPayload,
  RestoreVersionResponse,
  RoomDetail,
  RoomInvitation,
  RoomParticipant,
  RoomRole,
  RoomSummary,
  RtcConfigResponse,
  SeedClaimResponse,
  UpdateFilePayload,
  UpdateProfilePayload,
  UpdateProjectPayload,
  UserProfile,
  VersionComparison,
  VersionSummary,
} from '../types/api';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

export const apiClient = axios.create({
  baseURL,
  timeout: 45000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

interface AuthBridge {
  getAccessToken: () => string | null;
  setSession: (auth: AuthResponse) => void;
  clearSession: () => void;
}

let authBridge: AuthBridge | null = null;
let pendingRefresh: Promise<string | null> | null = null;

export function registerAuthBridge(bridge: AuthBridge) {
  authBridge = bridge;
}

apiClient.interceptors.request.use((config) => {
  const token = authBridge?.getAccessToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const AUTH_BYPASS_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/correct-email',
];

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const url = originalRequest?.url ?? '';

    const shouldSkipRefresh =
      !originalRequest ||
      originalRequest._retry ||
      status !== 401 ||
      AUTH_BYPASS_PATHS.some((path) => url.includes(path));

    if (shouldSkipRefresh || !authBridge) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      if (!pendingRefresh) {
        pendingRefresh = refreshSession()
          .then((data) => {
            authBridge?.setSession(data);
            return data.accessToken;
          })
          .catch(() => {
            authBridge?.clearSession();
            return null;
          })
          .finally(() => {
            pendingRefresh = null;
          });
      }

      const newToken = await pendingRefresh;
      if (!newToken) {
        return Promise.reject(error);
      }

      originalRequest.headers.Authorization = `Bearer ${newToken}`;
      return apiClient(originalRequest);
    } catch {
      return Promise.reject(error);
    }
  },
);

export function extractApiError(error: unknown): {
  message: string;
  fieldErrors: Record<string, string>;
  code?: string;
  maskedEmail?: string;
  status?: number;
} {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | (Partial<ApiErrorResponse> & { code?: string; maskedEmail?: string })
      | undefined;
    if (data?.message) {
      return {
        message: data.message,
        fieldErrors: data.fieldErrors ?? {},
        code: data.code,
        maskedEmail: data.maskedEmail,
        status: error.response?.status,
      };
    }
    if (error.message) {
      return { message: error.message, fieldErrors: {}, status: error.response?.status };
    }
  }
  if (error instanceof Error) {
    return { message: error.message, fieldErrors: {} };
  }
  return { message: 'An unexpected error occurred', fieldErrors: {} };
}

export async function fetchBackendHealth(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>('/health');
  return data;
}

export async function registerUser(payload: RegisterPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/register', payload);
  return data;
}

export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/login', payload);
  return data;
}

export async function refreshSession(): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/refresh');
  return data;
}

export async function logoutUser(): Promise<void> {
  await apiClient.post('/auth/logout');
}

export async function getCurrentUser(): Promise<UserProfile> {
  const { data } = await apiClient.get<UserProfile>('/users/me');
  return data;
}

export async function updateCurrentUser(payload: UpdateProfilePayload): Promise<UserProfile> {
  const { data } = await apiClient.put<UserProfile>('/users/me', payload);
  return data;
}

export async function fetchProjects(search?: string): Promise<ProjectSummary[]> {
  const params = search && search.trim() ? { search: search.trim() } : undefined;
  const { data } = await apiClient.get<ProjectSummary[]>('/projects', { params });
  return data;
}

export async function createProject(payload: CreateProjectPayload): Promise<ProjectSummary> {
  const { data } = await apiClient.post<ProjectSummary>('/projects', payload);
  return data;
}

export async function fetchProjectDetail(projectId: string): Promise<ProjectDetail> {
  const { data } = await apiClient.get<ProjectDetail>(`/projects/${projectId}`);
  return data;
}

export async function updateProject(
  projectId: string,
  payload: UpdateProjectPayload,
): Promise<ProjectSummary> {
  const { data } = await apiClient.put<ProjectSummary>(`/projects/${projectId}`, payload);
  return data;
}

export async function deleteProject(projectId: string): Promise<void> {
  await apiClient.delete(`/projects/${projectId}`);
}

export async function fetchProjectMembers(projectId: string): Promise<ProjectMember[]> {
  const { data } = await apiClient.get<ProjectMember[]>(`/projects/${projectId}/members`);
  return data;
}

export async function updateProjectMemberRole(
  projectId: string,
  memberId: string,
  role: 'EDITOR' | 'VIEWER',
): Promise<ProjectMember> {
  const { data } = await apiClient.patch<ProjectMember>(
    `/projects/${projectId}/members/${memberId}/role`,
    { role },
  );
  return data;
}

export async function removeProjectMember(projectId: string, memberId: string): Promise<void> {
  await apiClient.delete(`/projects/${projectId}/members/${memberId}`);
}

export async function fetchProjectFiles(projectId: string): Promise<ProjectFileNode[]> {
  const { data } = await apiClient.get<ProjectFileNode[]>(`/projects/${projectId}/files`);
  return data;
}

export async function createProjectFile(
  projectId: string,
  payload: CreateFilePayload,
): Promise<ProjectFileNode> {
  const { data } = await apiClient.post<ProjectFileNode>(`/projects/${projectId}/files`, payload);
  return data;
}

export async function updateProjectFile(
  fileId: string,
  payload: UpdateFilePayload,
): Promise<ProjectFileNode> {
  const { data } = await apiClient.put<ProjectFileNode>(`/files/${fileId}`, payload);
  return data;
}

export async function deleteProjectFile(fileId: string): Promise<void> {
  await apiClient.delete(`/files/${fileId}`);
}

export async function fetchDocumentMeta(fileId: string): Promise<DocumentMetaResponse> {
  const { data } = await apiClient.get<DocumentMetaResponse>(`/documents/${fileId}/meta`);
  return data;
}

export async function claimDocumentSeed(fileId: string): Promise<SeedClaimResponse> {
  const { data } = await apiClient.post<SeedClaimResponse>(`/documents/${fileId}/seed-claim`);
  return data;
}

export async function compactDocumentState(
  fileId: string,
  stateBase64: string,
  content?: string,
): Promise<DocumentMetaResponse> {
  const { data } = await apiClient.post<DocumentMetaResponse>(`/documents/${fileId}/compact`, {
    stateBase64,
    content,
  });
  return data;
}

export async function createRoom(payload: CreateRoomPayload): Promise<RoomSummary> {
  const { data } = await apiClient.post<RoomSummary>('/rooms', payload);
  return data;
}

export async function fetchRooms(): Promise<RoomSummary[]> {
  const { data } = await apiClient.get<RoomSummary[]>('/rooms');
  return data;
}

export async function fetchRoomDetail(roomIdOrCode: string): Promise<RoomDetail> {
  const { data } = await apiClient.get<RoomDetail>(`/rooms/${encodeURIComponent(roomIdOrCode)}`);
  return data;
}

export async function joinRoom(payload: JoinRoomPayload): Promise<RoomDetail> {
  const { data } = await apiClient.post<RoomDetail>('/rooms/join', payload);
  return data;
}

export async function createRoomInvitation(
  roomId: string,
  payload: CreateInvitationPayload,
): Promise<RoomInvitation> {
  const { data } = await apiClient.post<RoomInvitation>(`/rooms/${roomId}/invitations`, payload);
  return data;
}

export async function addRoomMember(
  roomId: string,
  payload: AddRoomMemberPayload,
): Promise<RoomParticipant> {
  const { data } = await apiClient.post<RoomParticipant>(`/rooms/${roomId}/members`, payload);
  return data;
}

export async function updateRoomMemberRole(
  roomId: string,
  memberId: string,
  role: RoomRole,
): Promise<RoomParticipant> {
  const { data } = await apiClient.put<RoomParticipant>(`/rooms/${roomId}/members/${memberId}/role`, {
    role,
  });
  return data;
}

export async function removeRoomMember(roomId: string, memberId: string): Promise<void> {
  await apiClient.delete(`/rooms/${roomId}/members/${memberId}`);
}

export async function leaveRoom(roomId: string): Promise<void> {
  await apiClient.post(`/rooms/${roomId}/leave`);
}

export async function closeRoom(roomId: string): Promise<RoomSummary> {
  const { data } = await apiClient.post<RoomSummary>(`/rooms/${roomId}/close`);
  return data;
}

export async function fetchRoomMessages(roomId: string): Promise<ChatMessage[]> {
  const { data } = await apiClient.get<ChatMessage[]>(`/rooms/${roomId}/messages`);
  return data;
}

export async function sendRoomMessage(roomId: string, content: string): Promise<ChatMessage> {
  const { data } = await apiClient.post<ChatMessage>(`/rooms/${roomId}/messages`, { content });
  return data;
}

export async function executeCode(payload: ExecutionRequestPayload): Promise<ExecutionResult> {
  const { data } = await apiClient.post<ExecutionResult>('/executions', payload, {
    timeout: 25000,
  });
  return data;
}

export async function fetchExecutionHistory(projectId?: string): Promise<ExecutionResult[]> {
  const { data } = await apiClient.get<ExecutionResult[]>('/executions/history', {
    params: projectId ? { projectId } : undefined,
  });
  return data;
}

export async function fetchExecutionById(executionId: string): Promise<ExecutionResult> {
  const { data } = await apiClient.get<ExecutionResult>(`/executions/${executionId}`);
  return data;
}

export async function fetchRtcConfig(roomId: string): Promise<RtcConfigResponse> {
  const { data } = await apiClient.get<RtcConfigResponse>(`/rooms/${roomId}/rtc/config`);
  return data;
}

export async function fetchCallParticipants(roomId: string): Promise<CallParticipant[]> {
  const { data } = await apiClient.get<CallParticipant[]>(`/rooms/${roomId}/rtc/participants`);
  return data;
}

export interface AiErrorDetails {
  message: string;
  retryable: boolean;
  cancelled: boolean;
  retryAfterSeconds?: number;
  kind: 'rate_limit' | 'unavailable' | 'timeout' | 'validation' | 'cancelled' | 'error';
}

let pendingAiAbortController: AbortController | null = null;

export function abortPendingAiChat(): boolean {
  if (pendingAiAbortController) {
    pendingAiAbortController.abort();
    pendingAiAbortController = null;
    return true;
  }
  return false;
}

export function classifyAiError(error: unknown): AiErrorDetails {
  if (axios.isCancel(error) || (error instanceof Error && error.name === 'CanceledError')) {
    return {
      message: 'AI request was cancelled.',
      retryable: true,
      cancelled: true,
      kind: 'cancelled',
    };
  }

  if (axios.isAxiosError(error)) {
    const httpStatus = error.response?.status;
    const data = error.response?.data as Partial<ApiErrorResponse> | undefined;
    const rawRetryAfter = error.response?.headers?.['retry-after'];
    const parsedRetryAfter = rawRetryAfter ? Number.parseInt(String(rawRetryAfter), 10) : NaN;
    const retryAfterSeconds = Number.isFinite(parsedRetryAfter) && parsedRetryAfter > 0
      ? parsedRetryAfter
      : undefined;

    if (error.code === 'ECONNABORTED' || httpStatus === 504) {
      return {
        message:
          data?.message && !/^Request failed with status/i.test(data.message)
            ? data.message
            : 'The AI assistant took too long to respond. Try shortening your selection or retry.',
        retryable: true,
        cancelled: false,
        retryAfterSeconds,
        kind: 'timeout',
      };
    }

    if (httpStatus === 429) {
      return {
        message:
          data?.message && !/^Request failed with status/i.test(data.message)
            ? data.message
            : retryAfterSeconds
              ? `You have reached the AI request limit. Please wait ${retryAfterSeconds} seconds before retrying.`
              : 'AI assistant rate limit reached. Please wait a few seconds before trying again.',
        retryable: true,
        cancelled: false,
        retryAfterSeconds,
        kind: 'rate_limit',
      };
    }

    if (httpStatus === 503 || httpStatus === 502) {
      return {
        message:
          data?.message && !/^Request failed with status/i.test(data.message)
            ? data.message
            : 'The AI assistant is temporarily busy right now. Please retry in a few seconds.',
        retryable: true,
        cancelled: false,
        retryAfterSeconds,
        kind: 'unavailable',
      };
    }

    if (httpStatus === 400) {
      return {
        message: data?.message || 'Please check your prompt or code context size and try again.',
        retryable: false,
        cancelled: false,
        kind: 'validation',
      };
    }

    if (!error.response) {
      return {
        message: 'Unable to reach the ASTROCODE AI service right now. Check your connection and retry.',
        retryable: true,
        cancelled: false,
        kind: 'unavailable',
      };
    }

    if (data?.message && !/^Request failed with status/i.test(data.message)) {
      return {
        message: data.message,
        retryable: httpStatus !== undefined && httpStatus >= 500,
        cancelled: false,
        kind: 'error',
      };
    }

    return {
      message: 'The AI assistant could not complete this request right now. Please try again shortly.',
      retryable: true,
      cancelled: false,
      kind: 'error',
    };
  }

  if (error instanceof Error) {
    const rawMsg = error.message || '';
    if (/status code 429/i.test(rawMsg)) {
      return {
        message: 'AI assistant rate limit reached. Please wait a few seconds before trying again.',
        retryable: true,
        cancelled: false,
        kind: 'rate_limit',
      };
    }
    if (/status code 503|status code 502/i.test(rawMsg)) {
      return {
        message: 'The AI assistant is temporarily busy right now. Please retry in a few seconds.',
        retryable: true,
        cancelled: false,
        kind: 'unavailable',
      };
    }
    if (/status code 504|timeout/i.test(rawMsg)) {
      return {
        message: 'The AI assistant took too long to respond. Please retry shortly.',
        retryable: true,
        cancelled: false,
        kind: 'timeout',
      };
    }
    return {
      message: rawMsg || 'An unexpected AI error occurred.',
      retryable: !/400|validation|exceeds/i.test(rawMsg),
      cancelled: false,
      kind: 'error',
    };
  }

  return {
    message: 'The AI assistant could not complete this request right now.',
    retryable: true,
    cancelled: false,
    kind: 'error',
  };
}

export async function fetchAiStatus(): Promise<AiProviderStatus> {
  const { data } = await apiClient.get<AiProviderStatus>('/ai/status');
  return data;
}

export async function sendAiChat(payload: AiChatPayload): Promise<AiChatResponse> {
  if (pendingAiAbortController) {
    pendingAiAbortController.abort();
  }
  const controller = new AbortController();
  pendingAiAbortController = controller;
  try {
    const { data } = await apiClient.post<AiChatResponse>('/ai/chat', payload, {
      timeout: 35000,
      signal: controller.signal,
    });
    return data;
  } finally {
    if (pendingAiAbortController === controller) {
      pendingAiAbortController = null;
    }
  }
}

export async function fetchAiConversations(projectId?: string): Promise<AiConversationSummary[]> {
  const { data } = await apiClient.get<AiConversationSummary[]>('/ai/conversations', {
    params: projectId ? { projectId } : undefined,
  });
  return data;
}

export async function fetchAiConversationDetail(conversationId: string): Promise<AiConversationDetail> {
  const { data } = await apiClient.get<AiConversationDetail>(`/ai/conversations/${conversationId}`);
  return data;
}

export async function deleteAiConversation(conversationId: string): Promise<void> {
  await apiClient.delete(`/ai/conversations/${conversationId}`);
}

export async function fetchGitHubStatus(): Promise<GitHubStatus> {
  const { data } = await apiClient.get<GitHubStatus>('/github/status');
  return data;
}

export async function fetchGitHubAuthorizeUrl(): Promise<GitHubAuthorizeUrl> {
  const { data } = await apiClient.get<GitHubAuthorizeUrl>('/github/oauth/authorize-url');
  return data;
}

export async function completeGitHubOAuthCallback(
  code: string,
  state: string,
): Promise<GitHubStatus> {
  const { data } = await apiClient.post<GitHubStatus>('/github/oauth/callback', { code, state });
  return data;
}

export async function disconnectGitHub(): Promise<void> {
  await apiClient.delete('/github/connection');
}

export async function fetchGitHubRepositories(query?: string): Promise<GitHubRepo[]> {
  const { data } = await apiClient.get<GitHubRepo[]>('/github/repositories', {
    params: query?.trim() ? { query: query.trim() } : undefined,
  });
  return data;
}

export async function fetchGitHubBranches(owner: string, repo: string): Promise<GitHubBranch[]> {
  const { data } = await apiClient.get<GitHubBranch[]>(
    `/github/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`,
  );
  return data;
}

export async function fetchGitHubTree(
  owner: string,
  repo: string,
  branch?: string,
): Promise<GitHubTreeEntry[]> {
  const { data } = await apiClient.get<GitHubTreeEntry[]>(
    `/github/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tree`,
    { params: branch ? { branch } : undefined },
  );
  return data;
}

export async function previewGitHubFile(
  owner: string,
  repo: string,
  path: string,
  branch?: string,
): Promise<GitHubFilePreview> {
  const { data } = await apiClient.get<GitHubFilePreview>(
    `/github/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/file`,
    { params: { path, ...(branch ? { branch } : {}) } },
  );
  return data;
}

export async function importGitHubRepository(
  payload: ImportRepositoryPayload,
): Promise<ImportRepositoryResponse> {
  const { data } = await apiClient.post<ImportRepositoryResponse>('/github/repositories/import', payload, {
    timeout: 45000,
  });
  return data;
}

export async function fetchProjectGitHubState(projectId: string): Promise<GitHubProjectState> {
  const { data } = await apiClient.get<GitHubProjectState>(`/github/projects/${projectId}`);
  return data;
}

export async function switchProjectGitHubBranch(
  projectId: string,
  branch: string,
): Promise<GitHubProjectState> {
  const { data } = await apiClient.put<GitHubProjectState>(`/github/projects/${projectId}/branch`, {
    branch,
    pullFiles: false,
  });
  return data;
}

export async function pushProjectToGitHub(
  projectId: string,
  payload: CommitPushPayload,
): Promise<GitHubPushResponse> {
  const { data } = await apiClient.post<GitHubPushResponse>(`/github/projects/${projectId}/push`, payload, {
    timeout: 30000,
  });
  return data;
}

export async function fetchProjectVersions(projectId: string): Promise<VersionSummary[]> {
  const { data } = await apiClient.get<VersionSummary[]>(`/projects/${projectId}/versions`);
  return data;
}

export async function createProjectVersion(
  projectId: string,
  description: string,
  checkpoint = false,
): Promise<CreateVersionResponse> {
  const { data } = await apiClient.post<CreateVersionResponse>(`/projects/${projectId}/versions`, {
    description,
    checkpoint,
  });
  return data;
}

export async function compareProjectVersions(
  projectId: string,
  baseVersionId: string,
  targetVersionId?: string,
): Promise<VersionComparison> {
  const { data } = await apiClient.get<VersionComparison>(`/projects/${projectId}/versions/compare`, {
    params: {
      baseVersionId,
      ...(targetVersionId ? { targetVersionId } : {}),
    },
  });
  return data;
}

export async function restoreProjectVersion(
  projectId: string,
  versionId: string,
): Promise<RestoreVersionResponse> {
  const { data } = await apiClient.post<RestoreVersionResponse>(
    `/projects/${projectId}/versions/${versionId}/restore`,
  );
  return data;
}

export async function fetchInterviews(): Promise<InterviewSummaryListItem[]> {
  const { data } = await apiClient.get<InterviewSummaryListItem[]>('/interviews');
  return data;
}

export async function createInterview(payload: CreateInterviewPayload): Promise<InterviewDetail> {
  const { data } = await apiClient.post<InterviewDetail>('/interviews', payload);
  return data;
}

export async function fetchInterviewDetail(sessionId: string): Promise<InterviewDetail> {
  const { data } = await apiClient.get<InterviewDetail>(`/interviews/${sessionId}`);
  return data;
}

export async function joinInterview(payload: {
  token?: string;
  roomCode?: string;
}): Promise<InterviewDetail> {
  const { data } = await apiClient.post<InterviewDetail>('/interviews/join', payload);
  return data;
}

export async function createInterviewInvitation(
  sessionId: string,
  payload?: { invitedEmail?: string; expiresInHours?: number },
): Promise<InterviewInvitation> {
  const { data } = await apiClient.post<InterviewInvitation>(
    `/interviews/${sessionId}/invitations`,
    payload ?? {},
  );
  return data;
}

export async function updateInterviewProblem(
  sessionId: string,
  payload: { problemTitle: string; problemDescription: string; defaultLanguage?: string },
): Promise<InterviewDetail> {
  const { data } = await apiClient.put<InterviewDetail>(`/interviews/${sessionId}/problem`, payload);
  return data;
}

export async function controlInterviewTimer(
  sessionId: string,
  action: 'START' | 'PAUSE' | 'RESET' | 'ADD_TIME',
  extraMinutes?: number,
): Promise<InterviewDetail> {
  const { data } = await apiClient.post<InterviewDetail>(`/interviews/${sessionId}/timer`, {
    action,
    ...(extraMinutes !== undefined ? { extraMinutes } : {}),
  });
  return data;
}

export async function submitInterviewSolution(
  sessionId: string,
  payload: SubmitInterviewSolutionPayload,
): Promise<InterviewSubmission> {
  const { data } = await apiClient.post<InterviewSubmission>(
    `/interviews/${sessionId}/submit`,
    payload,
  );
  return data;
}

export async function fetchInterviewNotes(sessionId: string): Promise<InterviewNote[]> {
  const { data } = await apiClient.get<InterviewNote[]>(`/interviews/${sessionId}/notes`);
  return data;
}

export async function createInterviewNote(
  sessionId: string,
  category: string,
  content: string,
): Promise<InterviewNote> {
  const { data } = await apiClient.post<InterviewNote>(`/interviews/${sessionId}/notes`, {
    category,
    content,
  });
  return data;
}

export async function updateInterviewNote(
  sessionId: string,
  noteId: string,
  category: string,
  content: string,
): Promise<InterviewNote> {
  const { data } = await apiClient.put<InterviewNote>(`/interviews/${sessionId}/notes/${noteId}`, {
    category,
    content,
  });
  return data;
}

export async function deleteInterviewNote(sessionId: string, noteId: string): Promise<void> {
  await apiClient.delete(`/interviews/${sessionId}/notes/${noteId}`);
}

export async function endInterviewSession(
  sessionId: string,
  payload?: {
    recommendation?: InterviewRecommendation;
    overallScore?: number;
    summaryText?: string;
    problemSolvingScore?: number;
    codeCorrectnessScore?: number;
    codeQualityScore?: number;
    complexityScore?: number;
    communicationScore?: number;
    testingDebuggingScore?: number;
    technicalUnderstandingScore?: number;
    feedbackText?: string;
  },
): Promise<InterviewReport> {
  const { data } = await apiClient.post<InterviewReport>(
    `/interviews/${sessionId}/end`,
    payload ?? {},
  );
  return data;
}

export async function fetchInterviewSummary(sessionId: string): Promise<InterviewReport> {
  const { data } = await apiClient.get<InterviewReport>(`/interviews/${sessionId}/summary`);
  return data;
}

export async function controlInterviewLifecycle(
  sessionId: string,
  payload: {
    action: 'START' | 'PAUSE' | 'RESUME' | 'CANCEL' | 'RESCHEDULE';
    scheduledAt?: string;
    durationMinutes?: number;
    cancelReason?: string;
  },
): Promise<InterviewDetail> {
  const { data } = await apiClient.post<InterviewDetail>(
    `/interviews/${sessionId}/lifecycle`,
    payload,
  );
  return data;
}

export async function updateInterviewSettings(
  sessionId: string,
  payload: {
    allowCandidateAi?: boolean;
    executionTimeLimitMs?: number;
    memoryLimitKb?: number;
    allowedLanguages?: string[];
    difficulty?: InterviewDifficulty;
  },
): Promise<InterviewDetail> {
  const { data } = await apiClient.patch<InterviewDetail>(
    `/interviews/${sessionId}/settings`,
    payload,
  );
  return data;
}

export async function revokeInterviewInvitation(sessionId: string, invitationId: string): Promise<void> {
  await apiClient.delete(`/interviews/${sessionId}/invitations/${invitationId}`);
}

export async function replaceInterviewTestCases(
  sessionId: string,
  testCases: InterviewTestCaseInput[],
): Promise<InterviewTestCase[]> {
  const { data } = await apiClient.put<InterviewTestCase[]>(
    `/interviews/${sessionId}/test-cases`,
    testCases,
  );
  return data;
}

export async function addInterviewTestCase(
  sessionId: string,
  testCase: InterviewTestCaseInput,
): Promise<InterviewTestCase> {
  const { data } = await apiClient.post<InterviewTestCase>(
    `/interviews/${sessionId}/test-cases`,
    testCase,
  );
  return data;
}

export async function deleteInterviewTestCase(
  sessionId: string,
  testCaseId: string,
): Promise<void> {
  await apiClient.delete(`/interviews/${sessionId}/test-cases/${testCaseId}`);
}

export async function runInterviewTests(
  sessionId: string,
  payload: { language: string; sourceCode: string; publicOnly?: boolean },
): Promise<InterviewTestSuiteRun> {
  const { data } = await apiClient.post<InterviewTestSuiteRun>(
    `/interviews/${sessionId}/run-tests`,
    payload,
    { timeout: 45000 },
  );
  return data;
}

export async function fetchInterviewChat(sessionId: string): Promise<InterviewChatMessage[]> {
  const { data } = await apiClient.get<InterviewChatMessage[]>(`/interviews/${sessionId}/chat`);
  return data;
}

export async function sendInterviewChat(
  sessionId: string,
  content: string,
): Promise<InterviewChatMessage> {
  const { data } = await apiClient.post<InterviewChatMessage>(`/interviews/${sessionId}/chat`, {
    content,
  });
  return data;
}

export async function fetchInterviewRtcConfig(sessionId: string): Promise<RtcConfigResponse> {
  const { data } = await apiClient.get<RtcConfigResponse>(`/interviews/${sessionId}/rtc/config`);
  return data;
}

export async function fetchInterviewCallParticipants(sessionId: string): Promise<CallParticipant[]> {
  const { data } = await apiClient.get<CallParticipant[]>(
    `/interviews/${sessionId}/rtc/participants`,
  );
  return data;
}

export async function updateInterviewEvaluation(
  sessionId: string,
  payload: {
    problemSolvingScore?: number;
    codeCorrectnessScore?: number;
    codeQualityScore?: number;
    complexityScore?: number;
    communicationScore?: number;
    testingDebuggingScore?: number;
    technicalUnderstandingScore?: number;
    overallScore?: number;
    recommendation?: InterviewRecommendation;
    feedbackText?: string;
    summaryText?: string;
  },
): Promise<EvaluationRubric> {
  const { data } = await apiClient.put<EvaluationRubric>(
    `/interviews/${sessionId}/evaluation`,
    payload,
  );
  return data;
}

export async function requestInterviewAiEvaluation(
  sessionId: string,
  payload: {
    action:
      | 'CODE_QUALITY'
      | 'COMPLEXITY_ANALYSIS'
      | 'IMPROVEMENTS'
      | 'PERFORMANCE_SUMMARY'
      | 'FOLLOW_UP_QUESTIONS';
    sourceCode?: string;
    language?: string;
    prompt?: string;
    saveAsNote?: boolean;
  },
): Promise<InterviewAiAdvisorResponse> {
  const { data } = await apiClient.post<InterviewAiAdvisorResponse>(
    `/interviews/${sessionId}/ai-evaluate`,
    payload,
    { timeout: 35000 },
  );
  return data;
}

export async function sendInterviewAiAssist(
  sessionId: string,
  payload: AiChatPayload,
): Promise<AiChatResponse> {
  const { data } = await apiClient.post<AiChatResponse>(
    `/interviews/${sessionId}/ai-assist`,
    payload,
    { timeout: 35000 },
  );
  return data;
}

export async function previewVerificationToken(token: string) {
  const { data } = await apiClient.get<import('../types/api').VerificationPreviewResponse>(
    '/auth/verify-email/preview',
    { params: { token } },
  );
  return data;
}

export async function verifyEmailAddress(payload: {
  token: string;
  password?: string;
  newPassword?: string;
}) {
  const { data } = await apiClient.post<import('../types/api').AuthActionResponse>(
    '/auth/verify-email',
    payload,
  );
  return data;
}

export async function resendVerificationEmail(email: string) {
  const { data } = await apiClient.post<import('../types/api').AuthActionResponse>(
    '/auth/resend-verification',
    { email },
  );
  return data;
}

export async function fetchVerificationStatus() {
  const { data } = await apiClient.get<import('../types/api').VerificationStatusResponse>(
    '/auth/verification-status',
  );
  return data;
}

export async function correctUnverifiedEmail(payload: {
  identifier: string;
  password: string;
  newEmail: string;
}) {
  const { data } = await apiClient.post<import('../types/api').AuthActionResponse>(
    '/auth/correct-email',
    payload,
  );
  return data;
}

export async function forgotPasswordRequest(email: string) {
  const { data } = await apiClient.post<import('../types/api').AuthActionResponse>(
    '/auth/forgot-password',
    { email },
  );
  return data;
}

export async function resetPasswordRequest(payload: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}) {
  const { data } = await apiClient.post<import('../types/api').AuthActionResponse>(
    '/auth/reset-password',
    payload,
  );
  return data;
}

export async function createProjectInvitation(
  projectId: string,
  payload: import('../types/api').CreateCollaborationInvitationPayload,
) {
  const { data } = await apiClient.post<import('../types/api').CollaborationInvitation>(
    `/projects/${projectId}/invitations`,
    payload,
  );
  return data;
}

export async function fetchProjectInvitations(
  projectId: string,
  params?: { status?: import('../types/api').CollaborationInvitationStatus; page?: number; size?: number },
) {
  const { data } = await apiClient.get<import('../types/api').InvitationPageResponse>(
    `/projects/${projectId}/invitations`,
    { params },
  );
  return data;
}

export async function fetchReceivedInvitations(params?: {
  status?: import('../types/api').CollaborationInvitationStatus;
  search?: string;
  page?: number;
  size?: number;
}) {
  const { data } = await apiClient.get<import('../types/api').InvitationPageResponse>(
    '/invitations/received',
    { params },
  );
  return data;
}

export async function fetchSentInvitations(params?: {
  status?: import('../types/api').CollaborationInvitationStatus;
  search?: string;
  page?: number;
  size?: number;
}) {
  const { data } = await apiClient.get<import('../types/api').InvitationPageResponse>(
    '/invitations/sent',
    { params },
  );
  return data;
}

export async function fetchCollaborationInvitation(invitationId: string) {
  const { data } = await apiClient.get<import('../types/api').CollaborationInvitation>(
    `/invitations/${invitationId}`,
  );
  return data;
}

export async function acceptCollaborationInvitation(invitationId: string) {
  const { data } = await apiClient.post<ProjectMember>(
    `/invitations/${invitationId}/accept`,
  );
  return data;
}

export async function declineCollaborationInvitation(invitationId: string) {
  const { data } = await apiClient.post<import('../types/api').CollaborationInvitation>(
    `/invitations/${invitationId}/decline`,
  );
  return data;
}

export async function cancelCollaborationInvitation(invitationId: string) {
  const { data } = await apiClient.post<import('../types/api').CollaborationInvitation>(
    `/invitations/${invitationId}/cancel`,
  );
  return data;
}

export async function resendCollaborationInvitation(invitationId: string) {
  const { data } = await apiClient.post<import('../types/api').CollaborationInvitation>(
    `/invitations/${invitationId}/resend`,
  );
  return data;
}

export async function fetchNotifications(params?: {
  page?: number;
  size?: number;
  unreadOnly?: boolean;
}) {
  const { data } = await apiClient.get<import('../types/api').NotificationPageResponse>(
    '/notifications',
    { params },
  );
  return data;
}

export async function fetchUnreadNotificationCount() {
  const { data } = await apiClient.get<{ unreadCount: number }>('/notifications/unread-count');
  return data.unreadCount;
}

export async function markNotificationRead(notificationId: string) {
  const { data } = await apiClient.patch<import('../types/api').UserNotification>(
    `/notifications/${notificationId}/read`,
  );
  return data;
}

export async function markAllNotificationsRead() {
  const { data } = await apiClient.patch<{ unreadCount: number }>('/notifications/read-all');
  return data.unreadCount;
}

export async function deleteNotificationItem(notificationId: string) {
  await apiClient.delete(`/notifications/${notificationId}`);
}

export type { AiActionType };
