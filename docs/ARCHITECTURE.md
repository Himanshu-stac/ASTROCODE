# ASTROCODE — System Architecture

> Tagline: **"CHILL, PILL and CODE"** | **Production-Refactored Architecture Baseline**

## 1. Architectural Style
ASTROCODE uses a **modular monolith** architecture for the core business backend (Spring Boot), paired with a decoupled **React + TypeScript** SPA frontend and dedicated real-time/execution infrastructure:

- **Frontend (`frontend/`)**: React 18/19 + TypeScript + Vite + Tailwind CSS + Monaco Editor + Zustand + Axios + Yjs client (`yjs`, `y-websocket`).
- **Primary Business Backend (`backend/`)**: Java (JDK 21 target / JDK 25 runtime) + Spring Boot `3.5.7` + Spring Security + Spring Data JPA + Spring WebSocket + Spring Validation + Spring Boot Actuator + Flyway.
- **Database**: PostgreSQL 16 (normalized relational schema, UUID primary keys, Flyway migrations).
- **Real-time Infrastructure**:
  - **CRDT Collaboration**: Yjs (`y-websocket` sync server / persistence bridge) for conflict-free simultaneous editing, live cursors, selections, and awareness.
  - **Presence, Chat & WebRTC Signaling**: Spring WebSocket (STOMP / native WebSocket with JWT handshake validation).
  - **Audio / Video / Screen Share**: WebRTC peer mesh for 1:1 and small rooms using configurable STUN/TURN servers, abstracted behind a signaling interface ready for future SFU (e.g., LiveKit) scaling.
- **External Integrations (Backend-Mediated)**:
  - **Code Execution**: **OnlineCompiler.io API** (`/api/run-code-sync/`) as the sole external execution provider behind strict backend validation, size limits, timeouts, and per-user rate limiting (all `ONLINECOMPILER_API_KEY` credentials remain strictly on the Spring Boot backend).
  - **AI Coding Assistant**: Configurable LLM provider (`openai`, `anthropic`, `gemini`, or local dev mock adapter when key absent) mediated exclusively by Spring Boot so API keys never reach the browser.
  - **Version Control**: GitHub OAuth 2.0 + GitHub REST API with encrypted server-side token storage.

## 2. High-Level Component Diagram

```
+-------------------------------------------------------------------+
|                     Browser (React + TypeScript)                  |
|  - Design System UI   - Monaco + Yjs CRDT   - WebRTC MediaClient  |
|  - Zustand State      - Axios REST Client   - WebSocket Client    |
+-------------------+-------------------------+---------------------+
                    | HTTPS / REST            | WSS (Yjs + WS)
                    v                         v
+-----------------------------------+   +---------------------------+
|     Spring Boot Backend (8080)    |   |  Y-WebSocket Sync Server  |
|  - Security / JWT / RBAC          |   |  - CRDT State Sync        |
|  - Project & File Service         |   |  - Awareness / Cursors    |
|  - Room & Interview Service       |   |  - Debounced Persistence  |
|  - Chat & WebRTC Signaling (WS)   |   +-------------+-------------+
|  - Execution (OnlineCompiler.io)  |                 |
|  - AI Service (Configurable LLM)  |                 |
|  - GitHub OAuth & Sync Service    |                 |
|  - Version Snapshot Service       |                 |
+-----------------+-----------------+                 |
                  | JDBC / Flyway                     |
                  v                                   |
+-----------------------------------+                 |
|        PostgreSQL 16 (5432)       |<----------------+
+-----------------------------------+
```

## 3. Repository Folder Structure

```text
DEVSYNC/
├── backend/
│   ├── Dockerfile
│   ├── pom.xml
│   ├── mvnw / mvnw.cmd
│   └── src/
│       ├── main/
│       │   ├── java/com/devsync/
│       │   │   ├── DevSyncApplication.java
│       │   │   ├── common/
│       │   │   │   ├── config/          # SecurityConfig, CorsConfig, WebSocketConfig, AppProperties
│       │   │   │   ├── exception/       # GlobalExceptionHandler, ApiErrorResponse, domain exceptions
│       │   │   │   └── web/             # HealthController, ApiResponse wrappers
│       │   │   ├── auth/                # (Phase 2) JWT, AuthController, AuthService, User entities
│       │   │   ├── project/             # (Phase 3) Projects, File explorer, ProjectMembers
│       │   │   ├── collaboration/       # (Phase 5) Document persistence & Yjs snapshots
│       │   │   ├── room/                # (Phase 6) CodingRooms, Invitations, Chat, Presence
│       │   │   ├── execution/           # ExecutionController, ExecutionService, OnlineCompilerClient, RateLimit
│       │   │   ├── signaling/           # (Phase 8) WebRTC signaling over WebSocket
│       │   │   ├── ai/                  # (Phase 9) LLM provider abstraction & AI conversations
│       │   │   ├── github/              # (Phase 10) GitHub OAuth & repo sync
│       │   │   ├── version/             # (Phase 10) Debounced snapshots, diff & restore
│       │   │   └── interview/           # (Phase 11) Interview sessions, notes, submissions
│       │   └── resources/
│       │       ├── application.yml
│       │       ├── application-dev.yml
│       │       ├── application-prod.yml
│       │       └── db/migration/        # Flyway SQL migrations (V1__...)
│       └── test/java/com/devsync/       # JUnit 5 + Mockito + SpringBootTest
├── frontend/
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/
│       ├── components/
│       │   ├── ui/                      # Button, Input, Card, Modal, Badge
│       │   └── layout/                  # Navbar, Sidebar, AppShell
│       ├── pages/                       # LandingPage, WorkspaceShellPage, etc.
│       ├── lib/                         # Axios client, utils
│       ├── store/                       # Zustand stores
│       ├── types/                       # Shared TypeScript interfaces
│       └── styles/ / index.css          # Theme variables & Tailwind layers
├── docs/                                # Architecture, DB, API, Roadmap, Testing, Deployment
├── docker-compose.yml
├── .env.example
├── .gitignore
└── PROJECT_STATUS.md
```

## 4. Key Security & Scalability Decisions
1. **Zero Secret Exposure**: `ONLINECOMPILER_API_KEY`, LLM API keys, JWT secrets, and GitHub OAuth secrets remain strictly in backend environment variables.
2. **External Execution Isolation**: User code never runs inside the Spring Boot JVM; all execution is delegated to **OnlineCompiler.io** with source/stdin size bounds, request timeouts, and per-user sliding-window rate limiting.
3. **CRDT Over Keystroke Broadcast**: Simultaneous editing uses Yjs CRDT state vectors (`y-websocket`), preventing overwrite races and enabling clean offline reconnection.
4. **Efficient Version Storage**: Debounced binary Yjs state updates + explicit human-readable `version_snapshots` avoid per-keystroke database bloat.
5. **Strict RBAC + Room ACLs**: Global roles (`USER`, `ROOM_OWNER`, `INTERVIEWER`, `ADMIN`) plus room-level roles (`OWNER`, `EDITOR`, `VIEWER`, `INTERVIEWER`) enforced server-side on REST, WebSocket, and Yjs auth hooks.

## 5. Real-Time CRDT Synchronization Architecture (Phase 5)
1. **Shared Data Model (`Y.Doc` + `Y.Text`)**: Each open file maps to an isolated Yjs room keyed by `fileId` (`UUID`), binding a shared `Y.Text('monaco')` instance to Monaco's `ITextModel` via `y-monaco`'s `MonacoBinding`.
2. **Binary `y-websocket` Protocol over Spring WebSocket**:
   - Browser clients connect via `WebsocketProvider` (`disableBc: true`) to `ws(s)://<host>/ws/yjs/{fileId}?token=<jwt>`.
   - `YjsHandshakeInterceptor` validates the JWT signature/expiration and verifies project membership (`ProjectAuthorizationService.requireMembership`) before permitting the WebSocket upgrade (rejecting unauthenticated requests with `401` and non-members with `403`).
   - `YjsWebSocketHandler` and `YjsDocumentService` speak native `lib0` / `y-protocols` binary framing (`MSG_SYNC = 0`, `MSG_AWARENESS = 1`, `MSG_QUERY_AWARENESS = 3`).
3. **Server-Side Write Enforcement & Revocation**:
   - `VIEWER` sessions receive `SyncStep2` and broadcast updates in read-only mode; any `SYNC_STEP_2` or `SYNC_UPDATE` write frame sent by a `VIEWER` is dropped server-side.
   - Collaborator removal (`ProjectMemberRemovedEvent`) or file/project deletion (`ProjectFileDeletedEvent`, `ProjectDeletedEvent`) immediately closes affected active WebSocket sessions with RFC 6455 private close codes (`4403` / `4404`).
4. **Awareness Protocol & Immediate Disconnect Cleanup**:
   - Clients publish `{ id, username, name, color, role }` and relative Monaco cursor/selection positions (`Y.RelativePosition`) via `y-protocols/awareness`.
   - `CodeEditorPane` dynamically injects per-client `.yRemoteSelection-{clientId}` and `.yRemoteSelectionHead-{clientId}` CSS decorations.
   - `YjsDocumentService` tracks `(clientID, clock)` pairs per WebSocket session and broadcasts an immediate awareness removal frame upon disconnect so remote cursors and presence badges clear instantaneously.
5. **Batched Persistence & Snapshot Compaction (`document_updates`)**:
   - Incoming Yjs updates are buffered per active room and flushed in a **2,000 ms debounced batch** (or immediately when the last session leaves) as a single packed `BYTEA` row in `document_updates` (`V4__collaboration_document_updates.sql`), avoiding per-keystroke database writes.
   - Initial file seeding uses `POST /api/documents/{fileId}/seed-claim` with an atomic server-side lock so concurrent openers never duplicate starter content.
   - Explicit/auto-saves invoke `POST /api/documents/{fileId}/compact` with `Y.encodeStateAsUpdate(doc)` to replace accumulated batches with a single compacted snapshot and update `project_files.content`.

## 6. Real-Time Audio/Video & SFU Scaling Architecture (Phase 8)
1. **Strict Separation of Signaling vs. Media**:
   - **Signaling Plane (WebSocket)**: Room-authorized JSON control frames (`CALL_JOIN`, `CALL_LEAVE`, `CALL_MEDIA_STATE`, `RTC_OFFER`, `RTC_ANSWER`, `RTC_ICE_CANDIDATE`) travel over `/ws/rooms/{roomId}` through `RoomWebSocketHandler` -> `RtcSignalingService`. Every signal validates active `RoomMember` status for both sender and target recipient.
   - **Media Plane (WebRTC)**: Audio, video, and screen-share tracks flow directly over peer `RTCPeerConnection` ICE/DTLS/SRTP transports configured with backend-supplied STUN/TURN `iceServers` (`GET /api/rooms/{roomId}/rtc/config`), never through Spring Boot WebSockets.
2. **SFU Readiness (`MediaTransportAdapter` -> LiveKit)**:
   - Frontend peer orchestration is isolated behind `MediaTransportAdapter` (`frontend/src/lib/rtc/RtcTransport.ts`). `MeshWebRtcTransport` handles 1:1 and small group calls cleanly (polite-peer glare handling, ICE candidate queuing, `replaceTrack` for screen sharing, and automatic ICE restart on `disconnected`/`failed`).
   - Backend exposes `WEBRTC_MODE` (`mesh` | `livekit`), `WEBRTC_MAX_MESH_PARTICIPANTS` (default `6`), and `LIVEKIT_URL`. When active call occupancy exceeds the mesh threshold or `mode=livekit`, the UI surfaces an SFU scaling indicator and an SFU adapter implementing `MediaTransportAdapter` can be swapped in without changing `MeetingStage` or `RoomWorkspacePage`.

## 7. Backend-Mediated AI Coding Assistant Architecture (Phase 9)
1. **Provider Abstraction & Free-Tier Model Routing (`LLMProvider`)**:
   - `AIService` routes prompts and IDE context exclusively on the server through configurable `LLMProvider` beans (`mock` local analyzer, `gemini` `:generateContent` defaulting to `gemini-3.5-flash-lite`, `openai` `/v1/chat/completions`, and `anthropic` `/v1/messages`).
   - Provider API credentials (`AI_API_KEY`, `AI_API_URL`, `AI_PROVIDER`, `AI_MODEL`, `AI_FALLBACK_MODELS`, `AI_FREE_TIER_MODELS`) remain strictly in backend environment variables and are never returned to the browser.
   - On transient HTTP `503`/`502`/`429`, `GeminiLLMProvider` applies bounded exponential backoff with jitter respecting upstream `Retry-After` headers, consults `AiCircuitBreakerRegistry`, verifies fallback candidates against the free-tier allowlist and cached `/models` capability catalog (`AI_VERIFY_FALLBACK_MODELS=true`), and safely routes to verified free-tier fallback models (`gemini-3.1-flash-lite`, `gemini-3.6-flash`).
2. **Privacy & Context Minimization**:
   - Requests pass only the active file basename (`PromptBuilder.sanitizeFileName`), language key, selected code (or bounded active-file snippet), optional compiler/execution error, and bounded conversation turns (`AI_MAX_HISTORY_TURNS`, `AI_MAX_HISTORY_TURN_CHARS`) — never project metadata, collaborator identities, tokens, or unrelated files.
3. **Quota Protection, Telemetry & Persistence**:
   - `AiQuotaManager` enforces per-user RPM (`AI_RATE_LIMIT_PER_MIN`), per-user daily RPD (`AI_USER_DAILY_LIMIT`), global RPM/RPD caps (`AI_GLOBAL_RATE_LIMIT_PER_MIN`, `AI_GLOBAL_DAILY_LIMIT`), max concurrent requests (`AI_MAX_CONCURRENT_REQUESTS`), in-flight duplicate submission locks, and bounded output tokens (`AI_MAX_OUTPUT_TOKENS`).
   - `AiMetricsRegistry` records sanitized metrics (`GET /api/ai/metrics`) without logging secrets or source code, while conversations/messages persist in PostgreSQL (`V7__ai_conversations_and_messages.sql`).

## 8. GitHub OAuth & Repository Integration Architecture (Phase 10)
1. **OAuth 2.0 CSRF & Server-Side Secret Protection**:
   - `GitHubOAuthService` issues single-use cryptographic `state` tokens bound to the authenticated `userId` (`10m` TTL) via `GET /api/github/oauth/authorize-url` and validates `userId` + `state` before exchanging `code` (`client_secret` strictly on Spring Boot).
   - OAuth access tokens are encrypted with `AES/GCM/NoPadding` (`GitHubTokenCryptoService`) in `github_connections` (`V8__github_integration.sql`) and are never returned to the browser.
2. **Repository Import, Branching & Atomic Git Push**:
   - `GitHubService` + `GitHubApiClient` list repositories, branches, recursive trees, file previews, and commit histories via GitHub REST v3, import repositories into `Project` / `ProjectFile` / `ProjectGitHubLink`, and push commits atomically through the Git Data API (`blobs` -> `trees` -> `commits` -> `PATCH /git/refs/heads/{branch}`).
   - Upstream HTTP `401` marks the connection `REVOKED` (`Propagation.REQUIRES_NEW`) and returns `401` prompting reconnection without simulating fake success.

## 9. Project Version History & Collaborator Restore Synchronization (Phase 11)
1. **Periodic Full Snapshots & Incremental File Deltas (`V9__project_version_history.sql`)**:
   - `VersionService` persists immutable `VersionSnapshot` rows (`version_snapshots`) and per-file delta records (`version_snapshot_files`) under per-project synchronization locks.
   - Instead of capturing a snapshot on every keystroke, the IDE debounces auto-checkpoints (`20s` frontend debounce + `15s` backend `AUTO_CHECKPOINT` debounce), while full snapshots are persisted every `5` versions (`FULL_SNAPSHOT_INTERVAL = 5`: `v1`, `v6`, `v11`, ...) and intermediate versions store changed files (`ADDED`, `MODIFIED`, `DELETED`).
   - Reconstruction replays from the nearest preceding full snapshot forward; `TextDiffUtils` computes line-level LCS diffs (`CONTEXT`, `ADDED`, `REMOVED`) between any two snapshots or against the live workspace.
2. **Authorized Restore & Real-Time CRDT / Room Re-Sync**:
   - `VersionService.restoreVersion` strictly enforces `OWNER` or `EDITOR` role, records a `PRE_RESTORE` safety checkpoint when uncommitted workspace differences exist, restores files, deletes post-target files, clears stale `document_updates` rows, records a `RESTORE` audit snapshot, and publishes `ProjectVersionRestoredEvent` after DB commit.
   - `YjsDocumentService` cancels pending CRDT flush buffers and closes active Yjs WebSocket sessions (`4409` for restored files, `4404` for deleted files), while `RoomRealtimeService` broadcasts `VERSION_RESTORED` over `/ws/rooms/{roomId}` so `CodeEditorPane`, `ProjectWorkspacePage`, and `RoomWorkspacePage` remount cleanly with the restored project state.

## 10. Collaborative Technical Interview Rooms Architecture (Phase 12)
1. **Isolated Interview Project & Role Enforcement (`V10__interview_rooms.sql`)**:
   - Creating an interview (`InterviewService.createSession`) provisions a dedicated backing `Project` and starter solution `ProjectFile`, assigns the creator as `INTERVIEWER` (`ProjectRole.OWNER`), issues a single-use/time-bounded `InterviewInvitation` token + room code (`INT-...`), and sets up a countdown timer (`durationSeconds`, `timerStatus`).
   - Joining via invitation link or room code assigns the joining user as `CANDIDATE` (`ProjectRole.EDITOR` on the backing project while the session is active, automatically downgraded to read-only `ProjectRole.VIEWER` upon `endSession`).
2. **Real-Time Sync Without Note Leakage (`/ws/interviews/{sessionId}`)**:
   - `InterviewHandshakeInterceptor` enforces JWT + active `InterviewParticipant` membership on WebSocket upgrade.
   - `InterviewRealtimeService` pushes `INTERVIEW_PRESENCE`, `INTERVIEW_TIMER_UPDATED`, `INTERVIEW_PROBLEM_UPDATED`, `INTERVIEW_PARTICIPANT_JOINED`, `INTERVIEW_SUBMISSION_CREATED`, and `INTERVIEW_ENDED` frames.
   - Private interviewer notes (`interview_notes`) and evaluation scores/recommendations are strictly gated by `requireInterviewer` (`403 Forbidden` for `CANDIDATE` and non-participants), omitted from `CANDIDATE` REST responses (`InterviewDetailDto`, `InterviewReportDto`), and never emitted over WebSocket.

## 11. Security Hardening & Production Runtime (Phase 13)
- **Production JWT Guard**: `JwtService` fails startup under Spring `prod` profile if `JWT_SECRET` is missing, shorter than 32 bytes, or matches default development/placeholder strings.
- **Reverse-Proxy & Transport Hardening**: `server.forward-headers-strategy: native` honors TLS termination headers (`X-Forwarded-Proto`, `X-Forwarded-For`), while `frontend/nginx.conf` and `deploy/nginx-https.conf` apply security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS) and `3600s` WebSocket proxy timeouts across `/ws/yjs/*`, `/ws/rooms/*`, and `/ws/interviews/*`.
- **Container Network Isolation**: `docker-compose.yml` forwards runtime env configuration explicitly and binds host PostgreSQL (`5432`) and Spring Boot (`8080`) ports to `127.0.0.1` by default behind the reverse proxy.
