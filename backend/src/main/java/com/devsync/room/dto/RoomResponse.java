package com.devsync.room.dto;

import com.devsync.room.model.CodingRoom;
import com.devsync.room.model.RoomRole;
import com.devsync.room.model.RoomStatus;
import com.devsync.room.model.RoomVisibility;
import java.time.Instant;
import java.util.UUID;

public record RoomResponse(
    UUID id,
    String roomCode,
    String name,
    String description,
    UUID projectId,
    String projectName,
    UUID ownerId,
    String ownerUsername,
    RoomVisibility visibility,
    RoomStatus status,
    RoomRole currentUserRole,
    long memberCount,
    long onlineCount,
    Instant closedAt,
    Instant createdAt,
    Instant updatedAt
) {
    public static RoomResponse from(
        CodingRoom room,
        RoomRole currentUserRole,
        long memberCount,
        long onlineCount
    ) {
        return new RoomResponse(
            room.getId(),
            room.getRoomCode(),
            room.getName(),
            room.getDescription(),
            room.getProject().getId(),
            room.getProject().getName(),
            room.getOwner().getId(),
            room.getOwner().getUsername(),
            room.getVisibility(),
            room.getStatus(),
            currentUserRole,
            memberCount,
            onlineCount,
            room.getClosedAt(),
            room.getCreatedAt(),
            room.getUpdatedAt()
        );
    }
}
