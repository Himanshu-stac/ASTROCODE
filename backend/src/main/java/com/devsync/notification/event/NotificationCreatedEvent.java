package com.devsync.notification.event;

import com.devsync.notification.dto.NotificationDto;
import java.util.UUID;

public record NotificationCreatedEvent(
    UUID recipientUserId,
    NotificationDto notification,
    long unreadCount
) {}
