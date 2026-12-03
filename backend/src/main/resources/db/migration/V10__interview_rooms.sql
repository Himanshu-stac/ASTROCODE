CREATE TABLE interview_sessions (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    solution_file_id UUID REFERENCES project_files(id) ON DELETE SET NULL,
    title VARCHAR(180) NOT NULL,
    room_code VARCHAR(20) NOT NULL UNIQUE,
    problem_title VARCHAR(200) NOT NULL,
    problem_description TEXT NOT NULL,
    default_language VARCHAR(40) NOT NULL DEFAULT 'java',
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    timer_status VARCHAR(20) NOT NULL DEFAULT 'IDLE',
    duration_seconds INT NOT NULL DEFAULT 2700,
    remaining_seconds_snapshot INT NOT NULL DEFAULT 2700,
    timer_started_at TIMESTAMPTZ,
    recommendation VARCHAR(30),
    overall_score INT,
    summary_text TEXT,
    created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_interview_sessions_creator
    ON interview_sessions (created_by_id, created_at DESC);

CREATE TABLE interview_participants (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_interview_participant UNIQUE (session_id, user_id)
);

CREATE INDEX idx_interview_participants_user
    ON interview_participants (user_id, session_id);

CREATE TABLE interview_invitations (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    token VARCHAR(120) NOT NULL UNIQUE,
    invited_email VARCHAR(160),
    created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_interview_invitations_session
    ON interview_invitations (session_id, created_at DESC);

CREATE TABLE interview_submissions (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    submitted_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    language VARCHAR(40) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    source_code TEXT NOT NULL,
    stdin TEXT,
    execution_status VARCHAR(80),
    stdout TEXT,
    stderr TEXT,
    compile_output TEXT,
    execution_time VARCHAR(40),
    memory_usage_kb INT,
    elapsed_seconds INT NOT NULL DEFAULT 0,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_interview_submissions_session
    ON interview_submissions (session_id, submitted_at DESC);

CREATE TABLE interview_notes (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category VARCHAR(40) NOT NULL DEFAULT 'GENERAL',
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_interview_notes_session
    ON interview_notes (session_id, created_at DESC);
