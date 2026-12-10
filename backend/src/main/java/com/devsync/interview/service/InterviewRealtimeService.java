package com.devsync.interview.service;

import com.devsync.common.config.AppProperties;
import com.devsync.interview.dto.InterviewChatMessageDto;
import com.devsync.interview.dto.InterviewParticipantDto;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.dto.InterviewTestCaseDto;
import com.devsync.interview.model.InterviewDifficulty;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewStatus;
import com.devsync.interview.model.TimerStatus;
import com.devsync.rtc.dto.CallParticipantDto;
import com.devsync.rtc.dto.IceServerConfigDto;
import com.devsync.rtc.dto.RtcConfigResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

@Service
public class InterviewRealtimeService {

    public static final String ATTR_SESSION_ID = "interviewSessionId";
    public static final String ATTR_USER_ID = "userId";
    public static final String ATTR_USERNAME = "username";
    public static final String ATTR_FULL_NAME = "fullName";
    public static final String ATTR_ROLE = "interviewRole";

    private static final Logger log = LoggerFactory.getLogger(InterviewRealtimeService.class);

    private final ObjectMapper objectMapper;
    private final AppProperties appProperties;
    private final ConcurrentHashMap<UUID, Set<WebSocketSession>> sessionsByInterview = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<UUID, ConcurrentHashMap<UUID, CallParticipantDto>> activeCalls =
        new ConcurrentHashMap<>();

    public InterviewRealtimeService(ObjectMapper objectMapper, AppProperties appProperties) {
        this.objectMapper = objectMapper;
        this.appProperties = appProperties;
    }

    public void joinSession(WebSocketSession wsSession) {
        UUID interviewId = (UUID) wsSession.getAttributes().get(ATTR_SESSION_ID);
        if (interviewId == null) return;
        sessionsByInterview.computeIfAbsent(interviewId, k -> ConcurrentHashMap.newKeySet()).add(wsSession);
        broadcastPresence(interviewId);
        sendCallSnapshotToSession(wsSession);
    }

    public void leaveSession(WebSocketSession wsSession) {
        UUID interviewId = (UUID) wsSession.getAttributes().get(ATTR_SESSION_ID);
        UUID userId = (UUID) wsSession.getAttributes().get(ATTR_USER_ID);
        if (interviewId == null) return;
        Set<WebSocketSession> set = sessionsByInterview.get(interviewId);
        if (set != null) {
            set.remove(wsSession);
            if (set.isEmpty()) {
                sessionsByInterview.remove(interviewId, set);
            }
        }
        if (userId != null && !hasAnotherOpenSession(interviewId, userId)) {
            handleCallLeave(interviewId, userId);
        }
        broadcastPresence(interviewId);
    }

    @org.springframework.transaction.event.TransactionalEventListener(
        phase = org.springframework.transaction.event.TransactionPhase.AFTER_COMMIT,
        fallbackExecution = true
    )
    public void onUserSessionsRevoked(com.devsync.auth.event.UserSessionsRevokedEvent event) {
        if (event == null || event.userId() == null) return;
        for (Set<WebSocketSession> sessions : sessionsByInterview.values()) {
            for (WebSocketSession session : sessions) {
                if (event.userId().equals(session.getAttributes().get(ATTR_USER_ID)) && session.isOpen()) {
                    try {
                        session.close(org.springframework.web.socket.CloseStatus.POLICY_VIOLATION.withReason("Session revoked"));
                    } catch (IOException ignored) {
                        // Best-effort disconnect on session revocation.
                    }
                }
            }
        }
    }

    public Set<UUID> getOnlineUserIds(UUID interviewId) {
        Set<WebSocketSession> set = sessionsByInterview.get(interviewId);
        if (set == null || set.isEmpty()) {
            return Collections.emptySet();
        }
        return set.stream()
            .filter(WebSocketSession::isOpen)
            .map(s -> (UUID) s.getAttributes().get(ATTR_USER_ID))
            .filter(id -> id != null)
            .collect(Collectors.toSet());
    }

    public RtcConfigResponse buildRtcConfig() {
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

    public List<CallParticipantDto> getCallParticipants(UUID interviewId) {
        ConcurrentHashMap<UUID, CallParticipantDto> peers = activeCalls.get(interviewId);
        if (peers == null || peers.isEmpty()) {
            return List.of();
        }
        return peers.values().stream()
            .sorted(Comparator.comparing(CallParticipantDto::joinedAt))
            .toList();
    }

    public void handleCallJoin(WebSocketSession session, JsonNode node) {
        UUID interviewId = (UUID) session.getAttributes().get(ATTR_SESSION_ID);
        UUID userId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        String username = (String) session.getAttributes().get(ATTR_USERNAME);
        String fullName = (String) session.getAttributes().get(ATTR_FULL_NAME);
        if (interviewId == null || userId == null) return;

        boolean audioEnabled = node.path("audioEnabled").asBoolean(true);
        boolean videoEnabled = node.path("videoEnabled").asBoolean(true);
        boolean screenSharing = node.path("screenSharing").asBoolean(false);

        ConcurrentHashMap<UUID, CallParticipantDto> peers =
            activeCalls.computeIfAbsent(interviewId, ignored -> new ConcurrentHashMap<>());
        CallParticipantDto participant = peers.compute(userId, (id, existing) -> new CallParticipantDto(
            userId,
            username,
            fullName != null ? fullName : username,
            audioEnabled,
            videoEnabled,
            screenSharing,
            existing != null ? existing.joinedAt() : Instant.now()
        ));

        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("type", "CALL_STATE");
        snapshot.put("roomId", interviewId);
        snapshot.put("participants", getCallParticipants(interviewId));
        sendToSession(session, snapshot);

        Map<String, Object> joinedPayload = new LinkedHashMap<>();
        joinedPayload.put("type", "CALL_PEER_JOINED");
        joinedPayload.put("roomId", interviewId);
        joinedPayload.put("participant", participant);
        joinedPayload.put("participants", getCallParticipants(interviewId));
        broadcastJson(interviewId, joinedPayload, session);
    }

    public void handleCallLeave(UUID interviewId, UUID userId) {
        ConcurrentHashMap<UUID, CallParticipantDto> peers = activeCalls.get(interviewId);
        if (peers == null) return;
        CallParticipantDto removed = peers.remove(userId);
        if (peers.isEmpty()) {
            activeCalls.remove(interviewId, peers);
        }
        if (removed == null) return;

        Map<String, Object> leftPayload = new LinkedHashMap<>();
        leftPayload.put("type", "CALL_PEER_LEFT");
        leftPayload.put("roomId", interviewId);
        leftPayload.put("userId", userId);
        leftPayload.put("participants", getCallParticipants(interviewId));
        broadcastJson(interviewId, leftPayload, null);
    }

    public void handleMediaState(WebSocketSession session, JsonNode node) {
        UUID interviewId = (UUID) session.getAttributes().get(ATTR_SESSION_ID);
        UUID userId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        if (interviewId == null || userId == null) return;

        ConcurrentHashMap<UUID, CallParticipantDto> peers = activeCalls.get(interviewId);
        if (peers == null) return;
        CallParticipantDto current = peers.get(userId);
        if (current == null) return;

        CallParticipantDto updated = new CallParticipantDto(
            current.userId(),
            current.username(),
            current.fullName(),
            node.has("audioEnabled") ? node.get("audioEnabled").asBoolean() : current.audioEnabled(),
            node.has("videoEnabled") ? node.get("videoEnabled").asBoolean() : current.videoEnabled(),
            node.has("screenSharing") ? node.get("screenSharing").asBoolean() : current.screenSharing(),
            current.joinedAt()
        );
        peers.put(userId, updated);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "CALL_MEDIA_STATE");
        payload.put("roomId", interviewId);
        payload.put("participant", updated);
        broadcastJson(interviewId, payload, null);
    }

    public void relayRtcSignal(WebSocketSession session, String signalType, JsonNode node) {
        UUID interviewId = (UUID) session.getAttributes().get(ATTR_SESSION_ID);
        UUID senderUserId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        String senderUsername = (String) session.getAttributes().get(ATTR_USERNAME);
        String senderFullName = (String) session.getAttributes().get(ATTR_FULL_NAME);
        if (interviewId == null || senderUserId == null) return;

        String targetRaw = node.path("targetUserId").asText("");
        if (targetRaw.isBlank()) return;
        UUID targetUserId;
        try {
            targetUserId = UUID.fromString(targetRaw.trim());
        } catch (IllegalArgumentException ex) {
            return;
        }
        if (targetUserId.equals(senderUserId)) return;

        Map<String, Object> relayPayload = new LinkedHashMap<>();
        relayPayload.put("type", signalType);
        relayPayload.put("roomId", interviewId);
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
        } else {
            return;
        }

        sendToUser(interviewId, targetUserId, relayPayload);
    }

    public void broadcastPresence(UUID interviewId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_PRESENCE");
        payload.put("sessionId", interviewId);
        payload.put("onlineUserIds", getOnlineUserIds(interviewId));
        broadcastJson(interviewId, payload, null);
    }

    public void broadcastTimerUpdate(
        UUID interviewId,
        TimerStatus timerStatus,
        int durationSeconds,
        int remainingSeconds,
        Instant timerStartedAt
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_TIMER_UPDATED");
        payload.put("sessionId", interviewId);
        payload.put("timerStatus", timerStatus);
        payload.put("durationSeconds", durationSeconds);
        payload.put("remainingSeconds", remainingSeconds);
        payload.put("timerStartedAt", timerStartedAt);
        broadcastJson(interviewId, payload, null);
    }

    public void broadcastProblemUpdate(
        UUID interviewId,
        String problemTitle,
        String problemDescription,
        String defaultLanguage
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_PROBLEM_UPDATED");
        payload.put("sessionId", interviewId);
        payload.put("problemTitle", problemTitle);
        payload.put("problemDescription", problemDescription);
        payload.put("defaultLanguage", defaultLanguage);
        broadcastJson(interviewId, payload, null);
    }

    public void broadcastLifecycleUpdate(
        UUID interviewId,
        InterviewStatus status,
        TimerStatus timerStatus,
        int durationSeconds,
        int remainingSeconds,
        Instant timerStartedAt,
        Instant scheduledAt,
        Instant endedAt,
        Instant cancelledAt,
        String cancelReason
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_LIFECYCLE_UPDATED");
        payload.put("sessionId", interviewId);
        payload.put("status", status);
        payload.put("timerStatus", timerStatus);
        payload.put("durationSeconds", durationSeconds);
        payload.put("remainingSeconds", remainingSeconds);
        payload.put("timerStartedAt", timerStartedAt);
        payload.put("scheduledAt", scheduledAt);
        payload.put("endedAt", endedAt);
        payload.put("cancelledAt", cancelledAt);
        payload.put("cancelReason", cancelReason);
        broadcastJson(interviewId, payload, null);
    }

    public void broadcastSettingsUpdate(
        UUID interviewId,
        boolean allowCandidateAi,
        int executionTimeLimitMs,
        int memoryLimitKb,
        List<String> allowedLanguages,
        InterviewDifficulty difficulty
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_SETTINGS_UPDATED");
        payload.put("sessionId", interviewId);
        payload.put("allowCandidateAi", allowCandidateAi);
        payload.put("executionTimeLimitMs", executionTimeLimitMs);
        payload.put("memoryLimitKb", memoryLimitKb);
        payload.put("allowedLanguages", allowedLanguages);
        payload.put("difficulty", difficulty);
        broadcastJson(interviewId, payload, null);
    }

    public void broadcastParticipantJoined(UUID interviewId, InterviewParticipantDto participant) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_PARTICIPANT_JOINED");
        payload.put("sessionId", interviewId);
        payload.put("participant", participant);
        broadcastJson(interviewId, payload, null);
    }

    public void broadcastSubmissionCreated(
        UUID interviewId,
        Function<InterviewRole, InterviewSubmissionDto> roleScopedSubmission
    ) {
        broadcastByRole(interviewId, role -> {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("type", "INTERVIEW_SUBMISSION_CREATED");
            payload.put("sessionId", interviewId);
            payload.put("submission", roleScopedSubmission.apply(role));
            return payload;
        });
    }

    public void broadcastTestCasesUpdated(
        UUID interviewId,
        Function<InterviewRole, List<InterviewTestCaseDto>> roleScopedTestCases
    ) {
        broadcastByRole(interviewId, role -> {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("type", "INTERVIEW_TEST_CASES_UPDATED");
            payload.put("sessionId", interviewId);
            payload.put("testCases", roleScopedTestCases.apply(role));
            return payload;
        });
    }

    public void broadcastChatMessage(UUID interviewId, InterviewChatMessageDto message) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_CHAT_MESSAGE");
        payload.put("sessionId", interviewId);
        payload.put("message", message);
        broadcastJson(interviewId, payload, null);
    }

    public void broadcastSessionEnded(UUID interviewId, Instant endedAt) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_ENDED");
        payload.put("sessionId", interviewId);
        payload.put("endedAt", endedAt);
        broadcastJson(interviewId, payload, null);
    }

    private void sendCallSnapshotToSession(WebSocketSession session) {
        UUID interviewId = (UUID) session.getAttributes().get(ATTR_SESSION_ID);
        if (interviewId == null) return;
        List<CallParticipantDto> participants = getCallParticipants(interviewId);
        if (participants.isEmpty()) return;

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "CALL_STATE");
        payload.put("roomId", interviewId);
        payload.put("participants", participants);
        sendToSession(session, payload);
    }

    private boolean hasAnotherOpenSession(UUID interviewId, UUID userId) {
        Set<WebSocketSession> set = sessionsByInterview.get(interviewId);
        if (set == null) return false;
        return set.stream().anyMatch(s -> s.isOpen() && userId.equals(s.getAttributes().get(ATTR_USER_ID)));
    }

    private void sendToUser(UUID interviewId, UUID targetUserId, Object payload) {
        Set<WebSocketSession> sessions = sessionsByInterview.get(interviewId);
        if (sessions == null || sessions.isEmpty()) return;
        for (WebSocketSession session : sessions) {
            if (session.isOpen() && targetUserId.equals(session.getAttributes().get(ATTR_USER_ID))) {
                sendToSession(session, payload);
            }
        }
    }

    private void broadcastByRole(UUID interviewId, Function<InterviewRole, Object> payloadForRole) {
        Set<WebSocketSession> sessions = sessionsByInterview.get(interviewId);
        if (sessions == null || sessions.isEmpty()) return;
        for (WebSocketSession session : sessions) {
            if (!session.isOpen()) continue;
            String roleRaw = (String) session.getAttributes().get(ATTR_ROLE);
            InterviewRole role = "INTERVIEWER".equalsIgnoreCase(roleRaw)
                ? InterviewRole.INTERVIEWER
                : InterviewRole.CANDIDATE;
            sendToSession(session, payloadForRole.apply(role));
        }
    }

    public void sendToSession(WebSocketSession session, Object payload) {
        if (session == null || !session.isOpen()) return;
        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (IOException ex) {
            log.error("Failed serializing interview WS payload", ex);
            return;
        }
        synchronized (session) {
            if (!session.isOpen()) return;
            try {
                session.sendMessage(new TextMessage(json));
            } catch (IOException | IllegalStateException ex) {
                log.debug("Failed sending interview WS message to {}: {}", session.getId(), ex.getMessage());
            }
        }
    }

    private void broadcastJson(UUID interviewId, Object payload, WebSocketSession exclude) {
        Set<WebSocketSession> sessions = sessionsByInterview.get(interviewId);
        if (sessions == null || sessions.isEmpty()) return;

        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (IOException ex) {
            log.error("Failed serializing interview WS payload", ex);
            return;
        }

        TextMessage message = new TextMessage(json);
        for (WebSocketSession session : sessions) {
            if (!session.isOpen() || (exclude != null && session.getId().equals(exclude.getId()))) continue;
            synchronized (session) {
                if (!session.isOpen()) continue;
                try {
                    session.sendMessage(message);
                } catch (IOException | IllegalStateException ex) {
                    log.debug("Failed sending interview WS message to {}: {}", session.getId(), ex.getMessage());
                }
            }
        }
    }
}
