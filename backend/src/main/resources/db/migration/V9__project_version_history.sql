CREATE TABLE version_snapshots (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version_number INT NOT NULL,
    description VARCHAR(500) NOT NULL,
    snapshot_type VARCHAR(30) NOT NULL,
    is_full_snapshot BOOLEAN NOT NULL DEFAULT FALSE,
    base_snapshot_id UUID REFERENCES version_snapshots(id) ON DELETE SET NULL,
    changed_files_count INT NOT NULL DEFAULT 0,
    created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_version_snapshots_project_num UNIQUE (project_id, version_number)
);

CREATE INDEX idx_version_snapshots_project_num
    ON version_snapshots (project_id, version_number DESC);

CREATE TABLE version_snapshot_files (
    id UUID PRIMARY KEY,
    snapshot_id UUID NOT NULL REFERENCES version_snapshots(id) ON DELETE CASCADE,
    file_id UUID,
    file_path VARCHAR(600) NOT NULL,
    language VARCHAR(40),
    change_type VARCHAR(20) NOT NULL,
    content TEXT,
    additions INT NOT NULL DEFAULT 0,
    deletions INT NOT NULL DEFAULT 0
);

CREATE INDEX idx_version_snapshot_files_snapshot
    ON version_snapshot_files (snapshot_id);
