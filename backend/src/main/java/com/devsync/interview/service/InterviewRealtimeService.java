package com.devsync.interview.service;

import com.devsync.interview.dto.InterviewParticipantDto;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.model.TimerStatus;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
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
    private final ConcurrentHashMap<UUID, Set<WebSocketSession>> sessionsByInterview = new ConcurrentHashMap<>();

    public InterviewRealtimeService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public void joinSession(WebSocketSession wsSession) {
        UUID interviewId = (UUID) wsSession.getAttributes().get(ATTR_SESSION_ID);
        if (interviewId == null) return;
        sessionsByInterview.computeIfAbsent(interviewId, k -> ConcurrentHashMap.newKeySet()).add(wsSession);
        broadcastPresence(interviewId);
    }

    public void leaveSession(WebSocketSession wsSession) {
        UUID interviewId = (UUID) wsSession.getAttributes().get(ATTR_SESSION_ID);
        if (interviewId == null) return;
        Set<WebSocketSession> set = sessionsByInterview.get(interviewId);
        if (set != null) {
            set.remove(wsSession);
            if (set.isEmpty()) {
                sessionsByInterview.remove(interviewId, set);
            }
        }
        broadcastPresence(interviewId);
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

    public void broadcastPresence(UUID interviewId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_PRESENCE");
        payload.put("sessionId", interviewId);
        payload.put("onlineUserIds", getOnlineUserIds(interviewId));
        broadcastJson(interviewId, payload);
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
        broadcastJson(interviewId, payload);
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
        broadcastJson(interviewId, payload);
    }

    public void broadcastParticipantJoined(UUID interviewId, InterviewParticipantDto participant) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_PARTICIPANT_JOINED");
        payload.put("sessionId", interviewId);
        payload.put("participant", participant);
        broadcastJson(interviewId, payload);
    }

    public void broadcastSubmissionCreated(UUID interviewId, InterviewSubmissionDto submission) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_SUBMISSION_CREATED");
        payload.put("sessionId", interviewId);
        payload.put("submission", submission);
        broadcastJson(interviewId, payload);
    }

    public void broadcastSessionEnded(UUID interviewId, Instant endedAt) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "INTERVIEW_ENDED");
        payload.put("sessionId", interviewId);
        payload.put("endedAt", endedAt);
        broadcastJson(interviewId, payload);
    }

    private void broadcastJson(UUID interviewId, Object payload) {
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
            if (!session.isOpen()) continue;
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
