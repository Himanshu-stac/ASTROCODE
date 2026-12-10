package com.devsync.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CorrectUnverifiedEmailRequest(
    @NotBlank(message = "Current email or username is required")
    @Size(max = 255)
    String identifier,

    @NotBlank(message = "Password is required")
    @Size(max = 100)
    String password,

    @NotBlank(message = "New email address is required")
    @Email(message = "Must be a valid email address")
    @Size(max = 255)
    String newEmail
) {}
