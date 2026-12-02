package com.devsync.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(
    @NotBlank(message = "Full name is required")
    @Size(min = 2, max = 120, message = "Full name must be between 2 and 120 characters")
    String fullName,

    @NotBlank(message = "Username is required")
    @Size(min = 3, max = 50, message = "Username must be between 3 and 50 characters")
    @Pattern(
        regexp = "^[a-zA-Z0-9_-]+$",
        message = "Username may only contain letters, numbers, underscores, and hyphens"
    )
    String username,

    @Size(max = 500, message = "Bio must not exceed 500 characters")
    String bio,

    @Size(max = 500, message = "Avatar URL must not exceed 500 characters")
    @Pattern(
        regexp = "^$|^https?://.+",
        message = "Avatar URL must start with http:// or https://"
    )
    String avatarUrl
) {}
