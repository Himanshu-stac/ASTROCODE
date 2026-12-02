# DevSync — System Architecture

> **Status:** Phase 0 Approved Baseline | **Phase 1 Initialization in Progress**

## 1. Architectural Style
DevSync uses a **modular monolith** architecture for the core business backend (Spring Boot), paired with a decoupled **React + TypeScript** SPA frontend and dedicated real-time/execution infrastructure:

- **Frontend (`frontend/`)**: React 18/19 + TypeScript + Vite + Tailwind CSS + Monaco Editor + Zustand + Axios + Yjs client (`yjs`, `y-websocket`).
- **Primary Business Backend (`backend/`)**: Java (JDK 21 target / JDK 25 runtime) + Spring Boot `3.5.7` + Spring Security + Spring Data JPA + Spring WebSocket + Spring Validation + Spring Boot Actuator + Flyway.
- **Database**: PostgreSQL 16 (normalized relational schema, UUID primary keys, Flyway migrations).
- **Real-time Infrastructure**:
  - **CRDT Collaboration**: Yjs (`y-websocket` sync server / persistence bridge) for conflict-free simultaneous editing, live cursors, selections, and awareness.
  - **Presence, Chat & WebRTC Signaling**: Spring WebSocket (STOMP / native WebSocket with JWT handshake validation).
  - **Audio / Video / Screen Share**: WebRTC peer mesh for 1:1 and small rooms using configurable STUN/TURN servers, abstracted behind a signaling interface ready for future SFU (e.g., LiveKit) scaling.
- **External Integrations (Backend-Mediated)**:
  - **Code Execution**: Judge0 API (REST submission + polling/callback) with strict rate limits, size limits, CPU/memory bounds, and optional self-hosted Docker runner profile.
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
|  - Execution Proxy (Judge0)       |                 |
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
│       │   │   ├── execution/           # (Phase 7) Judge0 client, ExecutionHistory, RateLimit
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
1. **Zero Secret Exposure**: Judge0 keys, LLM API keys, JWT secrets, and GitHub OAuth secrets remain strictly in backend environment variables.
2. **Isolated Code Execution**: User code never runs inside the Spring Boot JVM; all execution is delegated to Judge0 with strict CPU/memory/payload limits and per-user rate limiting.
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
