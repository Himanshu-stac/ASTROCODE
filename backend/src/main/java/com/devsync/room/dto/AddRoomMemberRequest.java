package com.devsync.room.dto;

import com.devsync.room.model.RoomRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record AddRoomMemberRequest(
    @NotBlank(message = "Username or email is required")
    String identifier,

    @NotNull(message = "Role is required")
    RoomRole role
) {}
