package com.devsync.room.service;

import com.devsync.collaboration.event.ProjectVersionRestoredEvent;
import com.devsync.room.dto.ChatMessageResponse;
import com.devsync.room.model.CodingRoom;
import com.devsync.room.model.RoomRole;
import com.devsync.room.repository.CodingRoomRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

@Service
public class RoomRealtimeService {

    private static final Logger log = LoggerFactory.getLogger(RoomRealtimeService.class);

    public static final String ATTR_USER_ID = "devsync.room.userId";
    public static final String ATTR_USERNAME = "devsync.room.username";
    public static final String ATTR_FULL_NAME = "devsync.room.fullName";
    public static final String ATTR_ROOM_ID = "devsync.room.roomId";
    public static final String ATTR_ROOM_ROLE = "devsync.room.role";

    private final ObjectMapper objectMapper;
    private final CodingRoomRepository codingRoomRepository;
    private final ConcurrentHashMap<UUID, Set<WebSocketSession>> roomSessions = new ConcurrentHashMap<>();

    public RoomRealtimeService(ObjectMapper objectMapper, CodingRoomRepository codingRoomRepository) {
        this.objectMapper = objectMapper;
        this.codingRoomRepository = codingRoomRepository;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onProjectVersionRestored(ProjectVersionRestoredEvent event) {
        for (CodingRoom room : codingRoomRepository.findByProjectId(event.projectId())) {
            if (!roomSessions.containsKey(room.getId())) continue;
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("type", "VERSION_RESTORED");
            payload.put("roomId", room.getId());
            payload.put("projectId", event.projectId());
            payload.put("versionNumber", event.versionNumber());
            payload.put("restoredByUsername", event.restoredByUsername());
            broadcastJson(room.getId(), payload, null);
        }
    }

    public void joinSession(WebSocketSession session) {
        UUID roomId = (UUID) session.getAttributes().get(ATTR_ROOM_ID);
        UUID userId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        Set<WebSocketSession> sessions = roomSessions.computeIfAbsent(roomId, id -> ConcurrentHashMap.newKeySet());
        sessions.add(session);
        broadcastPresence(roomId, userId, true);
    }

    public void leaveSession(WebSocketSession session) {
        UUID roomId = (UUID) session.getAttributes().get(ATTR_ROOM_ID);
        UUID userId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        if (roomId == null) return;

        Set<WebSocketSession> sessions = roomSessions.get(roomId);
        if (sessions == null) return;
        sessions.remove(session);
        if (sessions.isEmpty()) {
            roomSessions.remove(roomId, sessions);
        }
        boolean stillOnline = isUserOnline(roomId, userId);
        broadcastPresence(roomId, userId, stillOnline);
    }

    public boolean isUserOnline(UUID roomId, UUID userId) {
        if (userId == null) return false;
        Set<WebSocketSession> sessions = roomSessions.get(roomId);
        if (sessions == null) return false;
        return sessions.stream()
            .filter(WebSocketSession::isOpen)
            .anyMatch(s -> userId.equals(s.getAttributes().get(ATTR_USER_ID)));
    }

    public Set<UUID> getOnlineUserIds(UUID roomId) {
        Set<WebSocketSession> sessions = roomSessions.get(roomId);
        if (sessions == null) return Set.of();
        return sessions.stream()
            .filter(WebSocketSession::isOpen)
            .map(s -> (UUID) s.getAttributes().get(ATTR_USER_ID))
            .collect(Collectors.toSet());
    }

    public long countOnlineUsers(UUID roomId) {
        return getOnlineUserIds(roomId).size();
    }

    public void broadcastChatMessage(UUID roomId, ChatMessageResponse message) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "CHAT_MESSAGE");
        payload.put("message", message);
        broadcastJson(roomId, payload, null);
    }

    public void broadcastTyping(UUID roomId, UUID userId, String username, String fullName, boolean typing, WebSocketSession exclude) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "TYPING");
        payload.put("roomId", roomId);
        payload.put("userId", userId);
        payload.put("username", username);
        payload.put("fullName", fullName);
        payload.put("typing", typing);
        broadcastJson(roomId, payload, exclude);
    }

    public void broadcastRoleUpdated(UUID roomId, UUID userId, RoomRole role) {
        Set<WebSocketSession> sessions = roomSessions.get(roomId);
        if (sessions != null) {
            for (WebSocketSession session : sessions) {
                if (userId.equals(session.getAttributes().get(ATTR_USER_ID))) {
                    session.getAttributes().put(ATTR_ROOM_ROLE, role);
                }
            }
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "ROLE_UPDATED");
        payload.put("roomId", roomId);
        payload.put("userId", userId);
        payload.put("role", role);
        broadcastJson(roomId, payload, null);
    }

    public void notifyMemberRemovedAndDisconnect(UUID roomId, UUID userId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "MEMBER_REMOVED");
        payload.put("roomId", roomId);
        payload.put("userId", userId);
        broadcastJson(roomId, payload, null);
        disconnectUser(roomId, userId, new CloseStatus(4403, "Removed from coding room"));
    }

    @org.springframework.transaction.event.TransactionalEventListener(
        phase = org.springframework.transaction.event.TransactionPhase.AFTER_COMMIT,
        fallbackExecution = true
    )
    public void onUserSessionsRevoked(com.devsync.auth.event.UserSessionsRevokedEvent event) {
        if (event == null || event.userId() == null) return;
        for (Set<WebSocketSession> sessions : roomSessions.values()) {
            for (WebSocketSession session : sessions) {
                if (event.userId().equals(session.getAttributes().get(ATTR_USER_ID))) {
                    closeSilently(session, CloseStatus.POLICY_VIOLATION.withReason("Session revoked"));
                }
            }
        }
    }

    public void disconnectUser(UUID roomId, UUID userId, CloseStatus status) {
        Set<WebSocketSession> sessions = roomSessions.get(roomId);
        if (sessions == null) return;
        for (WebSocketSession session : sessions) {
            if (userId.equals(session.getAttributes().get(ATTR_USER_ID))) {
                closeSilently(session, status);
            }
        }
    }

    public void notifyRoomClosedAndDisconnectAll(UUID roomId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "ROOM_CLOSED");
        payload.put("roomId", roomId);
        broadcastJson(roomId, payload, null);

        Set<WebSocketSession> sessions = roomSessions.remove(roomId);
        if (sessions == null) return;
        for (WebSocketSession session : sessions) {
            closeSilently(session, new CloseStatus(4404, "Coding room closed"));
        }
    }

    private void broadcastPresence(UUID roomId, UUID userId, boolean online) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "PRESENCE_UPDATE");
        payload.put("roomId", roomId);
        payload.put("userId", userId);
        payload.put("online", online);
        payload.put("onlineUserIds", getOnlineUserIds(roomId));
        broadcastJson(roomId, payload, null);
    }

    public void broadcastToRoom(UUID roomId, Object payload, WebSocketSession exclude) {
        broadcastJson(roomId, payload, exclude);
    }

    public void sendToUser(UUID roomId, UUID userId, Object payload) {
        Set<WebSocketSession> sessions = roomSessions.get(roomId);
        if (sessions == null || sessions.isEmpty() || userId == null) return;

        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (IOException ex) {
            log.error("Failed serializing user-targeted room payload", ex);
            return;
        }

        TextMessage textMessage = new TextMessage(json);
        for (WebSocketSession session : sessions) {
            if (!session.isOpen()) continue;
            if (!userId.equals(session.getAttributes().get(ATTR_USER_ID))) continue;
            synchronized (session) {
                if (!session.isOpen()) continue;
                try {
                    session.sendMessage(textMessage);
                } catch (IOException | IllegalStateException ex) {
                    log.debug("Failed sending targeted message to session {}: {}", session.getId(), ex.getMessage());
                }
            }
        }
    }

    public void sendToSession(WebSocketSession session, Object payload) {
        if (session == null || !session.isOpen()) return;
        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (IOException ex) {
            log.error("Failed serializing session payload", ex);
            return;
        }
        TextMessage textMessage = new TextMessage(json);
        synchronized (session) {
            if (!session.isOpen()) return;
            try {
                session.sendMessage(textMessage);
            } catch (IOException | IllegalStateException ex) {
                log.debug("Failed sending message to session {}: {}", session.getId(), ex.getMessage());
            }
        }
    }

    private void broadcastJson(UUID roomId, Object payload, WebSocketSession exclude) {
        Set<WebSocketSession> sessions = roomSessions.get(roomId);
        if (sessions == null || sessions.isEmpty()) return;

        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (IOException ex) {
            log.error("Failed serializing room broadcast payload", ex);
            return;
        }

        TextMessage textMessage = new TextMessage(json);
        for (WebSocketSession session : sessions) {
            if (exclude != null && session.getId().equals(exclude.getId())) {
                continue;
            }
            if (!session.isOpen()) continue;
            synchronized (session) {
                if (!session.isOpen()) continue;
                try {
                    session.sendMessage(textMessage);
                } catch (IOException | IllegalStateException ex) {
                    log.debug("Failed sending room message to session {}: {}", session.getId(), ex.getMessage());
                }
            }
        }
    }

    private void closeSilently(WebSocketSession session, CloseStatus status) {
        try {
            if (session.isOpen()) {
                session.close(status);
            }
        } catch (IOException ex) {
            log.debug("Error closing room WebSocket session {}: {}", session.getId(), ex.getMessage());
        }
    }
}
