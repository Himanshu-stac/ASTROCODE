package com.devsync.room.event;

import java.util.UUID;

public record RoomClosedEvent(UUID roomId, UUID projectId) {}
