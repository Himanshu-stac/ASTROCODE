package com.devsync.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record VerifyEmailRequest(
    @NotBlank(message = "Verification token is required")
    @Size(max = 256)
    String token,

    @Size(max = 100)
    String password,

    @Size(max = 100)
    String newPassword
) {}
