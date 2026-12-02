package com.devsync.room.websocket;

import com.devsync.room.dto.SendChatMessageRequest;
import com.devsync.room.service.RoomRealtimeService;
import com.devsync.room.service.RoomService;
import com.devsync.rtc.service.RtcSignalingService;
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
public class RoomWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(RoomWebSocketHandler.class);

    private final RoomRealtimeService realtimeService;
    private final RoomService roomService;
    private final RtcSignalingService rtcSignalingService;
    private final ObjectMapper objectMapper;

    public RoomWebSocketHandler(
        RoomRealtimeService realtimeService,
        RoomService roomService,
        RtcSignalingService rtcSignalingService,
        ObjectMapper objectMapper
    ) {
        this.realtimeService = realtimeService;
        this.roomService = roomService;
        this.rtcSignalingService = rtcSignalingService;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        realtimeService.joinSession(session);
        rtcSignalingService.sendCallSnapshotToSession(session);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        UUID roomId = (UUID) session.getAttributes().get(RoomRealtimeService.ATTR_ROOM_ID);
        UUID userId = (UUID) session.getAttributes().get(RoomRealtimeService.ATTR_USER_ID);
        String username = (String) session.getAttributes().get(RoomRealtimeService.ATTR_USERNAME);
        String fullName = (String) session.getAttributes().get(RoomRealtimeService.ATTR_FULL_NAME);

        if (roomId == null || userId == null) return;

        try {
            JsonNode node = objectMapper.readTree(message.getPayload());
            String type = node.path("type").asText("");
            switch (type) {
                case "CHAT_SEND" -> {
                    String content = node.path("content").asText("");
                    if (!content.isBlank() && content.length() <= 2000) {
                        roomService.sendChatMessage(roomId, userId, new SendChatMessageRequest(content));
                    }
                }
                case "TYPING" -> {
                    roomService.requireRoomMembership(roomId, userId);
                    boolean typing = node.path("typing").asBoolean(false);
                    realtimeService.broadcastTyping(roomId, userId, username, fullName, typing, session);
                }
                case "CALL_JOIN" -> rtcSignalingService.handleCallJoin(session, roomId, userId, username, fullName, node);
                case "CALL_LEAVE" -> rtcSignalingService.handleCallLeave(roomId, userId);
                case "CALL_MEDIA_STATE" -> rtcSignalingService.handleMediaState(roomId, userId, node);
                case "RTC_OFFER", "RTC_ANSWER", "RTC_ICE_CANDIDATE" ->
                    rtcSignalingService.relaySignal(type, roomId, userId, username, fullName, node);
                default -> log.debug("Ignoring unknown room WS message type {}", type);
            }
        } catch (Exception ex) {
            log.debug("Rejected room WS message from user {} in room {}: {}", userId, roomId, ex.getMessage());
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.debug("Room WebSocket transport error for {}: {}", session.getId(), exception.getMessage());
        realtimeService.leaveSession(session);
        rtcSignalingService.handleSessionDisconnected(session);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        realtimeService.leaveSession(session);
        rtcSignalingService.handleSessionDisconnected(session);
    }
}
