# DevSync — Testing Report

## Phase 1 Verification Results (Verified 2026-12-02)
- [x] **PostgreSQL container running and healthy via Docker Compose**: `devsync-postgres` (`postgres:16-alpine`) accepting connections on `localhost:5432`.
- [x] **Flyway baseline migration `V1__init_baseline.sql` applied cleanly**: Verified via `psql` query on `flyway_schema_history`.
- [x] **Backend unit/WebMvc tests pass (`mvn test`)**: `HealthControllerTest` (`3/3` passed).
- [x] **Backend starts and `GET /api/health` & `GET /actuator/health` return `200 OK`**.
- [x] **Frontend unit tests, build, and browser inspection pass**.

## Phase 2 Verification Results (Verified 2026-12-02)
- [x] **Flyway migration `V2__auth_and_users.sql` applied**: Verified `flyway_schema_history` (`version = 2`, `success = t`) and `roles` table (`USER`, `ROOM_OWNER`, `INTERVIEWER`, `ADMIN`).
- [x] **Backend integration & security tests (`mvn test`)**: `11/11` passed (`8` in `AuthIntegrationTest`, `3` in `HealthControllerTest`):
  - Successful registration (`201 Created`, BCrypt hashing, `HttpOnly` refresh cookie, no plain-text password or refresh token in body).
  - Duplicate email and duplicate username registration (`409 Conflict`).
  - Invalid registration input validation (`400 Bad Request` with `fieldErrors`).
  - Valid login by email and username (`200 OK`) and invalid password (`401 Unauthorized`).
  - Unauthenticated access and expired JWT token rejection (`401 Unauthorized`).
  - Role-based authorization (`USER` -> `403 Forbidden` on `/api/users/admin/check`; `ADMIN` -> `200 OK`).
  - Refresh token rotation & replay/reuse detection revoking active tokens (`401 Unauthorized`), plus logout revocation (`204 No Content`).
  - Isolated two-account registration, login, and profile updates.
  - **Bug Caught & Resolved During Testing**: `RefreshTokenRepository.revokeAllActiveByUserId` needed `@Modifying(clearAutomatically = true, flushAutomatically = true)` so JPA's L1 cache reflects bulk token revocations immediately within active transactions.
- [x] **Frontend component & auth UI tests (`vitest run`)**: `6/6` passed (`App.test.tsx` + `Auth.test.tsx`):
  - Protected route redirect to `/login` when unauthenticated.
  - Login form validation, password visibility toggle, and login submission.
  - Registration form validation and duplicate account server error display.
  - Profile update flow and sign-out redirect.
- [x] **Frontend TypeScript & production build (`tsc -b && vite build`)**: Exited with code `0`.
- [x] **Live end-to-end two-account verification via Vite proxy (`http://localhost:5173/api`)**: Verified all 10 live HTTP steps across `alice_live` and `bob_live` against Spring Boot + PostgreSQL.

## Phase 3 Verification Results (Verified 2026-12-02)
- [x] **Flyway migration `V3__projects_and_files.sql` applied**: Verified `projects`, `project_members`, and `project_files` tables, foreign keys, and sibling uniqueness indexes in PostgreSQL (`version = 3`).
- [x] **Backend integration & authorization tests (`mvn test`)**: `14/14` passed (`3` new in `ProjectIntegrationTest`, `8` in `AuthIntegrationTest`, `3` in `HealthControllerTest`):
  - Project creation with starter tree (`src`, language starter file, `README.md`), search (`?search=`), open (`lastOpenedAt`), rename, and cascading delete with strict ownership validation (`403 Forbidden` for non-owners, `401 Unauthorized` unauthenticated).
  - Deeply nested folders (`packages/core/utils`), file creation/rename/content update, move-to-root, cycle prevention (`400 Bad Request`), duplicate sibling rejection (`409 Conflict`), language inference (Java, Python, C, C++, JavaScript, TypeScript, JSON, Markdown), and cascading nested folder deletion.
  - Role-based project ACLs: `OWNER` manages collaborators (`EDITOR`/`VIEWER`) and project metadata, `EDITOR` edits files/folders but cannot manage members or rename/delete project (`403`), `VIEWER` can read only (`403` on writes), outsiders blocked (`403`).
  - **Bug Caught & Resolved During Testing**: Cascading deletes of projects and nested folders within a persistence session required `@Modifying(clearAutomatically = true, flushAutomatically = true)` JPQL deletes (`deleteByIdCascading`) to prevent Hibernate `TransientObjectException` on child entities cached in the L1 session.
- [x] **Frontend component & dashboard tests (`vitest run`)**: `9/9` passed (`2` in `App.test.tsx`, `4` in `Auth.test.tsx`, `3` in `ProjectDashboard.test.tsx`).
- [x] **Frontend TypeScript & production build (`tsc -b && vite build`)**: Exited with code `0`.

## Phase 4 Verification Results (Verified 2026-12-02)
- [x] **Frontend IDE component & persistence tests (`vitest run`)**: `12/12` passed (`3` new in `IdeEditor.test.tsx` alongside existing `App.test.tsx`, `Auth.test.tsx`, `ProjectDashboard.test.tsx`).
- [x] **Frontend TypeScript & production build (`tsc -b && vite build`)**: Exited with code `0`.
- [x] **Live browser multi-file & reload verification (`http://localhost:5173` -> Spring Boot `8080` -> `devsync-postgres`)**:
  - Registered user `phase4_live`, created project `Phase4 Live IDE`, and created `helper.py` and `algo.cpp`.
  - Opened `Main.java`, `helper.py`, and `algo.cpp` in multiple tabs; edited `helper.py`, switched to `Main.java` (confirming auto-save `PUT /api/files/{id}` HTTP 200), edited `Main.java`, and clicked Save (`PUT /api/files/{id}` HTTP 200).
  - Reloaded the browser (`page.reload()`) and confirmed refresh-cookie auth (`POST /api/auth/refresh` -> 200), project reload (`GET /api/projects/{id}` -> 200), restored tabs, and persisted edits in both `Main.java` and `helper.py`.
  - Verified right sidebar (`AI Assistant` & `Team`), bottom panel (`Terminal`, `Output` via `Run`, `Problems`), and Dark/Light theme toggle with zero console or network errors.

## Phase 5 Verification Results (Verified 2026-12-02)
- [x] **Flyway migration `V4__collaboration_document_updates.sql` applied**: Verified `document_updates` table (`BYTEA` batched/compacted CRDT payloads, `batch_seq`, `is_compacted`, `ON DELETE CASCADE`).
- [x] **Backend WebSocket & CRDT tests (`mvn test`)**: `17/17` passed (`1` in `CollaborationIntegrationTest`, `2` in `Lib0CodecTest`, `8` in `AuthIntegrationTest`, `3` in `ProjectIntegrationTest`, `3` in `HealthControllerTest`):
  - Enforced JWT & project membership on `/ws/yjs/{fileId}` handshake (`401`/`403` rejection for missing token or outsider).
  - Relayed Yjs binary sync & awareness frames across concurrent sessions, blocked `VIEWER` write frames server-side, broadcasted immediate awareness cleanup on disconnect, and batched multiple updates into `1` `document_updates` row.
  - **Bugs Caught & Resolved During Testing**:
    1. `ServletServerContainerFactoryBean` failed under `@AutoConfigureMockMvc` (`ServerContainer` absent in `MockServletContext`); replaced with `WebServerInitializedEvent` Tomcat container configuration in `YjsWebSocketConfig`.
    2. Reconnecting clients with offline edits only sent `SyncStep1` (receiving remote changes without pushing local offline edits); fixed by having `YjsDocumentService.joinSession` emit an empty `SyncStep1` (`[0, 0, 1, 0]`) to writable sessions so reconnecting peers reply with `SyncStep2` containing their offline edits.
- [x] **Frontend CRDT & UI tests (`vitest run`)**: `15/15` passed (`3` new in `Collaboration.test.tsx` verifying `Y.Doc` partition convergence, awareness CSS generation, and Team online/offline presence UI).
- [x] **Frontend TypeScript & production build (`tsc -b && vite build`)**: Exited with code `0`.
- [x] **Live two-session `y-websocket` verification (`ws://localhost:5173/ws/yjs` -> Spring Boot `8080` -> `devsync-postgres`)**: Verified two independent authenticated sessions (`alice_69bad6fd`, `bob_69bad6fd`) performing live bidirectional Java edits, concurrent same-region edits across disconnect/reconnect, awareness sync (`states=2`), single-batch PostgreSQL flush (`batchCount=1`), and post-refresh convergence.
- [x] **Live browser Monaco CRDT & visual cursor verification (`http://localhost:5173`)**: Signed in as `alice_e4f85729` while `bob_e4f85729` (`Bob Builder`) edited simultaneously via `y-websocket`; verified `Live CRDT (2 active)`, collaborator avatars (`AL`, `BO`), `Team (2)` `Active in File (2)` online indicator, rendered `.yRemoteSelection` / `.yRemoteSelectionHead` `Bob Builder` cursor badge in Monaco, live appearance of `// Live Bob Synced Edit` without reload, and persistence of both Alice's and Bob's edits across `page.reload()` with zero console or network errors.

## Phase 6 Verification Results (Verified 2026-12-02)
- [x] **Flyway migration `V5__coding_rooms_and_chat.sql` applied**: Verified `coding_rooms`, `room_members`, `room_invitations`, and `chat_messages` tables and indexes in PostgreSQL (`version = 5`).
- [x] **Backend room, ACL & WebSocket chat tests (`mvn test`)**: `18/18` passed (`1` comprehensive test in `RoomIntegrationTest` alongside `8` in `AuthIntegrationTest`, `3` in `ProjectIntegrationTest`, `1` in `CollaborationIntegrationTest`, `2` in `Lib0CodecTest`, `3` in `HealthControllerTest`):
  - Verified `PRIVATE` vs `PUBLIC` room creation/join, unique `DS-XXXX-XXXX` codes, and `403 Forbidden` rejection on private rooms and `/ws/rooms/{roomId}` handshakes for unauthorized outsiders.
  - Verified open/targeted invitation link redemption, direct collaborator addition, and server-side blocking of `VIEWER` and `INTERVIEWER` code modifications (REST `PUT /api/files/{fileId}` -> `403 Forbidden`, and `/ws/yjs/{fileId}?roomId=...` write frames blocked).
  - Verified real-time `/ws/rooms/{roomId}` `PRESENCE_UPDATE`, `TYPING` indicators, `CHAT_SEND` -> `CHAT_MESSAGE` delivery, PostgreSQL `chat_messages` history (including `SYSTEM` join/leave/removal notices), Yjs session eviction (`4403`) on `EDITOR` -> `VIEWER` downgrade, `leaveRoom`, and `closeRoom`.
  - **Bug Caught & Resolved During Testing**: `RoomHandshakeInterceptor.beforeHandshake` ran outside a Hibernate session when reading `membership.getUser().getFullName()`; added `JOIN FETCH rm.user` (`findByRoomIdAndUserIdWithUser`) in `RoomMemberRepository` to resolve `LazyInitializationException`.
- [x] **Frontend Phase 6 & regression tests (`vitest run`)**: `18/18` passed across `6` test files (`3` new tests in `RoomCollaboration.test.tsx`, plus `App.test.tsx`, `Auth.test.tsx`, `ProjectDashboard.test.tsx`, `IdeEditor.test.tsx`, `Collaboration.test.tsx`).
- [x] **Frontend TypeScript & production build (`tsc -b && vite build`)**: Exited with code `0`.
- [x] **Live multi-account E2E API, WebSocket & Chrome UI verification (`localhost:8080` + `http://localhost:5173`)**:
  - Verified `PRIVATE` room `DS-8R7W-V4B5` end-to-end across `OWNER` (`p6own_mx5pbm8u`), `EDITOR` (`p6edt_mx5pbm8u`), `VIEWER` (`p6vwr_mx5pbm8u`), and `OUTSIDER` (`p6out_mx5pbm8u`): `403` outsider block, invite-token redemption, `403` viewer REST write block, simultaneous live WS presence/typing/chat persistence (`5` then `6` messages across sessions), `VIEWER` read-only room toolbar (`Leave Room`, no `Close Room`), `OWNER` `Close Room` + invitation generation (`/rooms/join/...`), and `OUTSIDER` `"Room Access Denied or Unavailable"` UI state.
