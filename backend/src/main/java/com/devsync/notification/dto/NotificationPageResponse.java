package com.devsync.notification.dto;

import java.util.List;

public record NotificationPageResponse(
    List<NotificationDto> items,
    int page,
    int size,
    long totalElements,
    int totalPages,
    long unreadCount
) {}
