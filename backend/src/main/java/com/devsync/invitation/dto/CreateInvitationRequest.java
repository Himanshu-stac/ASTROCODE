package com.devsync.invitation.dto;

import com.devsync.project.model.ProjectRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateInvitationRequest(
    @NotBlank(message = "Recipient email or username is required")
    @Size(max = 255, message = "Recipient identifier must not exceed 255 characters")
    String recipient,

    @NotNull(message = "Requested role is required")
    ProjectRole requestedRole,

    @Size(max = 500, message = "Invitation message must not exceed 500 characters")
    String message
) {}
