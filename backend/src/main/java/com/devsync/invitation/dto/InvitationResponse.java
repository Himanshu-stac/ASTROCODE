package com.devsync.invitation.dto;

import com.devsync.invitation.model.CollaborationInvitation;
import com.devsync.invitation.model.CollaborationInvitationStatus;
import com.devsync.project.model.ProjectRole;
import java.time.Instant;
import java.util.UUID;

public record InvitationResponse(
    UUID id,
    UUID projectId,
    String projectName,
    String projectDescription,
    UUID inviterUserId,
    String inviterUsername,
    String inviterFullName,
    UUID recipientUserId,
    String recipientUsername,
    String recipientEmail,
    ProjectRole requestedRole,
    CollaborationInvitationStatus status,
    String message,
    Instant lastSentAt,
    Instant createdAt,
    Instant expiresAt,
    Instant respondedAt,
    Instant cancelledAt
) {
    public static InvitationResponse from(CollaborationInvitation inv) {
        return new InvitationResponse(
            inv.getId(),
            inv.getProject().getId(),
            inv.getProject().getName(),
            inv.getProject().getDescription(),
            inv.getInviter().getId(),
            inv.getInviter().getUsername(),
            inv.getInviter().getFullName(),
            inv.getRecipientUser() != null ? inv.getRecipientUser().getId() : null,
            inv.getRecipientUser() != null ? inv.getRecipientUser().getUsername() : null,
            inv.getRecipientEmail(),
            inv.getRequestedRole(),
            inv.getStatus(),
            inv.getInvitationMessage(),
            inv.getLastSentAt(),
            inv.getCreatedAt(),
            inv.getExpiresAt(),
            inv.getRespondedAt(),
            inv.getCancelledAt()
        );
    }
}
