package com.devsync.room.dto;

import com.devsync.room.model.RoomMember;
import com.devsync.room.model.RoomRole;
import java.time.Instant;
import java.util.UUID;

public record RoomMemberResponse(
    UUID id,
    UUID userId,
    String username,
    String email,
    String fullName,
    RoomRole role,
    boolean online,
    Instant joinedAt
) {
    public static RoomMemberResponse from(RoomMember member, boolean online) {
        return new RoomMemberResponse(
            member.getId(),
            member.getUser().getId(),
            member.getUser().getUsername(),
            member.getUser().getEmail(),
            member.getUser().getFullName(),
            member.getRole(),
            online,
            member.getJoinedAt()
        );
    }
}
