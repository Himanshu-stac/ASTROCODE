package com.devsync.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ResetPasswordRequest(
    @NotBlank(message = "Reset token is required")
    @Size(max = 256)
    String token,

    @NotBlank(message = "New password is required")
    @Size(min = 8, max = 100, message = "Password must be between 8 and 100 characters")
    @Pattern(
        regexp = "^(?=.*[A-Za-z])(?=.*\\d).+$",
        message = "Password must include at least one letter and one number"
    )
    String newPassword,

    @NotBlank(message = "Password confirmation is required")
    @Size(max = 100)
    String confirmPassword
) {}
