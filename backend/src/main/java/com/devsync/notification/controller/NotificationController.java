package com.devsync.notification.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.notification.dto.NotificationDto;
import com.devsync.notification.dto.NotificationPageResponse;
import com.devsync.notification.service.NotificationService;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping
    public ResponseEntity<NotificationPageResponse> listNotifications(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size,
        @RequestParam(defaultValue = "false") boolean unreadOnly
    ) {
        return ResponseEntity.ok(
            notificationService.listNotifications(principal.getId(), page, size, unreadOnly)
        );
    }

    @GetMapping("/unread-count")
    public ResponseEntity<Map<String, Long>> unreadCount(@AuthenticationPrincipal DevSyncUserDetails principal) {
        return ResponseEntity.ok(Map.of("unreadCount", notificationService.getUnreadCount(principal.getId())));
    }

    @PatchMapping("/{notificationId}/read")
    public ResponseEntity<NotificationDto> markRead(
        @PathVariable UUID notificationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(notificationService.markAsRead(principal.getId(), notificationId));
    }

    @PatchMapping("/read-all")
    public ResponseEntity<Map<String, Object>> markAllRead(@AuthenticationPrincipal DevSyncUserDetails principal) {
        return ResponseEntity.ok(notificationService.markAllAsRead(principal.getId()));
    }

    @DeleteMapping("/{notificationId}")
    public ResponseEntity<Void> deleteNotification(
        @PathVariable UUID notificationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        notificationService.deleteNotification(principal.getId(), notificationId);
        return ResponseEntity.noContent().build();
    }
}
