# ASTROCODE — API Documentation

> Tagline: **"CHILL, PILL and CODE"**

Base URL (local dev): `http://localhost:8080/api` (proxied via Vite at `/api`).

## Conventions
- All errors return a standardized `ApiErrorResponse` JSON payload via `GlobalExceptionHandler` or Spring Security handlers:
  ```json
  {
    "timestamp": "2026-12-02T01:25:00Z",
    "status": 400,
    "error": "Bad Request",
    "message": "Validation failed",
    "path": "/api/...",
    "fieldErrors": {}
  }
  ```
- Protected routes require `Authorization: Bearer <accessToken>`.
- Refresh tokens are issued and rotated strictly via `HttpOnly; SameSite=Lax; Path=/api/auth` cookies (`devsync_refresh`) and are never exposed in JSON payloads.

## Phase 1 Endpoints

### `GET /api/health`
Verifies application readiness and active PostgreSQL database connectivity (`SELECT 1`).
- **Auth**: Public

### `GET /actuator/health`
Spring Boot Actuator health endpoint exposing database and diskSpace health indicators.

## Phase 2 Endpoints (Authentication & User Management)

### `POST /api/auth/register`
Registers a new developer account, hashes the password with BCrypt (strength 12), assigns default `USER` role, sets the `HttpOnly` refresh cookie, and returns an `AuthResponse`.
- **Auth**: Public
- **Request Body**: `{ "username", "email", "password", "fullName" }`
- **Responses**: `201 Created`, `400 Bad Request` (validation), `409 Conflict` (duplicate email or username)

### `POST /api/auth/login`
Authenticates by email or username + password, sets a new `HttpOnly` refresh cookie, and returns `AuthResponse`.
- **Auth**: Public
- **Request Body**: `{ "identifier", "password" }`
- **Responses**: `200 OK`, `401 Unauthorized`

### `POST /api/auth/refresh`
Validates the `devsync_refresh` `HttpOnly` cookie, rotates the refresh token (revoking the old one and issuing a new one, with reuse detection that revokes all active user tokens on replay), and returns a fresh `AuthResponse`.
- **Auth**: Public (cookie-based)
- **Responses**: `200 OK`, `401 Unauthorized`

### `POST /api/auth/logout`
Revokes the active refresh token in PostgreSQL and clears the `devsync_refresh` cookie (`Max-Age=0`).
- **Auth**: Public
- **Responses**: `204 No Content`

### `GET /api/users/me`
Returns the authenticated user's profile (`UserProfileResponse`).
- **Auth**: Bearer JWT required
- **Responses**: `200 OK`, `401 Unauthorized`

### `PUT /api/users/me`
Updates the authenticated user's `fullName`, `username`, `bio`, and `avatarUrl`.
- **Auth**: Bearer JWT required
- **Responses**: `200 OK`, `400 Bad Request`, `401 Unauthorized`, `409 Conflict`

### `GET /api/users/{id}`
Returns a user's public profile (`PublicUserResponse` without email).
- **Auth**: Bearer JWT required

### `GET /api/users/admin/check`
Verifies role-based authorization (`@PreAuthorize("hasRole('ADMIN')")`).
- **Auth**: Bearer JWT with `ADMIN` role required (`403 Forbidden` for non-admins)

## Phase 3 Endpoints (Dashboard, Projects & Hierarchical Files)

### `POST /api/projects`
Creates a new coding project, assigns the creator as `OWNER` in `project_members`, and seeds a starter `src` folder, starter source file, and `README.md`.
- **Auth**: Bearer JWT required
- **Request Body**: `{ "name", "description", "defaultLanguage" }`
- **Responses**: `201 Created`, `400 Bad Request`, `401 Unauthorized`

### `GET /api/projects?search=`
Lists all projects where the authenticated user is a member, ordered by `lastOpenedAt DESC`, optionally filtered by name or description.
- **Auth**: Bearer JWT required

### `GET /api/projects/{projectId}`
Opens a project, updates `lastOpenedAt`, and returns `ProjectDetailResponse` (`project`, `members`, `files`).
- **Auth**: Bearer JWT required (project member only; `403 Forbidden` for non-members)

### `PUT /api/projects/{projectId}`
Renames or updates project metadata (`name`, `description`, `defaultLanguage`).
- **Auth**: Bearer JWT required (`OWNER` only; `403 Forbidden` for non-owners)

### `DELETE /api/projects/{projectId}`
Deletes a project and cascades to members and files.
- **Auth**: Bearer JWT required (`OWNER` only; `403 Forbidden` for non-owners)

### `GET /api/projects/{projectId}/members`
Lists project members and roles (`OWNER`, `EDITOR`, `VIEWER`).
- **Auth**: Bearer JWT required (project member only)

### `POST /api/projects/{projectId}/members`
Adds a collaborator by `identifier` (username or email) with role `EDITOR` or `VIEWER`.
- **Auth**: Bearer JWT required (`OWNER` only)
- **Responses**: `201 Created`, `400 Bad Request`, `403 Forbidden`, `404 Not Found`, `409 Conflict`

### `DELETE /api/projects/{projectId}/members/{memberId}`
Removes a non-owner collaborator from the project.
- **Auth**: Bearer JWT required (`OWNER` only)

### `GET /api/projects/{projectId}/files` & `POST /api/projects/{projectId}/files`
Lists all files/folders in the project or creates a new `FILE` / `FOLDER` (root or nested under `parentId`).
- **Auth**: `GET` requires membership; `POST` requires `OWNER` or `EDITOR` (`403 Forbidden` for `VIEWER`)

### `GET /api/files/{fileId}`, `PUT /api/files/{fileId}`, & `DELETE /api/files/{fileId}`
Fetches, updates (rename, edit content, change language, move folder), or deletes a file/folder (folder deletes cascade to nested descendants).
- **Auth**: `GET` requires membership; `PUT`/`DELETE` require `OWNER` or `EDITOR` (`403 Forbidden` for `VIEWER`)

## Phase 5 Endpoints (Real-Time CRDT Collaboration)

### `WS /ws/yjs/{fileId}?token=<accessToken>&roomId=<optionalRoomId>`
Binary `y-websocket` endpoint for CRDT document synchronization (`MSG_SYNC`) and collaborator cursor/presence awareness (`MSG_AWARENESS`).
- **Auth**: JWT token validated in `YjsHandshakeInterceptor`; validates direct project membership or, when `roomId` is supplied, active `RoomMember` access (`VIEWER` and `INTERVIEWER` mutations are blocked server-side, and active Yjs sessions are evicted on `RoomAccessRevokedEvent` or `RoomClosedEvent`).

### `GET /api/documents/{fileId}/meta`
Returns CRDT persistence metadata (`hasCrdtState`, `batchCount`, `canEdit`) for a project file.

### `POST /api/documents/{fileId}/seed-claim`
Atomically claims initial CRDT seed ownership (`{ "shouldSeed": true | false }`) when opening a file with no prior `document_updates`.

### `POST /api/documents/{fileId}/compact`
Replaces accumulated `document_updates` rows with a single compacted Base64 Yjs state snapshot (`{ "stateBase64", "content" }`) and synchronizes `project_files.content`.

## Phase 6 Endpoints (Coding Rooms & Real-Time Chat)

### `POST /api/rooms` & `GET /api/rooms`
Creates a coding room linked to a `Project` (returning a unique `DS-XXXX-XXXX` code and `OWNER` membership) or lists rooms where the authenticated user is a member.
- **Auth**: Bearer JWT required (`POST` requires `OWNER` or `EDITOR` access on the target project)

### `GET /api/rooms/{roomIdOrCode}`
Loads room metadata, participants (with live online/offline status), invitations (`OWNER` only), and chronological chat history.
- **Auth**: Bearer JWT required (room member only; `403 Forbidden` for unauthorized users)

### `POST /api/rooms/join`
Joins an active room via `{ "roomIdentifier", "inviteToken" }`: invitation links assign the invited `RoomRole`; open `PUBLIC` rooms allow joining by UUID/room code as least-privilege `VIEWER`; `PRIVATE` rooms reject non-invited join attempts (`403 Forbidden`).

### `POST /api/rooms/{roomId}/invitations`, `POST /api/rooms/{roomId}/members`, `PUT /api/rooms/{roomId}/members/{memberId}/role`, & `DELETE /api/rooms/{roomId}/members/{memberId}`
Room `OWNER` endpoints to generate targeted/open expiring invitation tokens (`/rooms/join/{token}`), add members directly, change non-owner roles (`EDITOR`, `VIEWER`, `INTERVIEWER`), and remove collaborators (disconnecting live WebSockets).

### `POST /api/rooms/{roomId}/leave` & `POST /api/rooms/{roomId}/close`
Removes non-owner participants (`leave`) or transitions the room to `CLOSED` (`OWNER` only), recording system chat notices and closing connected room WebSockets.

### `GET /api/rooms/{roomId}/messages` & `POST /api/rooms/{roomId}/messages`
Retrieves persisted PostgreSQL `chat_messages` or sends a REST fallback chat message (`201 Created`).

### `WS /ws/rooms/{roomId}?token=<accessToken>`
Native text/JSON WebSocket channel validated via `RoomHandshakeInterceptor` for active room members.
- **Client Frames**: `{"type":"CHAT_SEND","content":"..."}`, `{"type":"TYPING","typing":true|false}`
- **Server Broadcasts**: `CHAT_MESSAGE`, `TYPING`, `PRESENCE_UPDATE` (`onlineUserIds`), `ROLE_UPDATED`, `MEMBER_REMOVED`, `ROOM_CLOSED`

## Code Execution Endpoints (OnlineCompiler.io Only)

### `POST /api/executions` (alias: `POST /api/execution/run`)
Submits source code (`java`, `python`, `c`, `cpp`), optional `stdin`, `projectId`, and `fileId` to `ExecutionService` -> `OnlineCompilerClient` (`POST /api/run-code-sync/`), persists the result in `execution_history`, and returns a normalized `ExecutionResponse` (`status`, `statusId`, `stdout`, `stderr`, `compileOutput`, `compileError`, `executionTime`, `memoryUsageKb`, `memory`, `timedOut`).
- **Auth**: Bearer JWT required (plus project membership check if `projectId` or `fileId` is provided)
- **Limits & Errors**: `400 Bad Request` (empty code, unsupported language, size limit), `403 Forbidden` (non-member), `429 Too Many Requests` (rate limit), `503 Service Unavailable` (OnlineCompiler.io unavailable/unconfigured/auth failure without leaking credentials), `504 Gateway Timeout` (OnlineCompiler.io timeout)

### `GET /api/executions/{id}`, `GET /api/executions/history`, & `GET /api/projects/{projectId}/executions` (aliases: `/api/execution/history`, `/api/execution/{id}`)
Retrieves a single execution result (`OWNER` of execution or project member) or the latest 25 persisted runs scoped to the user or `projectId`.

## Phase 8 Endpoints & WebSocket Signaling (WebRTC Audio/Video Calls)

### `GET /api/rooms/{roomId}/rtc/config`
Returns ICE server configuration (`iceServers`: STUN/TURN from environment variables) and SFU readiness metadata (`mode`, `maxMeshParticipants`, `sfuConfigured`, `livekitUrl`).
- **Auth**: Bearer JWT required (active `RoomMember` only; `403 Forbidden` for non-members)

### `GET /api/rooms/{roomId}/rtc/participants`
Lists active call participants in the room (`userId`, `username`, `fullName`, `audioEnabled`, `videoEnabled`, `screenSharing`, `joinedAt`).
- **Auth**: Bearer JWT required (active `RoomMember` only)

### `WS /ws/rooms/{roomId}?token=<accessToken>` (WebRTC Signaling Extension)
- **Client Frames**:
  - `{"type":"CALL_JOIN","audioEnabled":true,"videoEnabled":true,"screenSharing":false}`
  - `{"type":"CALL_LEAVE"}`
  - `{"type":"CALL_MEDIA_STATE","audioEnabled":true|false,"videoEnabled":true|false,"screenSharing":true|false}`
  - `{"type":"RTC_OFFER","targetUserId":"<uuid>","sdp":{...}}`
  - `{"type":"RTC_ANSWER","targetUserId":"<uuid>","sdp":{...}}`
  - `{"type":"RTC_ICE_CANDIDATE","targetUserId":"<uuid>","candidate":{...}}`
- **Server Frames**:
  - `CALL_STATE`, `CALL_PEER_JOINED`, `CALL_PEER_LEFT`, `CALL_MEDIA_STATE`
  - Targeted relays (`RTC_OFFER`, `RTC_ANSWER`, `RTC_ICE_CANDIDATE` with `fromUserId`, strictly verifying both sender and target are room members)

## Phase 12 Endpoints & WebSocket Channel (Collaborative Technical Interviews)

### `GET /api/interviews`, `POST /api/interviews`, & `GET /api/interviews/{sessionId}`
Lists sessions for the authenticated participant (with difficulty, scheduled time, allowed languages, and candidate AI flag), creates a new interview workspace + starter solution file + optional test cases (`public`/`hidden`) + initial invitation (`INTERVIEWER`), or loads session details (private notes, invitations, rubric evaluation, and hidden test case inputs/expected outputs are redacted/omitted when `currentUserRole == CANDIDATE`).

### `POST /api/interviews/join`, `GET/POST /api/interviews/{sessionId}/invitations`, & `DELETE /api/interviews/{sessionId}/invitations/{invitationId}`
Lets a candidate claim an invitation `token` or `roomCode` (`POST /api/interviews/join`) or lets an interviewer list, issue, and revoke invitations (`403 Forbidden` for `CANDIDATE`).

### `POST /api/interviews/{sessionId}/lifecycle` & `PATCH /api/interviews/{sessionId}/settings`
Interviewer-only endpoints (`403 Forbidden` for `CANDIDATE`) to manage validated session lifecycle transitions (`START`, `PAUSE`, `RESUME`, `CANCEL`, `RESCHEDULE`) and live session settings (`difficulty`, `allowedLanguages`, `allowCandidateAi`, `executionTimeLimitMs`, `memoryLimitKb`), synchronizing candidate backing-project permissions (`EDITOR` vs read-only `VIEWER`) and broadcasting `INTERVIEW_LIFECYCLE_UPDATED` / `INTERVIEW_SETTINGS_UPDATED` over WebSocket.

### `PUT /api/interviews/{sessionId}/problem` & `POST /api/interviews/{sessionId}/timer`
Interviewer-only endpoints (`403 Forbidden` for `CANDIDATE`) to update the problem statement/language and control the countdown timer (`START`, `PAUSE`, `RESET`, `ADD_TIME`), broadcasting live updates via `/ws/interviews/{sessionId}`.

### `PUT/POST /api/interviews/{sessionId}/test-cases`, `DELETE /api/interviews/{sessionId}/test-cases/{testCaseId}`, & `POST /api/interviews/{sessionId}/run-tests`
Interviewer-only test case management (`public` & `hidden` cases with expected stdout) plus sandboxed test suite execution via **OnlineCompiler.io** (`/run-tests`), returning per-test verdicts (`Accepted`, `Wrong Answer`, `Compilation Error`, `Runtime Error`, `Time Limit Exceeded`, `Memory Limit Exceeded`), runtime/memory metrics, and strict redaction of hidden test inputs/expected/actual outputs for candidates.

### `POST /api/interviews/{sessionId}/submit`
Records a candidate/participant code submission snapshot with language, elapsed seconds, 3-second duplicate submission protection, and automatic test-suite grading when test cases are configured (hidden test details remain redacted for candidates).

### `GET/POST /api/interviews/{sessionId}/chat`
Persists and broadcasts real-time interview room chat messages (`INTERVIEW_CHAT_MESSAGE`) scoped strictly to authenticated session participants.

### `GET /api/interviews/{sessionId}/rtc/config` & `GET /api/interviews/{sessionId}/rtc/participants`
Returns STUN/TURN ICE server configuration and active WebRTC call participants for the interview room.

### `GET/POST/PUT/DELETE /api/interviews/{sessionId}/notes*` & `PUT /api/interviews/{sessionId}/evaluation`
Strictly interviewer-only endpoints (`403 Forbidden` for `CANDIDATE` and non-participants) for confidential notes and 7-category scoring rubric evaluation (`problemSolvingScore`, `codeCorrectnessScore`, `codeQualityScore`, `complexityScore`, `communicationScore`, `testingDebuggingScore`, `technicalUnderstandingScore`, `overallScore`, `recommendation`, `feedbackText`, `summaryText`).

### `POST /api/interviews/{sessionId}/ai-evaluate` & `POST /api/interviews/{sessionId}/ai-assist`
- `ai-evaluate`: Interviewer-only advisory Gemini evaluation (`CODE_QUALITY`, `COMPLEXITY_ANALYSIS`, `IMPROVEMENTS`, `PERFORMANCE_SUMMARY`, `FOLLOW_UP_QUESTIONS`) using `gemini-3.5-flash-lite` + existing circuit-breaker/quota controls; optionally saves output to private interviewer notes.
- `ai-assist`: Participant AI assistant; strictly enforces `403 Forbidden` for `CANDIDATE` when `allowCandidateAi == false`.

### `POST /api/interviews/{sessionId}/end` & `GET /api/interviews/{sessionId}/summary`
Ends the interview session (`INTERVIEWER` only, downgrading candidates to read-only `VIEWER`) or retrieves the downloadable/printable session report (omitting private notes, evaluation rubric, and hidden test case internals for `CANDIDATE`).

### `WS /ws/interviews/{sessionId}?token=<accessToken>`
Authenticates participants and pushes real-time `INTERVIEW_PRESENCE`, `INTERVIEW_TIMER_UPDATED`, `INTERVIEW_LIFECYCLE_UPDATED`, `INTERVIEW_SETTINGS_UPDATED`, `INTERVIEW_PROBLEM_UPDATED`, `INTERVIEW_TEST_CASES_UPDATED`, `INTERVIEW_PARTICIPANT_JOINED`, `INTERVIEW_SUBMISSION_CREATED`, `INTERVIEW_CHAT_MESSAGE`, `INTERVIEW_ENDED`, and WebRTC signaling (`CALL_STATE`, `CALL_PEER_JOINED`, `CALL_PEER_LEFT`, `CALL_MEDIA_STATE`, `RTC_OFFER`, `RTC_ANSWER`, `RTC_ICE_CANDIDATE`) frames.

## Phase 11 Endpoints (Project Version History)

### `GET /api/projects/{projectId}/versions`
Lists project version snapshots newest-first (`versionNumber`, `description`, `snapshotType`: `MANUAL` | `AUTO_CHECKPOINT` | `PRE_RESTORE` | `RESTORE`, `fullSnapshot`, `changedFilesCount`, `contributorUsername`, `contributorName`, `createdAt`, `changedFiles`).
- **Auth**: Bearer JWT required (project member; `403 Forbidden` for non-members)

### `POST /api/projects/{projectId}/versions`
Creates a manual checkpoint (`checkpoint: false`) or debounced auto-checkpoint (`checkpoint: true`). Returns `201 Created` (`created: true`) or `200 OK` (`created: false`) if debounced/unchanged.
- **Auth**: Bearer JWT required (`OWNER`/`EDITOR` only; `403 Forbidden` for `VIEWER`)

### `GET /api/projects/{projectId}/versions/compare?baseVersionId=...&targetVersionId=...`
Computes line-by-line file diffs (`CONTEXT`, `ADDED`, `REMOVED`) and `+additions/-deletions` counts between `baseVersionId` and `targetVersionId` (or the live current workspace when `targetVersionId` is omitted).

### `POST /api/projects/{projectId}/versions/{versionId}/restore`
Restores project files and folders to `versionId`, automatically saves a `PRE_RESTORE` safety snapshot if needed, clears stale CRDT `document_updates`, closes active Yjs sessions (`4409`/`4404`), broadcasts `VERSION_RESTORED` over `/ws/rooms/{roomId}`, and records a `RESTORE` audit snapshot.
- **Auth**: Bearer JWT required (`OWNER`/`EDITOR` only; `403 Forbidden` for `VIEWER` and non-members)

## Phase 10 Endpoints (GitHub OAuth, Import & Source Control)

### `GET /api/github/status`, `GET /api/github/oauth/authorize-url`, `POST /api/github/oauth/callback`, & `DELETE /api/github/connection`
Manages GitHub OAuth connection lifecycle (`DISCONNECTED`, `CONNECTED`, `REVOKED`) using backend-stored AES-GCM encrypted tokens and single-use `state` CSRF verification; never returns access tokens to the client.

### `GET /api/github/repositories`, `.../branches`, `.../tree`, `.../file`, & `POST /api/github/repositories/import`
Lists repositories, branches, recursive file trees, live file previews, and imports a selected repository/branch into a linked ASTROCODE `Project` + `ProjectGitHubLink`.

### `GET /api/github/projects/{projectId}`, `PUT /api/github/projects/{projectId}/branch`, & `POST /api/github/projects/{projectId}/push`
Loads linked repository branch list + recent commit history, switches active branch, and commits/pushes selected ASTROCODE files to GitHub via the Git Data API (`OWNER`/`EDITOR` only).

## Phase 9 Endpoints (AI Coding Assistant)

### `GET /api/ai/status`
Returns active backend AI configuration metadata (`provider`, `model`, `externalConfigured`, `rateLimitPerMinute`, `maxCodeBytes`, `maxPromptBytes`, `maxContextBytes`, `maxOutputTokens`, `fallbackModels`, `circuitState`, and authenticated user/global remaining quota counts) without exposing secrets.

### `GET /api/ai/metrics`
Returns sanitized in-memory AI reliability telemetry (`totalRequests`, `successfulRequests`, `failedRequests`, `rateLimitedRequests`, `circuitBreakerRejections`, `retryAttempts`, `fallbackAttempts`, `timeoutFailures`, `duplicateRejections`, `averageLatencyMs`, token totals, and per-model circuit breaker snapshots) without prompts, source code, user PII, or API keys.

### `POST /api/ai/chat`, `POST /api/ai/explain`, & `POST /api/ai/review`
Submits an AI coding request (`conversationId`, optional `projectId`, `actionType`: `CHAT`, `EXPLAIN_CODE`, `FIND_BUGS`, `SUGGEST_FIX`, `GENERATE_CODE`, `OPTIMIZE_CODE`, `TIME_COMPLEXITY`, `SPACE_COMPLEXITY`, `GENERATE_TESTS`, `EXPLAIN_ERROR`, `REVIEW_QUALITY`, `prompt`, `language`, `fileName`, `selectedCode`, `fileContent`, `compilationError`) to the configured `LLMProvider` and persists user + assistant `AIMessage` records.
- **Auth & Limits**: Bearer JWT required; enforces project membership if `projectId` provided (`403 Forbidden`), prompt/code/combined-context/output-token caps (`400 Bad Request`), per-user & global RPM/daily/concurrency/in-flight-duplicate quotas (`429 Too Many Requests` with `Retry-After`), circuit-breaker protection & bounded backoff retries/free-tier model fallback (`503 Service Unavailable`), and bounded HTTP timeouts (`504 Gateway Timeout`).

### `GET /api/ai/conversations`, `GET /api/ai/conversations/{id}`, & `DELETE /api/ai/conversations/{id}`
Lists the user's latest 25 persisted AI conversations (optionally filtered by `projectId`), fetches full chronological `AIMessage` history, or deletes an owned conversation.

---

## Phase 12 Endpoints (Email Verification, Password Recovery, Collaboration Invitations & Notifications)

### Email Verification & Password Recovery (`/api/auth/*`)
- `GET /api/auth/verify-email/preview?token=...`: Non-mutating validation preview (`valid`, `expired`, `alreadyUsed`, `maskedEmail`, `username`, `message`) so link scanners cannot auto-consume tokens.
- `POST /api/auth/verify-email`: Single-use explicit verification confirmation requiring `{ token, password | newPassword }`. Supports pre-registration takeover protection (`newPassword`), revokes prior sessions if password updated, emits `Welcome` email & `EMAIL_VERIFIED` notification, and links any pending unregistered collaboration invitations matching the verified email.
- `POST /api/auth/resend-verification`: Issues a replacement SHA-256 hashed verification token respecting `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` (`429 Too Many Requests` with `Retry-After`) and uniform responses preventing account enumeration.
- `GET /api/auth/verification-status`: Returns verification enforcement/delivery flags globally; returns `emailVerified`, `verificationRequired`, `maskedEmail`, and `cooldownRemainingSeconds` only when authenticated.
- `POST /api/auth/correct-email`: Authenticated credential-bound update (`identifier`, `password`, `newEmail`) allowing unverified users to fix a mistyped address before activation.
- `POST /api/auth/forgot-password`: Rate-limited generic `200 OK` password reset trigger sending single-use 30-minute reset links.
- `POST /api/auth/reset-password`: Validates reset token + password complexity, updates BCrypt hash, increments `user.token_version`, revokes all refresh tokens, closes active WebSocket sessions (`yjs`, `rooms`, `interviews`, `notifications`), and emits `Password changed` email & notification.

### Consent-Based Project Collaboration Invitations
*(Note: The legacy immediate-addition bypass endpoint `POST /api/projects/{projectId}/members` has been permanently removed.)*
- `POST /api/projects/{projectId}/invitations`: Project `OWNER` sends an invitation (`recipient` email or username, `requestedRole`: `EDITOR` | `VIEWER`, optional `message`). Prevents self-invitations, duplicate `PENDING` invites, `OWNER` escalation, and inviting existing members. Supports unregistered email recipients cleanly.
- `GET /api/projects/{projectId}/invitations`: `OWNER` paginated list of project invitations filterable by `status` (`PENDING`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `CANCELLED`).
- `GET /api/invitations/received` & `GET /api/invitations/sent`: Paginated invitation inbox and sent views supporting optional `status` filter and `search`.
- `GET /api/invitations/{invitationId}`: Returns minimal review metadata strictly for the inviter, project owner, or verified intended recipient.
- `POST /api/invitations/{invitationId}/accept`: Atomic (`PESSIMISTIC_WRITE`) transaction re-verifying recipient email identity, project existence, and inviter `OWNER` status before creating `ProjectMember` and notifying the inviter.
- `POST /api/invitations/{invitationId}/decline`: Marks `DECLINED` without granting access; notifies inviter.
- `POST /api/invitations/{invitationId}/cancel`: Project `OWNER` cancels a `PENDING` invitation and notifies the recipient.
- `POST /api/invitations/{invitationId}/resend`: Project `OWNER` resends a `PENDING` invitation after cooldown expiry (`COLLABORATION_INVITE_RESEND_COOLDOWN_SECONDS`).
- `PATCH /api/projects/{projectId}/members/{memberId}/role`: Project `OWNER` updates an active collaborator's role (`EDITOR` <-> `VIEWER`) and emits a `PROJECT_ROLE_CHANGED` notification.

### Persistent & Real-Time Notifications (`/api/notifications/*` & `/ws/notifications`)
- `GET /api/notifications`: Paginated user-scoped notifications (`items`, `unreadCount`, `page`, `size`, `totalItems`, `totalPages`).
- `GET /api/notifications/unread-count`: Lightweight unread counter fallback.
- `PATCH /api/notifications/{notificationId}/read` & `PATCH /api/notifications/read-all`: Marks single or all owned notifications read (strictly scoped by `recipient_user_id`; reading/deleting notifications never auto-accepts invitations).
- `DELETE /api/notifications/{notificationId}`: Deletes an owned notification.
- `WS /ws/notifications?token=<accessToken>`: Authenticated real-time channel pushing `UNREAD_COUNT` on connect and `NOTIFICATION_CREATED` events after transaction commit.
