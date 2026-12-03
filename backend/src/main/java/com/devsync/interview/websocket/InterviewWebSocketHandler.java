package com.devsync.interview.websocket;

import com.devsync.interview.service.InterviewRealtimeService;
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

    public InterviewWebSocketHandler(InterviewRealtimeService realtimeService) {
        this.realtimeService = realtimeService;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        realtimeService.joinSession(session);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        // State mutations are authenticated via REST and pushed server-side; ignore client mutations here.
        if ("PING".equalsIgnoreCase(message.getPayload().trim())) {
            try {
                synchronized (session) {
                    if (session.isOpen()) {
                        session.sendMessage(new TextMessage("{\"type\":\"PONG\"}"));
                    }
                }
            } catch (Exception ex) {
                log.debug("Failed replying PONG on interview WS {}: {}", session.getId(), ex.getMessage());
            }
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
