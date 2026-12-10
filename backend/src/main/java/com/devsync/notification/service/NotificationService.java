package com.devsync.notification.service;

import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.notification.dto.NotificationDto;
import com.devsync.notification.dto.NotificationPageResponse;
import com.devsync.notification.event.NotificationCreatedEvent;
import com.devsync.notification.event.UnreadCountChangedEvent;
import com.devsync.notification.model.Notification;
import com.devsync.notification.model.NotificationType;
import com.devsync.notification.repository.NotificationRepository;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {

    private final AppProperties appProperties;
    private final NotificationRepository notificationRepository;
    private final ApplicationEventPublisher eventPublisher;

    public NotificationService(
        AppProperties appProperties,
        NotificationRepository notificationRepository,
        ApplicationEventPublisher eventPublisher
    ) {
        this.appProperties = appProperties;
        this.notificationRepository = notificationRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public NotificationDto createNotification(
        UUID recipientUserId,
        NotificationType type,
        String title,
        String message,
        UUID relatedProjectId,
        UUID relatedInvitationId
    ) {
        if (!appProperties.getNotifications().isEnabled() || recipientUserId == null) {
            return null;
        }
        Notification entity = new Notification(
            recipientUserId,
            type,
            truncate(title, 160),
            truncate(message, 500),
            relatedProjectId,
            relatedInvitationId
        );
        Notification saved = notificationRepository.save(entity);
        long unreadCount = notificationRepository.countByRecipientUserIdAndReadFalse(recipientUserId);
        NotificationDto dto = NotificationDto.from(saved);
        eventPublisher.publishEvent(new NotificationCreatedEvent(recipientUserId, dto, unreadCount));
        return dto;
    }

    @Transactional(readOnly = true)
    public NotificationPageResponse listNotifications(UUID userId, int page, int size, boolean unreadOnly) {
        int clampedPage = Math.max(0, page);
        int clampedSize = Math.max(1, Math.min(size, 50));
        PageRequest pageRequest = PageRequest.of(clampedPage, clampedSize);

        Page<Notification> result = unreadOnly
            ? notificationRepository.findByRecipientUserIdAndReadFalseOrderByCreatedAtDesc(userId, pageRequest)
            : notificationRepository.findByRecipientUserIdOrderByCreatedAtDesc(userId, pageRequest);

        long unreadCount = notificationRepository.countByRecipientUserIdAndReadFalse(userId);
        return new NotificationPageResponse(
            result.getContent().stream().map(NotificationDto::from).toList(),
            result.getNumber(),
            result.getSize(),
            result.getTotalElements(),
            result.getTotalPages(),
            unreadCount
        );
    }

    @Transactional(readOnly = true)
    public long getUnreadCount(UUID userId) {
        return notificationRepository.countByRecipientUserIdAndReadFalse(userId);
    }

    @Transactional
    public NotificationDto markAsRead(UUID userId, UUID notificationId) {
        Notification notification = notificationRepository.findByIdAndRecipientUserId(notificationId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Notification not found"));

        if (!notification.isRead()) {
            Instant now = Instant.now();
            notification.setRead(true);
            notification.setReadAt(now);
            notificationRepository.saveAndFlush(notification);
        }

        long unreadCount = notificationRepository.countByRecipientUserIdAndReadFalse(userId);
        eventPublisher.publishEvent(new UnreadCountChangedEvent(userId, unreadCount));
        return NotificationDto.from(notification);
    }

    @Transactional
    public Map<String, Object> markAllAsRead(UUID userId) {
        int updated = notificationRepository.markAllRead(userId, Instant.now());
        eventPublisher.publishEvent(new UnreadCountChangedEvent(userId, 0L));
        return Map.of("updated", updated, "unreadCount", 0L);
    }

    @Transactional
    public void deleteNotification(UUID userId, UUID notificationId) {
        long deleted = notificationRepository.deleteByIdAndRecipientUserId(notificationId, userId);
        if (deleted == 0) {
            throw new ResourceNotFoundException("Notification not found");
        }
        long unreadCount = notificationRepository.countByRecipientUserIdAndReadFalse(userId);
        eventPublisher.publishEvent(new UnreadCountChangedEvent(userId, unreadCount));
    }

    private static String truncate(String val, int max) {
        if (val == null) return "";
        String trimmed = val.trim();
        return trimmed.length() <= max ? trimmed : trimmed.substring(0, max);
    }
}
