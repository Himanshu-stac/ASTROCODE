# ASTROCODE — Database Design

## 1. Design Principles
- **Engine**: PostgreSQL 16
- **Migrations**: Flyway (`backend/src/main/resources/db/migration/V{N}__{description}.sql`)
- **Primary Keys**: `UUID` (`gen_random_uuid()` via `pgcrypto`) for externally exposed resources; explicit foreign keys and `ON DELETE CASCADE` where appropriate.
- **Timestamps**: `TIMESTAMPTZ` (`created_at`, `updated_at`) across core tables.
- **No Raw Keystroke Rows**: `document_updates` stores compacted/debounced Yjs binary state updates (`BYTEA`), while `version_snapshots` captures named/checkpointed text snapshots.

## 2. Entity-Relationship Overview (Implemented Phases 1–11)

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
    projects ||--o{ execution_history : runs
    projects ||--o{ ai_conversations : scopes
    ai_conversations ||--o{ ai_messages : contains
    users ||--o{ github_connections : links
    projects ||--o| project_github_links : connects
    projects ||--o{ version_snapshots : snapshots
    version_snapshots ||--o{ version_snapshot_files : records
    projects ||--o{ interview_sessions : hosts_interviews
    interview_sessions ||--o{ interview_participants : has_roles
    interview_sessions ||--o{ interview_invitations : invites
    interview_sessions ||--o{ interview_submissions : stores
    interview_sessions ||--o{ interview_notes : private_notes
    users ||--o{ email_verification_tokens : verifies
    users ||--o{ password_reset_tokens : resets
    projects ||--o{ collaboration_invitations : invites_collaborators
    users ||--o{ notifications : receives
```

## 3. Implemented Tables by Phase (`V1`–`V13`)
- **Phase 1 (Baseline — `V1__init_baseline.sql`)**: `system_metadata` (Flyway verification & `pgcrypto` extension).
- **Phase 2 (Auth — `V2__auth_and_users.sql`)**: `roles` (seeded: `USER`, `ROOM_OWNER`, `INTERVIEWER`, `ADMIN`), `users`, `user_roles`, `refresh_tokens` (SHA-256 `token_hash`, `expires_at`, `revoked`, `replaced_by_token_hash`).
- **Phase 3 (Projects — `V3__projects_and_files.sql`)**: `projects`, `project_members`, `project_files` (hierarchical parent folder support).
- **Phase 5–6 (Collaboration, Rooms & Chat — `V4`, `V5`)**: `document_updates` (`V4`), `coding_rooms`, `room_members`, `room_invitations`, `chat_messages` (`V5`).
- **Phase 7 (Execution — `V6__execution_history.sql`)**: `execution_history`.
- **Phase 9 (AI Assistant — `V7__ai_conversations_and_messages.sql`)**: `ai_conversations`, `ai_messages`.
- **Phase 10 (GitHub Integration — `V8__github_integration.sql`)**: `github_connections`, `project_github_links`.
- **Phase 11 (Version History — `V9__project_version_history.sql`)**: `version_snapshots`, `version_snapshot_files`.
- **Phase 12 (Interview Rooms — `V10__interview_rooms.sql` & `V11__interview_enhancements.sql`)**: `interview_sessions`, `interview_participants`, `interview_invitations`, `interview_submissions`, `interview_notes`, `interview_test_cases`, `interview_chat_messages`, `interview_evaluations`.
- **Phase 12 (Verification, Recovery, Consent Invitations & Notifications — `V12`–`V13`)**:
  - `V12__email_verification_and_password_reset.sql`: adds `email_verified`, `email_verified_at`, `verification_required` (default `FALSE` for existing legacy users), `password_changed_at`, and `token_version` to `users`; creates `email_verification_tokens`, `password_reset_tokens`, and AES-GCM encrypted `email_outbox`.
  - `V13__collaboration_invitations_and_notifications.sql`: creates `collaboration_invitations` (enforcing single active pending invite per `(project_id, LOWER(recipient_email))` and supporting unregistered recipients) and persistent user-scoped `notifications`.
