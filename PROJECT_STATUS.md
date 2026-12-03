# ASTROCODE — Project Status

> **"CHILL, PILL and CODE"**

## Completed Phases
- **Phase 0**: Architecture, Database Design, API Specification, Folder Structure, and Development Roadmap established.
- **Phase 1**: Project Initialization & Environment Setup — Completed and verified.
- **Phase 2**: Authentication & User Management — Completed and verified.
- **Phase 3**: Dashboard & Project Management — Completed and verified.
- **Phase 4**: Collaborative Code Editor (Monaco IDE) — Completed and verified.
- **Phase 5**: Real-Time Collaboration (Yjs CRDT & Awareness) — Completed and verified.
- **Phase 6**: Coding Rooms & Real-Time Chat — Completed and verified.
- **Phase 7**: Online Code Execution (**OnlineCompiler.io API Only**) — Completed, refactored (Judge0 removed completely), and verified live.
- **Phase 8**: Real-Time Audio and Video Communication (WebRTC, WebSocket signaling, STUN/TURN, SFU-ready transport) — Completed and verified.
- **Phase 9**: **ASTROCODE AI** Coding Assistant (backend-mediated LLM provider abstraction, context minimization, rate limiting, chat history) — Completed and verified.
- **Phase 10**: GitHub Integration (OAuth 2.0, encrypted token store, repo import & browse, Source Control commit/push, branch & commit history) — Completed and verified.
- **Phase 11**: Project Version History (debounced + manual checkpoints, periodic full snapshots + incremental deltas, timeline UI, LCS line-diff viewer, authorized restore + CRDT/Room resync) — Completed and verified.
- **Phase 12**: Collaborative Technical Interview Rooms (invitation links, synchronized timer & problem statement, shared CRDT editor & language execution, candidate submissions, private interviewer notes, session summary) — Completed and verified.
- **Phase 13 & Final Refactoring**: Full system testing, security audit, performance evaluation, Docker/Nginx prep, full rebranding to **ASTROCODE** ("CHILL, PILL and CODE"), complete Judge0 removal, and live **OnlineCompiler.io** verification — Completed and verified.

## Pending Phases
- None (Phases 0–13 and final ASTROCODE refactoring complete). Remaining operational tasks for public cloud hosting: trusted Docker registry / CI image build, TLS certificate domain setup, TURN server provisioning, and optional external OAuth/AI API keys.

## Current Implementation
- **Database (`V2`–`V10` Flyway Migrations)**:
  - Auth (`V2`): `roles` (`USER`, `ROOM_OWNER`, `INTERVIEWER`, `ADMIN`), `users`, `user_roles`, `refresh_tokens`.
  - Projects (`V3`): `projects`, `project_members`, `project_files`.
  - Collaboration (`V4`): `document_updates` (batched/compacted binary Yjs payloads).
  - Rooms & Chat (`V5`): `coding_rooms`, `room_members`, `room_invitations`, `chat_messages`.
  - Execution (`V6__execution_history.sql`): `execution_history`.
  - AI Assistant (`V7__ai_conversations_and_messages.sql`): `ai_conversations`, `ai_messages`.
  - GitHub Integration (`V8__github_integration.sql`): `github_connections` (AES-256-GCM encrypted OAuth tokens), `project_github_links`.
  - Version History (`V9__project_version_history.sql`): `version_snapshots`, `version_snapshot_files`.
  - Technical Interviews (`V10__interview_rooms.sql`): `interview_sessions`, `interview_participants`, `interview_invitations`, `interview_submissions`, `interview_notes`.
- **Backend (`com.devsync.auth`, `com.devsync.project`, `com.devsync.collaboration`, `com.devsync.room`, `com.devsync.execution`, `com.devsync.rtc`, `com.devsync.ai`, `com.devsync.github`, `com.devsync.version`, `com.devsync.interview`)**:
  - Full REST APIs + WebSocket endpoints (`/ws/yjs/*`, `/ws/rooms/*`, `/ws/interviews/*`) with JWT authentication and strict session/project/room RBAC.
- **Frontend (`frontend/src/`)**:
  - Auth, Dashboard, Monaco + Yjs CRDT IDE, Coding Rooms & Live Chat, Execution UI, WebRTC Meeting Stage, AI Assistant Panel, GitHub Source Control & Settings, Version History Timeline & Diff Modal, Technical Interview Workspace & Summary UI.
- **Deployment & Security Hardening (`Phase 13`)**:
  - `JwtService` production secret check, `application.yml` `forward-headers-strategy: native`, hardened `docker-compose.yml` env forwarding & `127.0.0.1` DB/API host binding, `frontend/nginx.conf` security headers + `3600s` WS timeouts, `deploy/nginx-https.conf` TLS template, `README.md`, and `.dockerignore` files.

## Known Bugs & Limitations
- **Host Docker Registry TLS**: `docker compose build` on this workstation failed pulling base images from `auth.docker.io` (`x509: certificate signed by unknown authority`) due to host network proxy TLS inspection.
- **External Providers & Scaling**: Live code execution uses **OnlineCompiler.io** exclusively (`ONLINECOMPILER_API_KEY` configured in `.env`; all Judge0 code/config removed); live AI requires `AI_PROVIDER` + `AI_API_KEY` (`mock` mode active); GitHub OAuth requires `GITHUB_CLIENT_ID` + `GITHUB_CLIENT_SECRET`; symmetric NAT WebRTC needs `WEBRTC_TURN_*`; group calls beyond 6-peer mesh require deploying LiveKit + an SFU `MediaTransportAdapter`. Frontend `dist/assets/index-*.js` is `3,082.68 kB` raw (`818.38 kB` gzip) with Monaco eagerly bundled.

## Test Results
- **Backend Tests (`mvn test -o`)**: `27/27` passed across `14` test classes (including OnlineCompiler.io integration & concurrency tests, security audit, auth, projects, collaboration, rooms, RTC, AI, GitHub, version history, and interview rooms; `0` failures, `0` skipped).
- **Frontend Tests (`vitest run --maxWorkers=1`)**: `31/31` passed across `12` test files (`0` failures).
- **Frontend Build**: `tsc -b && vite build` passed (`2364` modules, `0` errors).
- **Live OnlineCompiler.io Verification (`http://127.0.0.1:3000/api`)**: Verified live `GET /api/health` (`service: "astrocode-backend"`, `database: "UP"`), Java (`stdin` -> `stdout`), Python (`/api/execution/run` alias), C, C++, compilation error (`Main.java`), and Python runtime error (`ZeroDivisionError`) directly against `https://api.onlinecompiler.io/api/run-code-sync/`.
- **Playwright Full-System E2E (`npm --prefix frontend run test:e2e`)**: `1/1` passed (`29.4s`, total `32.4s`, `0` page errors) against live Spring Boot JAR + compiled `frontend/dist` (`http://localhost:3000`) + PostgreSQL 16 + OnlineCompiler.io.
- **Measured Performance (`prod` JAR + PostgreSQL 16)**: `/api/health` `p50=10.3ms`/`p95=16.3ms`, `/api/projects/{id}` `p50=40.0ms`/`p95=59.9ms`, dual Yjs WS sync `74.6ms`, 20 concurrent edits convergence `50.8ms`, JVM working set `303.3MB`, PostgreSQL container `70.35MiB`.

## Next Development Task
- Build container images in CI / host with trusted registry CA, provision TLS certificates (`deploy/nginx-https.conf`), configure TURN credentials, and optionally code-split Monaco chunks.
