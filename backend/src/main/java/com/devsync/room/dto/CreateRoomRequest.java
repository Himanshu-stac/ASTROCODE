package com.devsync.room.dto;

import com.devsync.room.model.RoomVisibility;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record CreateRoomRequest(
    @NotNull(message = "Project ID is required")
    UUID projectId,

    @NotBlank(message = "Room name is required")
    @Size(min = 2, max = 120, message = "Room name must be between 2 and 120 characters")
    String name,

    @Size(max = 500, message = "Description must not exceed 500 characters")
    String description,

    RoomVisibility visibility
) {}
