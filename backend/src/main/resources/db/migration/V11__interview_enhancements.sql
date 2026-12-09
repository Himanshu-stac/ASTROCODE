-- Enhance ASTROCODE Technical Interview System:
-- Lifecycle states, problem configuration, public/hidden test cases,
-- structured evaluation rubric, submission verdicts, and persisted interview chat.

ALTER TABLE interview_sessions
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS difficulty VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    ADD COLUMN IF NOT EXISTS allowed_languages TEXT NOT NULL DEFAULT 'java,python,cpp,c,javascript,typescript',
    ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancel_reason VARCHAR(500),
    ADD COLUMN IF NOT EXISTS allow_candidate_ai BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS execution_time_limit_ms INT NOT NULL DEFAULT 5000,
    ADD COLUMN IF NOT EXISTS memory_limit_kb INT NOT NULL DEFAULT 262144,
    ADD COLUMN IF NOT EXISTS problem_solving_score INT,
    ADD COLUMN IF NOT EXISTS code_correctness_score INT,
    ADD COLUMN IF NOT EXISTS code_quality_score INT,
    ADD COLUMN IF NOT EXISTS complexity_score INT,
    ADD COLUMN IF NOT EXISTS communication_score INT,
    ADD COLUMN IF NOT EXISTS testing_debugging_score INT,
    ADD COLUMN IF NOT EXISTS technical_understanding_score INT,
    ADD COLUMN IF NOT EXISTS feedback_text TEXT;

ALTER TABLE interview_submissions
    ADD COLUMN IF NOT EXISTS passed_tests INT,
    ADD COLUMN IF NOT EXISTS total_tests INT,
    ADD COLUMN IF NOT EXISTS execution_time_ms INT,
    ADD COLUMN IF NOT EXISTS submission_hash VARCHAR(64),
    ADD COLUMN IF NOT EXISTS test_results_json TEXT;

CREATE TABLE IF NOT EXISTS interview_test_cases (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    input TEXT NOT NULL DEFAULT '',
    expected_output TEXT NOT NULL DEFAULT '',
    hidden BOOLEAN NOT NULL DEFAULT FALSE,
    order_index INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_interview_test_cases_session
    ON interview_test_cases (session_id, order_index ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS interview_chat_messages (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_interview_chat_session
    ON interview_chat_messages (session_id, created_at ASC);
