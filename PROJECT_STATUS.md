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
- **Phase 12 (Verification, Password Recovery, Consent Invitations & Notifications)**: Brevo HTTPS transactional email infrastructure + AES-256-GCM encrypted PostgreSQL outbox (`V12`), mandatory email verification & password recovery with `token_version` + WebSocket session revocation, consent-based collaboration invitations (`V13`) removing the direct `POST /api/projects/{projectId}/members` bypass, and persistent real-time notifications (`/ws/notifications`) — Completed and verified.

## Pending Phases
- **Production Email Rollout**: `EMAIL_ENABLED=false` and `EMAIL_VERIFICATION_REQUIRED=false` remain safely staged off until Brevo sender verification & Render env configuration (`BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_OUTBOX_ENCRYPTION_KEY`) are tested in staging.

## Current Implementation
- **Database (`V1`–`V13` Flyway Migrations)**:
  - Auth (`V2`, `V12`): `roles` (`USER`, `ROOM_OWNER`, `INTERVIEWER`, `ADMIN`), `users` (`email_verified`, `email_verified_at`, `verification_required`, `password_changed_at`, `token_version`), `user_roles`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `email_outbox`.
  - Projects (`V3`): `projects`, `project_members`, `project_files`.
  - Collaboration Invitations & Notifications (`V13`): `collaboration_invitations`, `notifications`.
  - Collaboration (`V4`): `document_updates` (batched/compacted binary Yjs payloads).
  - Rooms & Chat (`V5`): `coding_rooms`, `room_members`, `room_invitations`, `chat_messages`.
  - Execution (`V6__execution_history.sql`): `execution_history`.
  - AI Assistant (`V7__ai_conversations_and_messages.sql`): `ai_conversations`, `ai_messages`.
  - GitHub Integration (`V8__github_integration.sql`): `github_connections` (AES-256-GCM encrypted OAuth tokens), `project_github_links`.
  - Version History (`V9__project_version_history.sql`): `version_snapshots`, `version_snapshot_files`.
  - Technical Interviews (`V10`–`V11`): `interview_sessions`, `interview_participants`, `interview_invitations`, `interview_submissions`, `interview_notes`, `interview_test_cases`, `interview_chat_messages`, `interview_evaluations`.
- **Backend (`com.devsync.auth`, `com.devsync.email`, `com.devsync.invitation`, `com.devsync.notification`, `com.devsync.project`, `com.devsync.collaboration`, `com.devsync.room`, `com.devsync.execution`, `com.devsync.rtc`, `com.devsync.ai`, `com.devsync.github`, `com.devsync.version`, `com.devsync.interview`)**:
  - Full REST APIs + WebSocket endpoints (`/ws/yjs/*`, `/ws/rooms/*`, `/ws/interviews/*`, `/ws/notifications`) with JWT authentication, `token_version` revocation, optional verification enforcement, and strict RBAC.
- **Frontend (`frontend/src/`)**:
  - Auth (including Check Email, Verify Email, Forgot Password, Reset Password, and unverified-email correction), Dashboard (`Overview`, `Projects`, `Coding Rooms`, `Interviews`, `Invitations`, `Notifications`, `NotificationBell`), Monaco + Yjs CRDT IDE, Consent-Based `CollaboratorsModal` & `/invitations/:invitationId` Review page, Coding Rooms & Live Chat, Execution UI, WebRTC Meeting Stage, AI Assistant Panel, GitHub Source Control & Settings, Version History Timeline & Diff Modal, Technical Interview Workspace & Summary UI.
- **Deployment & Security Hardening (`Phase 13`)**:
  - `JwtService` production secret check, `application.yml` `forward-headers-strategy: native`, hardened `docker-compose.yml` env forwarding & `127.0.0.1` DB/API host binding, `frontend/nginx.conf` security headers + `3600s` WS timeouts, `deploy/nginx-https.conf` TLS template, `README.md`, and `.dockerignore` files.

## Known Bugs & Limitations
- **Host Docker Registry TLS**: `docker compose build` on this workstation failed pulling base images from `auth.docker.io` (`x509: certificate signed by unknown authority`) due to host network proxy TLS inspection.
- **External Providers & Scaling**: Live code execution uses **OnlineCompiler.io** exclusively (`ONLINECOMPILER_API_KEY` configured in `.env`; all Judge0 code/config removed); live AI requires `AI_PROVIDER` + `AI_API_KEY` (`mock` mode active); GitHub OAuth requires `GITHUB_CLIENT_ID` + `GITHUB_CLIENT_SECRET`; symmetric NAT WebRTC needs `WEBRTC_TURN_*`; group calls beyond 6-peer mesh require deploying LiveKit + an SFU `MediaTransportAdapter`. Frontend `dist/assets/index-*.js` is `3,082.68 kB` raw (`818.38 kB` gzip) with Monaco eagerly bundled.

## Test Results
- **Backend Tests (`mvn -f backend/pom.xml -o verify`)**: `41/41` passed (`0` failures, `0` errors, `0` skipped), covering Brevo/outbox unit & mock HTTP tests, auth verification & password reset integration tests, consent-based collaboration invitations, real-time notifications, project RBAC, Yjs collaboration, version history, rooms, RTC, OnlineCompiler.io execution, GitHub, AI, and technical interviews against PostgreSQL 16 (`V1`–`V13`).
- **Frontend Tests (`npm --prefix frontend test`)**: `40/40` passed across `13` test files (`0` failures).
- **Frontend Build & Audit**: `tsc -b && vite build` passed (`2,409` modules transformed, `0` errors); `npm --prefix frontend audit` reported `0 vulnerabilities`.
- **Playwright Dual-Browser E2E**: `phase12-flows.spec.ts` (`1/1` passed, `23.8s`, strict `EMAIL_VERIFICATION_REQUIRED=true` + `mock` email provider) and `interview-e2e.spec.ts` (`1/1` passed, `23.5s`, staged `EMAIL_VERIFICATION_REQUIRED=false`).
- **Measured Performance (`prod` JAR + PostgreSQL 16)**: `/api/health` `p50=10.3ms`/`p95=16.3ms`, `/api/projects/{id}` `p50=40.0ms`/`p95=59.9ms`, dual Yjs WS sync `74.6ms`, 20 concurrent edits convergence `50.8ms`, JVM working set `303.3MB`, PostgreSQL container `70.35MiB`.

## Next Development Task
- Build container images in CI / host with trusted registry CA, provision TLS certificates (`deploy/nginx-https.conf`), configure TURN credentials, and optionally code-split Monaco chunks.
