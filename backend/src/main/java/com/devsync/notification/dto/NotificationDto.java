package com.devsync.notification.dto;

import com.devsync.notification.model.Notification;
import com.devsync.notification.model.NotificationType;
import java.time.Instant;
import java.util.UUID;

public record NotificationDto(
    UUID id,
    NotificationType type,
    String title,
    String message,
    UUID relatedProjectId,
    UUID relatedInvitationId,
    boolean read,
    Instant createdAt,
    Instant readAt
) {
    public static NotificationDto from(Notification n) {
        return new NotificationDto(
            n.getId(),
            n.getNotificationType(),
            n.getTitle(),
            n.getMessage(),
            n.getRelatedProjectId(),
            n.getRelatedInvitationId(),
            n.isRead(),
            n.getCreatedAt(),
            n.getReadAt()
        );
    }
}
