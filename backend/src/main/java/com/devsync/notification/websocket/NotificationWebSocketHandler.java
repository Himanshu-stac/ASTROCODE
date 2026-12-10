package com.devsync.notification.websocket;

import com.devsync.notification.service.NotificationRealtimeService;
import com.devsync.notification.service.NotificationService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
public class NotificationWebSocketHandler extends TextWebSocketHandler {

    private final NotificationRealtimeService realtimeService;
    private final NotificationService notificationService;
    private final ObjectMapper objectMapper;

    public NotificationWebSocketHandler(
        NotificationRealtimeService realtimeService,
        NotificationService notificationService,
        ObjectMapper objectMapper
    ) {
        this.realtimeService = realtimeService;
        this.notificationService = notificationService;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        realtimeService.registerSession(session);
        UUID userId = (UUID) session.getAttributes().get(NotificationRealtimeService.ATTR_USER_ID);
        if (userId != null) {
            long unreadCount = notificationService.getUnreadCount(userId);
            String payload = objectMapper.writeValueAsString(
                Map.of("type", "UNREAD_COUNT", "unreadCount", unreadCount)
            );
            synchronized (session) {
                session.sendMessage(new TextMessage(payload));
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        realtimeService.unregisterSession(session);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        realtimeService.unregisterSession(session);
    }
}
