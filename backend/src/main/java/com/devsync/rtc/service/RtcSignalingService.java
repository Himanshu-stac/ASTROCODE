package com.devsync.rtc.service;

import com.devsync.common.config.AppProperties;
import com.devsync.room.event.RoomAccessRevokedEvent;
import com.devsync.room.event.RoomClosedEvent;
import com.devsync.room.model.RoomMember;
import com.devsync.room.model.RoomStatus;
import com.devsync.room.repository.RoomMemberRepository;
import com.devsync.room.service.RoomRealtimeService;
import com.devsync.room.service.RoomService;
import com.devsync.rtc.dto.CallParticipantDto;
import com.devsync.rtc.dto.IceServerConfigDto;
import com.devsync.rtc.dto.RtcConfigResponse;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.socket.WebSocketSession;

@Service
public class RtcSignalingService {

    private static final Logger log = LoggerFactory.getLogger(RtcSignalingService.class);

    private final AppProperties appProperties;
    private final RoomService roomService;
    private final RoomMemberRepository roomMemberRepository;
    private final RoomRealtimeService realtimeService;
    private final ConcurrentHashMap<UUID, ConcurrentHashMap<UUID, CallParticipantDto>> activeCalls =
        new ConcurrentHashMap<>();

    public RtcSignalingService(
        AppProperties appProperties,
        RoomService roomService,
        RoomMemberRepository roomMemberRepository,
        RoomRealtimeService realtimeService
    ) {
        this.appProperties = appProperties;
        this.roomService = roomService;
        this.roomMemberRepository = roomMemberRepository;
        this.realtimeService = realtimeService;
    }

    @Transactional(readOnly = true)
    public RtcConfigResponse getRtcConfig(UUID roomId, UUID userId) {
        roomService.requireRoomMembership(roomId, userId);

        AppProperties.WebRtc cfg = appProperties.getWebrtc();
        List<IceServerConfigDto> iceServers = new ArrayList<>();

        List<String> stunList = Arrays.stream((cfg.getStunUrls() != null ? cfg.getStunUrls() : "").split(","))
            .map(String::trim)
            .filter(s -> !s.isEmpty())
            .toList();
        if (!stunList.isEmpty()) {
            iceServers.add(new IceServerConfigDto(stunList, null, null));
        }

        if (cfg.getTurnUrl() != null && !cfg.getTurnUrl().isBlank()) {
            List<String> turnUrls = Arrays.stream(cfg.getTurnUrl().split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
            if (!turnUrls.isEmpty()) {
                String username = cfg.getTurnUsername() != null && !cfg.getTurnUsername().isBlank()
                    ? cfg.getTurnUsername().trim()
                    : null;
                String credential = cfg.getTurnCredential() != null && !cfg.getTurnCredential().isBlank()
                    ? cfg.getTurnCredential().trim()
                    : null;
                iceServers.add(new IceServerConfigDto(turnUrls, username, credential));
            }
        }

        String mode = cfg.getMode() != null && !cfg.getMode().isBlank() ? cfg.getMode().trim() : "mesh";
        boolean sfuConfigured = cfg.getLivekitUrl() != null && !cfg.getLivekitUrl().isBlank();
        return new RtcConfigResponse(
            mode,
            Math.max(2, cfg.getMaxMeshParticipants()),
            sfuConfigured,
            sfuConfigured ? cfg.getLivekitUrl().trim() : null,
            iceServers
        );
    }

    @Transactional(readOnly = true)
    public List<CallParticipantDto> getCallParticipants(UUID roomId, UUID userId) {
        roomService.requireRoomMembership(roomId, userId);
        return listSortedParticipants(roomId);
    }

    public void sendCallSnapshotToSession(WebSocketSession session) {
        UUID roomId = (UUID) session.getAttributes().get(RoomRealtimeService.ATTR_ROOM_ID);
        if (roomId == null) return;
        List<CallParticipantDto> participants = listSortedParticipants(roomId);
        if (participants.isEmpty()) return;

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "CALL_STATE");
        payload.put("roomId", roomId);
        payload.put("participants", participants);
        realtimeService.sendToSession(session, payload);
    }

    @Transactional(readOnly = true)
    public void handleCallJoin(
        WebSocketSession session,
        UUID roomId,
        UUID userId,
        String username,
        String fullName,
        JsonNode node
    ) {
        RoomMember membership = roomService.requireRoomMembership(roomId, userId);
        if (membership.getRoom().getStatus() != RoomStatus.ACTIVE) {
            return;
        }

        boolean audioEnabled = node.path("audioEnabled").asBoolean(true);
        boolean videoEnabled = node.path("videoEnabled").asBoolean(true);
        boolean screenSharing = node.path("screenSharing").asBoolean(false);

        ConcurrentHashMap<UUID, CallParticipantDto> callPeers =
            activeCalls.computeIfAbsent(roomId, ignored -> new ConcurrentHashMap<>());

        CallParticipantDto participant = callPeers.compute(userId, (id, existing) -> new CallParticipantDto(
            userId,
            username,
            fullName != null ? fullName : username,
            audioEnabled,
            videoEnabled,
            screenSharing,
            existing != null ? existing.joinedAt() : Instant.now()
        ));

        // Send full call snapshot directly to joining peer so they initiate offers to existing peers
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("type", "CALL_STATE");
        snapshot.put("roomId", roomId);
        snapshot.put("participants", listSortedParticipants(roomId));
        realtimeService.sendToSession(session, snapshot);

        // Notify other connected room members that peer joined / is in call
        Map<String, Object> joinedPayload = new LinkedHashMap<>();
        joinedPayload.put("type", "CALL_PEER_JOINED");
        joinedPayload.put("roomId", roomId);
        joinedPayload.put("participant", participant);
        joinedPayload.put("participants", listSortedParticipants(roomId));
        realtimeService.broadcastToRoom(roomId, joinedPayload, session);
    }

    public void handleCallLeave(UUID roomId, UUID userId) {
        ConcurrentHashMap<UUID, CallParticipantDto> callPeers = activeCalls.get(roomId);
        if (callPeers == null) return;
        CallParticipantDto removed = callPeers.remove(userId);
        if (callPeers.isEmpty()) {
            activeCalls.remove(roomId, callPeers);
        }
        if (removed == null) return;

        Map<String, Object> leftPayload = new LinkedHashMap<>();
        leftPayload.put("type", "CALL_PEER_LEFT");
        leftPayload.put("roomId", roomId);
        leftPayload.put("userId", userId);
        leftPayload.put("participants", listSortedParticipants(roomId));
        realtimeService.broadcastToRoom(roomId, leftPayload, null);
    }

    @Transactional(readOnly = true)
    public void handleMediaState(UUID roomId, UUID userId, JsonNode node) {
        roomService.requireRoomMembership(roomId, userId);
        ConcurrentHashMap<UUID, CallParticipantDto> callPeers = activeCalls.get(roomId);
        if (callPeers == null) return;
        CallParticipantDto current = callPeers.get(userId);
        if (current == null) return;

        boolean audioEnabled = node.has("audioEnabled") ? node.get("audioEnabled").asBoolean() : current.audioEnabled();
        boolean videoEnabled = node.has("videoEnabled") ? node.get("videoEnabled").asBoolean() : current.videoEnabled();
        boolean screenSharing = node.has("screenSharing") ? node.get("screenSharing").asBoolean() : current.screenSharing();

        CallParticipantDto updated = new CallParticipantDto(
            current.userId(),
            current.username(),
            current.fullName(),
            audioEnabled,
            videoEnabled,
            screenSharing,
            current.joinedAt()
        );
        callPeers.put(userId, updated);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "CALL_MEDIA_STATE");
        payload.put("roomId", roomId);
        payload.put("participant", updated);
        realtimeService.broadcastToRoom(roomId, payload, null);
    }

    @Transactional(readOnly = true)
    public void relaySignal(
        String signalType,
        UUID roomId,
        UUID senderUserId,
        String senderUsername,
        String senderFullName,
        JsonNode node
    ) {
        roomService.requireRoomMembership(roomId, senderUserId);

        String targetRaw = node.path("targetUserId").asText("");
        if (targetRaw.isBlank()) return;

        UUID targetUserId;
        try {
            targetUserId = UUID.fromString(targetRaw.trim());
        } catch (IllegalArgumentException ex) {
            return;
        }
        if (targetUserId.equals(senderUserId)) return;

        // Verify target user is ALSO an authorized member of this room before relaying SDP/ICE
        if (!roomMemberRepository.existsByRoomIdAndUserId(roomId, targetUserId)) {
            log.warn("Blocked unauthorized RTC signal {} targeting non-member {} in room {}", signalType, targetUserId, roomId);
            return;
        }

        Map<String, Object> relayPayload = new LinkedHashMap<>();
        relayPayload.put("type", signalType);
        relayPayload.put("roomId", roomId);
        relayPayload.put("fromUserId", senderUserId);
        relayPayload.put("fromUsername", senderUsername);
        relayPayload.put("fromFullName", senderFullName);

        if ("RTC_OFFER".equals(signalType) || "RTC_ANSWER".equals(signalType)) {
            JsonNode sdpNode = node.get("sdp");
            if (sdpNode == null || sdpNode.isNull()) return;
            relayPayload.put("sdp", sdpNode);
        } else if ("RTC_ICE_CANDIDATE".equals(signalType)) {
            JsonNode candNode = node.get("candidate");
            if (candNode == null || candNode.isNull()) return;
            relayPayload.put("candidate", candNode);
        }

        realtimeService.sendToUser(roomId, targetUserId, relayPayload);
    }

    public void handleSessionDisconnected(WebSocketSession session) {
        UUID roomId = (UUID) session.getAttributes().get(RoomRealtimeService.ATTR_ROOM_ID);
        UUID userId = (UUID) session.getAttributes().get(RoomRealtimeService.ATTR_USER_ID);
        if (roomId == null || userId == null) return;
        if (!realtimeService.isUserOnline(roomId, userId)) {
            handleCallLeave(roomId, userId);
        }
    }

    @EventListener
    public void onRoomAccessRevoked(RoomAccessRevokedEvent event) {
        if (!roomMemberRepository.existsByRoomIdAndUserId(event.roomId(), event.userId())) {
            handleCallLeave(event.roomId(), event.userId());
        }
    }

    @EventListener
    public void onRoomClosed(RoomClosedEvent event) {
        ConcurrentHashMap<UUID, CallParticipantDto> removed = activeCalls.remove(event.roomId());
        if (removed != null && !removed.isEmpty()) {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("type", "CALL_STATE");
            payload.put("roomId", event.roomId());
            payload.put("participants", List.of());
            realtimeService.broadcastToRoom(event.roomId(), payload, null);
        }
    }

    private List<CallParticipantDto> listSortedParticipants(UUID roomId) {
        ConcurrentHashMap<UUID, CallParticipantDto> peers = activeCalls.get(roomId);
        if (peers == null || peers.isEmpty()) {
            return List.of();
        }
        return peers.values().stream()
            .sorted(Comparator.comparing(CallParticipantDto::joinedAt))
            .toList();
    }
}
