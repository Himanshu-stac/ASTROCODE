package com.devsync.room.event;

import java.util.UUID;

public record RoomAccessRevokedEvent(UUID roomId, UUID projectId, UUID userId) {}
