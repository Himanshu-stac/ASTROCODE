-- DevSync Phase 5: Yjs CRDT Document Updates (Debounced/Compacted Binary Batches)

CREATE TABLE IF NOT EXISTS document_updates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES project_files(id) ON DELETE CASCADE,
    batch_seq BIGINT NOT NULL,
    update_data BYTEA NOT NULL,
    is_compacted BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_updates_file_seq
    ON document_updates (file_id, batch_seq ASC);
