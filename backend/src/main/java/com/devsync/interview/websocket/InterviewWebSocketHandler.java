package com.devsync.interview.websocket;

import com.devsync.interview.service.InterviewRealtimeService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
public class InterviewWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(InterviewWebSocketHandler.class);

    private final InterviewRealtimeService realtimeService;
    private final ObjectMapper objectMapper;

    public InterviewWebSocketHandler(InterviewRealtimeService realtimeService, ObjectMapper objectMapper) {
        this.realtimeService = realtimeService;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        realtimeService.joinSession(session);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        String raw = message.getPayload().trim();
        if ("PING".equalsIgnoreCase(raw)) {
            realtimeService.sendToSession(session, java.util.Map.of("type", "PONG"));
            return;
        }

        try {
            JsonNode node = objectMapper.readTree(raw);
            String type = node.path("type").asText("");
            UUID interviewId = (UUID) session.getAttributes().get(InterviewRealtimeService.ATTR_SESSION_ID);
            UUID userId = (UUID) session.getAttributes().get(InterviewRealtimeService.ATTR_USER_ID);
            if (interviewId == null || userId == null) {
                return;
            }

            switch (type) {
                case "PING" -> realtimeService.sendToSession(session, java.util.Map.of("type", "PONG"));
                case "CALL_JOIN" -> realtimeService.handleCallJoin(session, node);
                case "CALL_LEAVE" -> realtimeService.handleCallLeave(interviewId, userId);
                case "CALL_MEDIA_STATE" -> realtimeService.handleMediaState(session, node);
                case "RTC_OFFER", "RTC_ANSWER", "RTC_ICE_CANDIDATE" ->
                    realtimeService.relayRtcSignal(session, type, node);
                default -> {
                    // Ignore unknown/unauthorized client frames cleanly.
                }
            }
        } catch (Exception ex) {
            log.debug("Ignored invalid interview WS payload from {}: {}", session.getId(), ex.getMessage());
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        realtimeService.leaveSession(session);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        realtimeService.leaveSession(session);
    }
}
