package com.devsync.version.dto;

import jakarta.validation.constraints.Size;

public record CreateVersionRequest(
    @Size(max = 500, message = "Description must not exceed 500 characters")
    String description,
    boolean checkpoint
) {}
