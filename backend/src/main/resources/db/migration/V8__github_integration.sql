CREATE TABLE github_connections (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    github_user_id BIGINT NOT NULL,
    github_username VARCHAR(100) NOT NULL,
    avatar_url VARCHAR(500),
    profile_url VARCHAR(500),
    encrypted_access_token TEXT NOT NULL,
    token_scopes VARCHAR(255),
    status VARCHAR(30) NOT NULL,
    connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE project_github_links (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
    connected_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    repo_full_name VARCHAR(255) NOT NULL,
    repo_owner VARCHAR(100) NOT NULL,
    repo_name VARCHAR(150) NOT NULL,
    default_branch VARCHAR(120) NOT NULL,
    active_branch VARCHAR(120) NOT NULL,
    last_commit_sha VARCHAR(64),
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_project_github_links_repo
    ON project_github_links (repo_full_name);
