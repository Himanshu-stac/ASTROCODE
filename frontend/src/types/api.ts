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
  emailVerified?: boolean;
  verificationRequired?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  accessToken: string | null;
  tokenType: string | null;
  expiresIn: number;
  user: UserProfile;
  verificationRequired?: boolean;
  maskedEmail?: string | null;
  message?: string | null;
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

export type ExecutionLanguage = 'java' | 'python' | 'c' | 'cpp';

export interface ExecutionRequestPayload {
  projectId?: string;
  fileId?: string;
  language: string;
  sourceCode: string;
  stdin?: string;
}

export interface ExecutionResult {
  id: string;
  projectId: string | null;
  fileId: string | null;
  language: string;
  statusId: number | null;
  status: string;
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  compileError?: string | null;
  executionTime: string | null;
  memoryUsageKb: number | null;
  memory?: number | null;
  timedOut: boolean;
  createdAt: string;
}

export interface IceServerConfig {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface RtcConfigResponse {
  mode: 'mesh' | 'livekit' | string;
  maxMeshParticipants: number;
  sfuConfigured: boolean;
  livekitUrl: string | null;
  iceServers: IceServerConfig[];
}

export interface CallParticipant {
  userId: string;
  username: string;
  fullName: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  joinedAt: string;
}

export type RtcConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'failed';

export interface PeerMediaTile {
  userId: string;
  username: string;
  fullName: string;
  isSelf: boolean;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  stream: MediaStream | null;
  connectionState: string;
}

export type AiActionType =
  | 'CHAT'
  | 'EXPLAIN_CODE'
  | 'FIND_BUGS'
  | 'SUGGEST_FIX'
  | 'GENERATE_CODE'
  | 'OPTIMIZE_CODE'
  | 'TIME_COMPLEXITY'
  | 'SPACE_COMPLEXITY'
  | 'GENERATE_TESTS'
  | 'EXPLAIN_ERROR'
  | 'REVIEW_QUALITY';

export type AiRole = 'USER' | 'ASSISTANT';

export interface AiMessage {
  id: string;
  role: AiRole;
  actionType: AiActionType;
  content: string;
  language: string | null;
  fileName: string | null;
  selectionSnippet: string | null;
  provider: string | null;
  model: string | null;
  latencyMs: number | null;
  createdAt: string;
}

export interface AiConversationSummary {
  id: string;
  projectId: string | null;
  title: string;
  provider: string;
  model: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiConversationDetail {
  id: string;
  projectId: string | null;
  title: string;
  provider: string;
  model: string;
  createdAt: string;
  updatedAt: string;
  messages: AiMessage[];
}

export interface AiChatPayload {
  conversationId?: string | null;
  projectId?: string | null;
  actionType: AiActionType;
  prompt?: string;
  language?: string;
  fileName?: string;
  selectedCode?: string;
  fileContent?: string;
  compilationError?: string;
}

export interface AiChatResponse {
  conversationId: string;
  title: string;
  userMessage: AiMessage;
  assistantMessage: AiMessage;
  fallbackUsed?: boolean;
  retryCount?: number;
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  userMinuteRemaining?: number | null;
  userDailyRemaining?: number | null;
  userDailyLimit?: number | null;
}

export interface AiProviderStatus {
  provider: string;
  model: string;
  externalConfigured: boolean;
  rateLimitPerMinute: number;
  maxCodeBytes: number;
  maxPromptBytes?: number;
  maxContextBytes?: number;
  maxOutputTokens?: number;
  fallbackModels?: string[];
  circuitState?: string;
  userMinuteRemaining?: number | null;
  userDailyRemaining?: number | null;
  userDailyLimit?: number | null;
  globalDailyRemaining?: number | null;
  globalDailyLimit?: number | null;
}

export type GitHubConnectionStatus = 'CONNECTED' | 'REVOKED' | 'DISCONNECTED';

export interface GitHubStatus {
  oauthConfigured: boolean;
  connected: boolean;
  status: GitHubConnectionStatus | string;
  githubUsername: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  scopes: string | null;
  connectedAt: string | null;
}

export interface GitHubAuthorizeUrl {
  authorizeUrl: string;
  state: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  description: string | null;
  isPrivate: boolean;
  defaultBranch: string;
  language: string | null;
  htmlUrl: string | null;
  updatedAt: string | null;
}

export interface GitHubBranch {
  name: string;
  commitSha: string;
  isProtected: boolean;
}

export interface GitHubTreeEntry {
  path: string;
  type: 'blob' | 'tree' | string;
  size: number;
  sha: string;
}

export interface GitHubFilePreview {
  path: string;
  branch: string;
  sha: string;
  size: number;
  content: string;
  language: string;
}

export interface GitHubCommit {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  authorLogin: string | null;
  authoredAt: string | null;
  htmlUrl: string | null;
}

export interface GitHubProjectLink {
  projectId: string;
  repoFullName: string;
  repoOwner: string;
  repoName: string;
  defaultBranch: string;
  activeBranch: string;
  lastCommitSha: string | null;
  lastSyncedAt: string | null;
}

export interface GitHubProjectState {
  linked: boolean;
  connectionActive: boolean;
  link: GitHubProjectLink | null;
  branches: GitHubBranch[];
  commits: GitHubCommit[];
}

export interface ImportRepositoryPayload {
  owner: string;
  repo: string;
  branch?: string;
  projectName?: string;
  description?: string;
}

export interface ImportRepositoryResponse {
  project: ProjectSummary;
  link: GitHubProjectLink;
  importedFiles: number;
}

export interface CommitPushPayload {
  message: string;
  branch?: string;
  fileIds?: string[];
}

export interface GitHubPushResponse {
  commitSha: string;
  shortSha: string;
  branch: string;
  message: string;
  htmlUrl: string | null;
  filesCommitted: number;
}

export type SnapshotType = 'MANUAL' | 'AUTO_CHECKPOINT' | 'PRE_RESTORE' | 'RESTORE';
export type FileChangeType = 'ADDED' | 'MODIFIED' | 'DELETED' | 'UNCHANGED';

export interface VersionChangedFile {
  fileId: string | null;
  filePath: string;
  language: string | null;
  changeType: FileChangeType;
  additions: number;
  deletions: number;
}

export interface VersionSummary {
  id: string;
  projectId: string;
  versionNumber: number;
  description: string;
  snapshotType: SnapshotType;
  fullSnapshot: boolean;
  changedFilesCount: number;
  contributorId: string;
  contributorUsername: string;
  contributorName: string;
  createdAt: string;
  changedFiles: VersionChangedFile[];
}

export interface CreateVersionResponse {
  created: boolean;
  version: VersionSummary;
}

export interface DiffLine {
  kind: 'CONTEXT' | 'ADDED' | 'REMOVED' | string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
  text: string;
}

export interface FileDiff {
  filePath: string;
  language: string | null;
  changeType: FileChangeType;
  additions: number;
  deletions: number;
  baseContent: string;
  targetContent: string;
  lines: DiffLine[];
}

export interface VersionComparison {
  projectId: string;
  baseVersionNumber: number;
  baseLabel: string;
  targetVersionNumber: number | null;
  targetLabel: string;
  totalAdditions: number;
  totalDeletions: number;
  files: FileDiff[];
}

export interface RestoreVersionResponse {
  projectId: string;
  restoredToVersionNumber: number;
  restoredFilesCount: number;
  deletedFilesCount: number;
  restoreSnapshot: VersionSummary;
  preRestoreSnapshot: VersionSummary | null;
}

export type InterviewStatus = 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
export type InterviewDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type InterviewRole = 'INTERVIEWER' | 'CANDIDATE';
export type TimerStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'ENDED';
export type InterviewRecommendation =
  | 'STRONG_HIRE'
  | 'HIRE'
  | 'LEAN_HIRE'
  | 'NO_HIRE'
  | 'PENDING';

export interface InterviewTestCaseInput {
  title: string;
  input: string;
  expectedOutput: string;
  hidden: boolean;
}

export interface InterviewTestCase {
  id: string;
  title: string;
  input: string | null;
  expectedOutput: string | null;
  hidden: boolean;
  orderIndex: number;
}

export interface InterviewTestCaseResult {
  testCaseId: string;
  title: string;
  hidden: boolean;
  passed: boolean;
  verdict: string;
  input: string | null;
  expectedOutput: string | null;
  actualOutput: string | null;
  stderr: string | null;
  executionTimeMs: number | null;
  memoryUsageKb: number | null;
}

export interface InterviewTestSuiteRun {
  verdict: string;
  passedTests: number;
  totalTests: number;
  executionTimeMs: number | null;
  memoryUsageKb: number | null;
  compileOutput: string | null;
  stderr: string | null;
  results: InterviewTestCaseResult[];
}

export interface EvaluationRubric {
  problemSolvingScore: number | null;
  codeCorrectnessScore: number | null;
  codeQualityScore: number | null;
  complexityScore: number | null;
  communicationScore: number | null;
  testingDebuggingScore: number | null;
  technicalUnderstandingScore: number | null;
  overallScore: number | null;
  recommendation: InterviewRecommendation | null;
  feedbackText: string | null;
  summaryText: string | null;
}

export interface InterviewChatMessage {
  id: string;
  sessionId: string;
  senderId: string;
  senderUsername: string;
  senderName: string;
  content: string;
  createdAt: string;
}

export interface InterviewAiAdvisorResponse {
  advisory: boolean;
  action: string;
  provider: string;
  model: string;
  content: string;
  savedNoteId: string | null;
  latencyMs: number | null;
  fallbackUsed: boolean;
  totalTokens: number | null;
}

export interface InterviewParticipant {
  userId: string;
  username: string;
  fullName: string;
  role: InterviewRole;
  online: boolean;
  joinedAt: string;
}

export interface InterviewInvitation {
  id: string;
  token: string;
  invitedEmail: string | null;
  revoked: boolean;
  usedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface InterviewSubmission {
  id: string;
  submittedById: string;
  submittedByUsername: string;
  submittedByName: string;
  language: string;
  fileName: string;
  sourceCode: string;
  stdin: string | null;
  executionStatus: string | null;
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  executionTime: string | null;
  memoryUsageKb: number | null;
  elapsedSeconds: number;
  submittedAt: string;
  passedTests?: number | null;
  totalTests?: number | null;
  executionTimeMs?: number | null;
  testResults?: InterviewTestCaseResult[];
}

export interface InterviewNote {
  id: string;
  authorId: string;
  authorUsername: string;
  authorName: string;
  category: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewSummaryListItem {
  id: string;
  projectId: string;
  title: string;
  roomCode: string;
  problemTitle: string;
  defaultLanguage: string;
  status: InterviewStatus;
  timerStatus: TimerStatus;
  durationSeconds: number;
  remainingSeconds: number;
  currentUserRole: InterviewRole;
  participantCount: number;
  submissionCount: number;
  createdAt: string;
  endedAt: string | null;
  difficulty?: InterviewDifficulty;
  scheduledAt?: string | null;
  allowedLanguages?: string[];
  allowCandidateAi?: boolean;
}

export interface InterviewDetail {
  id: string;
  projectId: string;
  solutionFileId: string | null;
  title: string;
  roomCode: string;
  problemTitle: string;
  problemDescription: string;
  defaultLanguage: string;
  status: InterviewStatus;
  timerStatus: TimerStatus;
  durationSeconds: number;
  remainingSeconds: number;
  timerStartedAt: string | null;
  currentUserRole: InterviewRole;
  recommendation: InterviewRecommendation | null;
  overallScore: number | null;
  summaryText: string | null;
  participants: InterviewParticipant[];
  invitations: InterviewInvitation[];
  submissions: InterviewSubmission[];
  notes: InterviewNote[];
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  description?: string | null;
  difficulty?: InterviewDifficulty;
  allowedLanguages?: string[];
  scheduledAt?: string | null;
  pausedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  allowCandidateAi?: boolean;
  executionTimeLimitMs?: number;
  memoryLimitKb?: number;
  evaluation?: EvaluationRubric | null;
  testCases?: InterviewTestCase[];
  chatMessages?: InterviewChatMessage[];
}

export interface InterviewReport {
  sessionId: string;
  title: string;
  roomCode: string;
  problemTitle: string;
  defaultLanguage: string;
  status: InterviewStatus;
  viewerRole: InterviewRole;
  durationSeconds: number;
  elapsedSeconds: number;
  submissionCount: number;
  recommendation: InterviewRecommendation | null;
  overallScore: number | null;
  summaryText: string | null;
  participants: InterviewParticipant[];
  submissions: InterviewSubmission[];
  privateNotes: InterviewNote[];
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  description?: string | null;
  difficulty?: InterviewDifficulty;
  allowedLanguages?: string[];
  scheduledAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  allowCandidateAi?: boolean;
  evaluation?: EvaluationRubric | null;
  testCases?: InterviewTestCase[];
}

export interface CreateInterviewPayload {
  title: string;
  problemTitle: string;
  problemDescription: string;
  defaultLanguage?: string;
  starterCode?: string;
  durationMinutes?: number;
  invitedEmail?: string;
  description?: string;
  difficulty?: InterviewDifficulty;
  allowedLanguages?: string[];
  scheduledAt?: string;
  startImmediately?: boolean;
  allowCandidateAi?: boolean;
  executionTimeLimitMs?: number;
  memoryLimitKb?: number;
  testCases?: InterviewTestCaseInput[];
}

export interface SubmitInterviewSolutionPayload {
  language: string;
  fileName?: string;
  sourceCode: string;
  stdin?: string;
  executionStatus?: string;
  stdout?: string;
  stderr?: string;
  compileOutput?: string;
  executionTime?: string;
  memoryUsageKb?: number;
}

export interface AuthActionResponse {
  success: boolean;
  message: string;
  maskedEmail?: string | null;
  cooldownSeconds: number;
}

export interface VerificationPreviewResponse {
  valid: boolean;
  expired: boolean;
  alreadyUsed: boolean;
  maskedEmail: string | null;
  username: string | null;
  message: string;
}

export interface VerificationStatusResponse {
  emailVerified: boolean;
  verificationRequired: boolean;
  verificationEnforced: boolean;
  emailDeliveryEnabled: boolean;
  maskedEmail: string | null;
  cooldownRemainingSeconds: number;
}

export type CollaborationInvitationStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELLED';

export interface CollaborationInvitation {
  id: string;
  projectId: string;
  projectName: string;
  projectDescription: string | null;
  inviterUserId: string;
  inviterUsername: string;
  inviterFullName: string;
  recipientUserId: string | null;
  recipientUsername: string | null;
  recipientEmail: string;
  requestedRole: ProjectRole;
  status: CollaborationInvitationStatus;
  message: string | null;
  lastSentAt: string;
  createdAt: string;
  expiresAt: string;
  respondedAt: string | null;
  cancelledAt: string | null;
}

export interface InvitationPageResponse {
  items: CollaborationInvitation[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface CreateCollaborationInvitationPayload {
  recipient: string;
  requestedRole: 'EDITOR' | 'VIEWER';
  message?: string;
}

export type NotificationType =
  | 'COLLABORATION_INVITATION_RECEIVED'
  | 'COLLABORATION_INVITATION_ACCEPTED'
  | 'COLLABORATION_INVITATION_DECLINED'
  | 'COLLABORATION_INVITATION_CANCELLED'
  | 'COLLABORATION_INVITATION_EXPIRED'
  | 'PROJECT_ROLE_CHANGED'
  | 'PROJECT_ACCESS_REMOVED'
  | 'EMAIL_VERIFIED'
  | 'PASSWORD_CHANGED'
  | 'SECURITY_ALERT';

export interface UserNotification {
  id: string;
  recipientUserId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedProjectId: string | null;
  relatedInvitationId: string | null;
  read: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPageResponse {
  items: UserNotification[];
  unreadCount: number;
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}
