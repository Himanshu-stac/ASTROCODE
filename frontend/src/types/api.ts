export interface HealthResponse {
  status: 'UP' | 'DOWN';
  service: string;
  version: string;
  database: 'UP' | 'DOWN';
  timestamp: string;
}

export interface ApiErrorResponse {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
  fieldErrors?: Record<string, string>;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  fullName: string;
  bio: string | null;
  avatarUrl: string | null;
  roles: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: UserProfile;
}

export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
  fullName: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface UpdateProfilePayload {
  fullName: string;
  username: string;
  bio: string;
  avatarUrl: string;
}

export type ProjectRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export type FileNodeType = 'FILE' | 'FOLDER';

export interface ProjectSummary {
  id: string;
  name: string;
  description: string | null;
  defaultLanguage: string;
  ownerId: string;
  ownerUsername: string;
  currentUserRole: ProjectRole;
  memberCount: number;
  fileCount: number;
  lastOpenedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMember {
  id: string;
  userId: string;
  username: string;
  email: string;
  fullName: string;
  role: ProjectRole;
  joinedAt: string;
}

export interface ProjectFileNode {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  nodeType: FileNodeType;
  language: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail {
  project: ProjectSummary;
  members: ProjectMember[];
  files: ProjectFileNode[];
}

export interface CreateProjectPayload {
  name: string;
  description?: string;
  defaultLanguage?: string;
}

export interface UpdateProjectPayload {
  name: string;
  description?: string;
  defaultLanguage?: string;
}

export interface AddProjectMemberPayload {
  identifier: string;
  role: 'EDITOR' | 'VIEWER';
}

export interface CreateFilePayload {
  name: string;
  nodeType: FileNodeType;
  parentId?: string | null;
  language?: string;
  content?: string;
}

export interface UpdateFilePayload {
  name?: string;
  content?: string;
  language?: string;
  parentId?: string | null;
  moveToRoot?: boolean;
}

export interface DocumentMetaResponse {
  fileId: string;
  hasCrdtState: boolean;
  batchCount: number;
  canEdit: boolean;
}

export interface SeedClaimResponse {
  shouldSeed: boolean;
}

export interface ActiveCollaborator {
  clientId: number;
  userId: string;
  username: string;
  name: string;
  color: string;
  role: string;
  isSelf: boolean;
}

export type CrdtConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export type RoomVisibility = 'PRIVATE' | 'PUBLIC';
export type RoomStatus = 'ACTIVE' | 'CLOSED';
export type RoomRole = 'OWNER' | 'EDITOR' | 'VIEWER' | 'INTERVIEWER';
export type ChatMessageType = 'CHAT' | 'SYSTEM';

export interface RoomSummary {
  id: string;
  roomCode: string;
  name: string;
  description: string | null;
  projectId: string;
  projectName: string;
  ownerId: string;
  ownerUsername: string;
  visibility: RoomVisibility;
  status: RoomStatus;
  currentUserRole: RoomRole;
  memberCount: number;
  onlineCount: number;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RoomParticipant {
  id: string;
  userId: string;
  username: string;
  email: string;
  fullName: string;
  role: RoomRole;
  online: boolean;
  joinedAt: string;
}

export interface RoomInvitation {
  id: string;
  roomId: string;
  token: string;
  invitePath: string;
  invitedUsername: string | null;
  role: RoomRole;
  expiresAt: string;
  acceptedAt: string | null;
  revoked: boolean;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string | null;
  senderUsername: string;
  senderName: string;
  messageType: ChatMessageType;
  content: string;
  createdAt: string;
}

export interface RoomDetail {
  room: RoomSummary;
  participants: RoomParticipant[];
  invitations: RoomInvitation[];
  messages: ChatMessage[];
}

export interface CreateRoomPayload {
  projectId: string;
  name: string;
  description?: string;
  visibility?: RoomVisibility;
}

export interface JoinRoomPayload {
  roomIdentifier?: string;
  inviteToken?: string;
}

export interface CreateInvitationPayload {
  identifier?: string;
  role: RoomRole;
  expiresInHours?: number;
}

export interface AddRoomMemberPayload {
  identifier: string;
  role: RoomRole;
}

export interface TypingUser {
  userId: string;
  username: string;
  fullName: string;
}

export type RoomWsStatus = 'connecting' | 'connected' | 'disconnected';
