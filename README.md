# ASTROCODE — "CHILL, PILL and CODE"

> Real-Time Collaborative Coding & Technical Interview Platform

ASTROCODE is a full-stack browser IDE and technical interview workspace built with **Java / Spring Boot**, **React / TypeScript / Monaco Editor**, **Yjs CRDT**, **PostgreSQL + Flyway**, **WebRTC**, **OnlineCompiler.io**, **GitHub OAuth + Git Data API**, and a **backend-mediated AI Coding Assistant**.

---

## Core Capabilities

- **Authentication & RBAC**: JWT access tokens (in memory) + SHA-256 hashed HTTP-only refresh cookies (`devsync_refresh`), BCrypt password hashing, transactional email verification & password recovery (`Brevo` HTTPS REST API + encrypted PostgreSQL email outbox), `token_version` session revocation, profile management, and role-based access enforcement (`OWNER`, `EDITOR`, `VIEWER`, `INTERVIEWER`, `CANDIDATE`).
- **Consent-Based Collaboration Invitations & Real-Time Notifications**: Explicit owner-initiated collaboration invitations (`PENDING` -> `ACCEPTED` / `DECLINED` / `EXPIRED` / `CANCELLED`, supporting both registered users and unregistered emails with post-verification matching), persisted notifications (`notifications`), and live WebSocket delivery via `/ws/notifications`.
- **Project & File Workspace**: Nested folder/file tree, multi-language starter templates (Java, Python, C, C++, JavaScript, TypeScript, JSON, Markdown), multi-tab Monaco IDE, live search, diagnostics, themes, and auto-save.
- **CRDT Real-Time Collaboration**: Conflict-free multi-user editing via Yjs + `/ws/yjs/{fileId}`, live remote cursors/selections (`y-protocols/awareness`), debounced binary snapshot compaction (`document_updates`), and automatic WebSocket reconnection.
- **Coding Rooms, Chat & WebRTC Audio/Video**: Invite-only coding rooms (`/ws/rooms/{roomId}`), persistent chat, typing indicators, WebRTC offer/answer/ICE signaling with STUN/TURN configuration, screen sharing, and SFU readiness metadata (`MediaTransportAdapter` / LiveKit config).
- **Code Execution (OnlineCompiler.io Only)**: Runs Java, Python, C, and C++ through the **OnlineCompiler.io API** exclusively, behind per-user sliding-window rate limits, input/output size bounds, timeouts, and persisted execution history (`ONLINECOMPILER_API_KEY` stays strictly on the backend).
- **Backend-Mediated AI Assistant**: Supports code explanation, bug detection, refactoring, complexity analysis, test generation, and compilation error explanation with strict API-key isolation and context minimization (`mock`, `openai`, `gemini`, `anthropic`).
- **GitHub OAuth & Source Control**: Single-use CSRF-protected OAuth 2.0 flow, AES-256-GCM encrypted token storage, repository browsing/import, branch switching, commit history, and atomic Git Data API pushes.
- **Project Version History**: Manual checkpoints, debounced auto-checkpoints, periodic full snapshots + incremental file deltas, LCS line-diff viewer, safety `PRE_RESTORE` snapshots, and real-time collaborator synchronization on restore.
- **Technical Interview Rooms**: Dedicated interviewer/candidate workspace with invitation links, live synchronized problem statement & countdown timer (`/ws/interviews/{sessionId}`), code execution, candidate submissions, strictly isolated private interviewer notes, and session summary reports.

---

## Tech Stack

- **Backend**: Java 21 bytecode (`--release 21`), Spring Boot 3.5.7, Spring Security, Spring Data JPA, Flyway (`V1`–`V13`), PostgreSQL 16, Brevo Transactional Email HTTPS API (`OutboxEmailService`)
- **Frontend**: React 19, TypeScript 5, Vite 6, Tailwind CSS, Zustand, Monaco Editor, Yjs / `y-monaco` / `y-websocket`, WebRTC
- **Testing**: JUnit 5, Mockito, Spring Boot Test (`TestRestTemplate`, WebSocket clients), Vitest, React Testing Library, Playwright

---

## Quick Start

### 1. Configure Environment
```bash
cp .env.example .env
```
Update `.env` with secure values (required for `prod` profile: override `JWT_SECRET` with a >=32-byte unique secret, configure `CORS_ALLOWED_ORIGINS`, `COOKIE_SECURE=true` over HTTPS, and set `ONLINECOMPILER_API_KEY`, plus optional AI, GitHub OAuth, and TURN credentials).

### 2. Local Development
```bash
docker compose up -d postgres
mvn -f backend/pom.xml spring-boot:run
npm --prefix frontend run dev -- --port 5173
```
Open `http://localhost:5173`.

### 3. Production Container Stack
```bash
docker compose up --build -d
```
- Frontend & Nginx reverse proxy: `http://localhost:3000`
- Spring Boot API health: `http://localhost:8080/api/health` (`127.0.0.1` host-bound by default)
- Use [deploy/nginx-https.conf](deploy/nginx-https.conf) in front of port `3000` for TLS termination (`https://` and `wss://`).

---

## Test Commands

```bash
# Backend unit, security & integration tests
mvn -f backend/pom.xml test

# Frontend React Testing Library suite & production build
npm --prefix frontend test -- --maxWorkers=1
npm --prefix frontend run build

# Full-system Playwright E2E suite (requires running app on http://localhost:3000 or E2E_BASE_URL)
npm --prefix frontend run test:e2e
```

---

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Testing & Security Report](docs/TESTING_REPORT.md)
- [Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
- [Technical Decisions](docs/TECHNICAL_DECISIONS.md)
- [Project Status](PROJECT_STATUS.md)
