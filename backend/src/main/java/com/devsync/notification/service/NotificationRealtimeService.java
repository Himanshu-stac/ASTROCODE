package com.devsync.notification.service;

import com.devsync.notification.event.NotificationCreatedEvent;
import com.devsync.notification.event.UnreadCountChangedEvent;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

@Service
public class NotificationRealtimeService {

    private static final Logger log = LoggerFactory.getLogger(NotificationRealtimeService.class);

    public static final String ATTR_USER_ID = "astrocode.notify.userId";

    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<UUID, Set<WebSocketSession>> userSessions = new ConcurrentHashMap<>();

    public NotificationRealtimeService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public void registerSession(WebSocketSession session) {
        UUID userId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        if (userId == null) return;
        userSessions.computeIfAbsent(userId, id -> ConcurrentHashMap.newKeySet()).add(session);
    }

    public void unregisterSession(WebSocketSession session) {
        UUID userId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        if (userId == null) return;
        Set<WebSocketSession> sessions = userSessions.get(userId);
        if (sessions == null) return;
        sessions.remove(session);
        if (sessions.isEmpty()) {
            userSessions.remove(userId, sessions);
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onUserSessionsRevoked(com.devsync.auth.event.UserSessionsRevokedEvent event) {
        disconnectUserSessions(event.userId());
    }

    public void disconnectUserSessions(UUID userId) {
        if (userId == null) return;
        Set<WebSocketSession> sessions = userSessions.remove(userId);
        if (sessions == null) return;
        for (WebSocketSession session : sessions) {
            if (session.isOpen()) {
                try {
                    session.close(CloseStatus.POLICY_VIOLATION.withReason("Session invalidated"));
                } catch (IOException ignored) {
                    // Best-effort disconnect on password reset / token revocation.
                }
            }
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onNotificationCreated(NotificationCreatedEvent event) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "NOTIFICATION_CREATED");
        payload.put("notification", event.notification());
        payload.put("unreadCount", event.unreadCount());
        sendToUser(event.recipientUserId(), payload);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onUnreadCountChanged(UnreadCountChangedEvent event) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "UNREAD_COUNT");
        payload.put("unreadCount", event.unreadCount());
        sendToUser(event.recipientUserId(), payload);
    }

    private void sendToUser(UUID userId, Map<String, Object> payload) {
        Set<WebSocketSession> sessions = userSessions.get(userId);
        if (sessions == null || sessions.isEmpty()) return;

        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (Exception ex) {
            log.warn("Failed to serialize notification payload: {}", ex.getMessage());
            return;
        }

        TextMessage textMessage = new TextMessage(json);
        for (WebSocketSession session : sessions) {
            if (!session.isOpen()) continue;
            synchronized (session) {
                try {
                    session.sendMessage(textMessage);
                } catch (IOException ex) {
                    log.debug("Failed to deliver realtime notification to user {}", userId);
                }
            }
        }
    }
}
