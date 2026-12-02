# DevSync — API Documentation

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

## Planned Endpoints (Phases 7–11)
- **Execution (Phase 7)**: `POST /api/executions`, `GET /api/executions/{id}`, `GET /api/projects/{id}/executions`
- **AI Assistant (Phase 9)**: `POST /api/ai/chat`, `POST /api/ai/explain`, `POST /api/ai/review`
- **GitHub & Versions (Phase 10)**: `GET /api/github/repositories`, `POST /api/github/connect`, `POST /api/github/import`, `POST /api/github/push`, `GET/POST /api/projects/{id}/versions`, `POST /api/versions/{id}/restore`
- **Interviews (Phase 11)**: `POST/GET /api/interviews`, `POST /api/interviews/{id}/submit`, `POST /api/interviews/{id}/notes`
