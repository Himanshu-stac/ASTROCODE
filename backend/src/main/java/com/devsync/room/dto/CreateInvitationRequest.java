package com.devsync.room.dto;

import com.devsync.room.model.RoomRole;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record CreateInvitationRequest(
    String identifier,

    @NotNull(message = "Role is required")
    RoomRole role,

    @Min(1)
    @Max(168)
    Integer expiresInHours
) {}
