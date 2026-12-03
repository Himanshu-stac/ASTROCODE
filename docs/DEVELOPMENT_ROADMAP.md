# ASTROCODE — Development Roadmap

> Tagline: **"CHILL, PILL and CODE"**

| Phase | Scope | Status |
| :--- | :--- | :--- |
| **Phase 0** | Architecture, ER diagram, API contract, folder layout, risk & task plan | Completed (Approved Baseline) |
| **Phase 1** | Project initialization, Docker Compose, PostgreSQL + Flyway, Spring Boot core + health, React + Vite + Tailwind design system + shell | Completed |
| **Phase 2** | Authentication, JWT + refresh tokens, Spring Security RBAC, user profile & tests | Completed |
| **Phase 3** | Dashboard, Project CRUD, File explorer, File/Folder CRUD & persistence | Completed |
| **Phase 4** | Monaco Editor integration, tabs, language selection, themes, terminal layout | Completed |
| **Phase 5** | Yjs CRDT collaboration, Y-WebSocket sync, live cursors, presence, reconnection | Completed |
| **Phase 6** | Coding rooms, invitations, room ACLs, real-time WebSocket chat | Completed |
| **Phase 7** | OnlineCompiler.io code execution (Java, Python, C, C++), custom input, history, rate limiting | Completed |
| **Phase 8** | WebRTC audio/video calls, screen sharing, WebSocket signaling, STUN/TURN | Completed |
| **Phase 9** | Backend-mediated AI coding assistant (explain, debug, optimize, test gen, review) | Completed |
| **Phase 10** | GitHub OAuth & repository sync, import, branch info, commit history & push | Completed |
| **Phase 11** | Project Version History (periodic full + incremental snapshots, diff comparison, authorized restore, collaborator resync) | Completed |
| **Phase 12** | Collaborative Technical Interview rooms, timer, private notes, submissions, summary report & E2E verification | Completed |
| **Phase 13** | Security audit, JUnit+Mockito & Playwright E2E system testing, performance evaluation, Docker & TLS prep | Completed |
| **Final Refactor** | Rebrand DevSync -> **ASTROCODE** ("CHILL, PILL and CODE"), remove Judge0 completely, standardize on OnlineCompiler.io only | Completed |

## Technical Risks & Mitigations
1. **Concurrent Edit Conflicts**: Mitigated by Yjs CRDT state synchronization rather than naive keystroke diffing.
2. **Arbitrary Code Execution**: Mitigated by isolating execution externally via OnlineCompiler.io with source/stdin size bounds, timeouts, and per-user rate limits.
3. **WebRTC NAT Traversal Failures**: Mitigated by configurable STUN/TURN ICE server configuration and clean signaling state machines.
4. **Database Bloat from Frequent Edits**: Mitigated by debounced binary Yjs state snapshots (`BYTEA`) instead of per-keystroke DB inserts.
5. **External Key Leakage**: Mitigated by keeping all LLM, OnlineCompiler.io, and GitHub OAuth secrets strictly in backend environment variables.
