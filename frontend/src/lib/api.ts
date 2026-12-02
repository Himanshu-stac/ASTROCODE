import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type {
  AddProjectMemberPayload,
  AddRoomMemberPayload,
  ApiErrorResponse,
  AuthResponse,
  ChatMessage,
  CreateFilePayload,
  CreateInvitationPayload,
  CreateProjectPayload,
  CreateRoomPayload,
  DocumentMetaResponse,
  HealthResponse,
  JoinRoomPayload,
  LoginPayload,
  ProjectDetail,
  ProjectFileNode,
  ProjectMember,
  ProjectSummary,
  RegisterPayload,
  RoomDetail,
  RoomInvitation,
  RoomParticipant,
  RoomRole,
  RoomSummary,
  SeedClaimResponse,
  UpdateFilePayload,
  UpdateProfilePayload,
  UpdateProjectPayload,
  UserProfile,
} from '../types/api';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

export const apiClient = axios.create({
  baseURL,
  timeout: 10000,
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

const AUTH_BYPASS_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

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
} {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as Partial<ApiErrorResponse> | undefined;
    if (data?.message) {
      return {
        message: data.message,
        fieldErrors: data.fieldErrors ?? {},
      };
    }
    if (error.message) {
      return { message: error.message, fieldErrors: {} };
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

export async function addProjectMember(
  projectId: string,
  payload: AddProjectMemberPayload,
): Promise<ProjectMember> {
  const { data } = await apiClient.post<ProjectMember>(`/projects/${projectId}/members`, payload);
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
