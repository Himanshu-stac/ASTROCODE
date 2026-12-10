package com.devsync.notification.event;

import java.util.UUID;

public record UnreadCountChangedEvent(
    UUID recipientUserId,
    long unreadCount
) {}
