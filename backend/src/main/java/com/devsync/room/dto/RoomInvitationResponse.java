package com.devsync.room.dto;

import com.devsync.room.model.RoomInvitation;
import com.devsync.room.model.RoomRole;
import java.time.Instant;
import java.util.UUID;

public record RoomInvitationResponse(
    UUID id,
    UUID roomId,
    String token,
    String invitePath,
    String invitedUsername,
    RoomRole role,
    Instant expiresAt,
    Instant acceptedAt,
    boolean revoked,
    Instant createdAt
) {
    public static RoomInvitationResponse from(RoomInvitation invitation) {
        return new RoomInvitationResponse(
            invitation.getId(),
            invitation.getRoom().getId(),
            invitation.getToken(),
            "/rooms/join/" + invitation.getToken(),
            invitation.getInvitedUser() != null ? invitation.getInvitedUser().getUsername() : null,
            invitation.getRole(),
            invitation.getExpiresAt(),
            invitation.getAcceptedAt(),
            invitation.isRevoked(),
            invitation.getCreatedAt()
        );
    }
}
