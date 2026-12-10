-- ASTROCODE Phase 12: Consent-Based Collaboration Invitations & Real-Time Notifications

CREATE TABLE IF NOT EXISTS collaboration_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    inviter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    recipient_email VARCHAR(255) NOT NULL,
    requested_role VARCHAR(30) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    invitation_message VARCHAR(500),
    last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    responded_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    CONSTRAINT chk_collab_invitation_role CHECK (requested_role IN ('EDITOR', 'VIEWER')),
    CONSTRAINT chk_collab_invitation_status CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_collab_invite_pending_email
    ON collaboration_invitations (project_id, LOWER(recipient_email))
    WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_collab_invite_recipient_user
    ON collaboration_invitations (recipient_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_collab_invite_recipient_email
    ON collaboration_invitations (LOWER(recipient_email), status);

CREATE INDEX IF NOT EXISTS idx_collab_invite_inviter
    ON collaboration_invitations (inviter_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_collab_invite_project
    ON collaboration_invitations (project_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_collab_invite_pending_expiry
    ON collaboration_invitations (expires_at)
    WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_type VARCHAR(50) NOT NULL,
    title VARCHAR(160) NOT NULL,
    message VARCHAR(500) NOT NULL,
    related_project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
    related_invitation_id UUID REFERENCES collaboration_invitations(id) ON DELETE SET NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
    ON notifications (recipient_user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
    ON notifications (recipient_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_invitation
    ON notifications (related_invitation_id);
