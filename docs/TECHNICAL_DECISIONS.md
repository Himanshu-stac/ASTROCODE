# ASTROCODE — Refactoring Technical Decisions

> Project Brand: **ASTROCODE** | Tagline: **"CHILL, PILL and CODE"**

This document records the architectural, compatibility, and provider decisions made during the final **ASTROCODE** refactoring (rebranding **DevSync -> ASTROCODE** and standardizing code execution exclusively on **OnlineCompiler.io**).

---

## 1. Safe Rebranding Scope (Zero-Breakage Strategy)

- **Updated Across All User-Facing Layers**:
  - HTML document title (`<title>ASTROCODE — CHILL, PILL and CODE</title>`), Navbar brand + tagline badge, Landing page badges/copy/footer, Login & Registration screens, ProtectedRoute session loader, Developer Dashboard overview, Profile settings, GitHub OAuth & import UI, AI Assistant header/messages/prompt system instruction (`ASTROCODE AI`), IDE toolbar & status bar, starter templates in `ProjectService` and `InterviewService`, `/api/health` service name (`astrocode-backend`), `README.md`, `.env.example`, `docker-compose.yml` container names, `frontend/package.json`, `backend/pom.xml`, and all `/docs/*`.
- **Deliberately Preserved Internal Identifiers**:
  - **Java packages (`com.devsync.*`) and `DevSyncApplication`**: Kept intact so Spring component scanning, existing tests, and 223+ Java source files remain zero-risk.
  - **PostgreSQL database schema & Flyway migrations (`V1`–`V10`)**: Preserved immutable Flyway SQL checksums (`devsync` PostgreSQL database, existing table names, `devsync_refresh` HTTP-only refresh cookie name, JWT internal claims, and `judge0_language_id` / `judge0_token` column mappings via JPA `@Column(name = ...)` on refactored Java fields `compilerLanguageCode` and `providerToken`). Changing those database/cookie/crypto salts in-place would invalidate active Flyway migration history and encrypted GitHub tokens without an additive migration.

---

## 2. Complete Judge0 Removal & OnlineCompiler.io Exclusive Architecture

- **Removed Obsolete Judge0 Artifacts**:
  - Deleted `Judge0Client.java`, `Judge0TimeoutException.java`, and `Judge0UnavailableException.java`.
  - Removed `AppProperties.Judge0` configuration tree and `EXECUTION_PROVIDER` toggle from `application.yml`, `.env.example`, `.env`, and `docker-compose.yml`.
  - Replaced `Judge0TimeoutException` and `Judge0UnavailableException` handlers in `GlobalExceptionHandler` with provider-independent `ExecutionTimeoutException` (`504 Gateway Timeout`) and `ExecutionUnavailableException` (`503 Service Unavailable`).
  - Removed all `Judge0` mentions from frontend UI (`IdeBottomPanel.tsx`, `useCodeExecution.ts`, `Sidebar.tsx`, `LandingPage.tsx`, `WorkspaceShellPage.tsx`), Vite/Vitest tests, and documentation.
- **Provider-Independent Execution Pipeline**:
  - Flow: `React IDE / Interview UI -> POST /api/executions (or /api/execution/run) -> ExecutionController -> ExecutionService -> OnlineCompilerClient -> https://api.onlinecompiler.io/api/run-code-sync/ -> ExecutionResponse`.
  - `ONLINECOMPILER_API_KEY` stays strictly server-side in backend environment configuration (`app.online-compiler.api-key`) and is never logged or serialized into HTTP error payloads.
  - `ExecutionResponse` preserves backward compatibility (`compileOutput`, `memoryUsageKb`, `status`, `statusId`, `stdout`, `stderr`, `executionTime`, `timedOut`) while also exposing normalized aliases (`compileError`, `memory`).
  - Language support maps consistently (`java` -> `openjdk-25`, `python` -> `python-3.14`, `c` -> `gcc-15`, `cpp` -> `g++-15-cpp20`) with validation (`400 Bad Request` on unsupported language or empty source), byte-size bounds (`65,536` source / `16,384` stdin), and sliding-window per-user rate limiting (`429 Too Many Requests`).
