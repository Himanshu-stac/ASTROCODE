package com.devsync.room.dto;

import com.devsync.room.model.RoomRole;
import jakarta.validation.constraints.NotNull;

public record UpdateRoomMemberRoleRequest(
    @NotNull(message = "Role is required")
    RoomRole role
) {}
