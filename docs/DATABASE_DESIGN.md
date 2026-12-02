# DevSync — Database Design

## 1. Design Principles
- **Engine**: PostgreSQL 16
- **Migrations**: Flyway (`backend/src/main/resources/db/migration/V{N}__{description}.sql`)
- **Primary Keys**: `UUID` (`gen_random_uuid()` via `pgcrypto`) for externally exposed resources; explicit foreign keys and `ON DELETE CASCADE` where appropriate.
- **Timestamps**: `TIMESTAMPTZ` (`created_at`, `updated_at`) across core tables.
- **No Raw Keystroke Rows**: `document_updates` stores compacted/debounced Yjs binary state updates (`BYTEA`), while `version_snapshots` captures named/checkpointed text snapshots.

## 2. Planned Entity-Relationship Overview (Phases 1–11)

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned
    users ||--o{ projects : owns
    projects ||--o{ project_members : includes
    users ||--o{ project_members : joins
    projects ||--o{ project_files : contains
    projects ||--o{ coding_rooms : hosts
    coding_rooms ||--o{ room_members : has
    coding_rooms ||--o{ room_invitations : issues
    coding_rooms ||--o{ chat_messages : logs
    project_files ||--o{ document_updates : syncs
    projects ||--o{ version_snapshots : snapshots
    users ||--o{ github_connections : links
    coding_rooms ||--o| interview_sessions : configures
    interview_sessions ||--o{ interview_submissions : receives
    interview_sessions ||--o{ interview_notes : records
    projects ||--o{ ai_conversations : scopes
    ai_conversations ||--o{ ai_messages : contains
    projects ||--o{ execution_history : runs
```

## 3. Implemented & Planned Tables by Phase
- **Phase 1 (Baseline — `V1__init_baseline.sql`)**: `system_metadata` (Flyway verification & `pgcrypto` extension).
- **Phase 2 (Auth — `V2__auth_and_users.sql`)**: `roles` (seeded: `USER`, `ROOM_OWNER`, `INTERVIEWER`, `ADMIN`), `users`, `user_roles`, `refresh_tokens` (SHA-256 `token_hash`, `expires_at`, `revoked`, `replaced_by_token_hash`).
- **Phase 3 (Projects)**: `projects`, `project_members`, `project_files` (hierarchical parent folder support).
- **Phase 5–6 (Rooms & Collaboration)**: `coding_rooms`, `room_members`, `room_invitations`, `chat_messages`, `document_updates`.
- **Phase 7 (Execution)**: `execution_history`.
- **Phase 9 (AI)**: `ai_conversations`, `ai_messages`.
- **Phase 10 (GitHub & Versions)**: `github_connections`, `version_snapshots`.
- **Phase 11 (Interviews)**: `interview_sessions`, `interview_submissions`, `interview_notes`.
