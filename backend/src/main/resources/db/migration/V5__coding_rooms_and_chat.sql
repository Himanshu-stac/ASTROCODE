-- DevSync Phase 6: Coding Rooms, Room Members, Room Invitations, and Real-Time Chat

CREATE TABLE IF NOT EXISTS coding_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code VARCHAR(24) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(500),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    visibility VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    closed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES coding_rooms(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_room_member UNIQUE (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS room_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES coding_rooms(id) ON DELETE CASCADE,
    token VARCHAR(64) NOT NULL UNIQUE,
    invited_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES coding_rooms(id) ON DELETE CASCADE,
    sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
    sender_username VARCHAR(50) NOT NULL,
    sender_name VARCHAR(120) NOT NULL,
    message_type VARCHAR(20) NOT NULL DEFAULT 'CHAT',
    content VARCHAR(2000) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coding_rooms_project_id ON coding_rooms (project_id);
CREATE INDEX IF NOT EXISTS idx_coding_rooms_owner_id ON coding_rooms (owner_id);
CREATE INDEX IF NOT EXISTS idx_coding_rooms_code ON coding_rooms (room_code);
CREATE INDEX IF NOT EXISTS idx_room_members_room_id ON room_members (room_id);
CREATE INDEX IF NOT EXISTS idx_room_members_user_id ON room_members (user_id);
CREATE INDEX IF NOT EXISTS idx_room_invitations_token ON room_invitations (token);
CREATE INDEX IF NOT EXISTS idx_room_invitations_room_id ON room_invitations (room_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_room_created ON chat_messages (room_id, created_at ASC);
