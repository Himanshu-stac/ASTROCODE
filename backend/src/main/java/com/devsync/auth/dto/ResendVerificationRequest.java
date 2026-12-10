package com.devsync.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ResendVerificationRequest(
    @NotBlank(message = "Email address is required")
    @Email(message = "Must be a valid email address")
    @Size(max = 255)
    String email
) {}
