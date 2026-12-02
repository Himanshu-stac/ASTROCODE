-- DevSync Phase 7: Code Execution History (Judge0 Integration)

CREATE TABLE IF NOT EXISTS execution_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    file_id UUID REFERENCES project_files(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    language VARCHAR(30) NOT NULL,
    judge0_language_id INTEGER NOT NULL,
    source_code TEXT NOT NULL,
    stdin TEXT,
    judge0_token VARCHAR(120),
    status_id INTEGER,
    status_description VARCHAR(80) NOT NULL,
    stdout TEXT,
    stderr TEXT,
    compile_output TEXT,
    execution_time VARCHAR(32),
    memory_usage_kb INTEGER,
    timed_out BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_execution_history_user_created
    ON execution_history (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_execution_history_project_created
    ON execution_history (project_id, created_at DESC);
