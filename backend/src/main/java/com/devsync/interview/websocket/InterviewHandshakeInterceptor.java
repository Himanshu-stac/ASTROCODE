package com.devsync.interview.websocket;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.auth.security.DevSyncUserDetailsService;
import com.devsync.auth.security.JwtService;
import com.devsync.interview.model.InterviewParticipant;
import com.devsync.interview.repository.InterviewParticipantRepository;
import com.devsync.interview.repository.InterviewSessionRepository;
import com.devsync.interview.service.InterviewRealtimeService;
import io.jsonwebtoken.JwtException;
import java.net.URI;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class InterviewHandshakeInterceptor implements HandshakeInterceptor {

    private final JwtService jwtService;
    private final DevSyncUserDetailsService userDetailsService;
    private final InterviewSessionRepository sessionRepository;
    private final InterviewParticipantRepository participantRepository;
    private final com.devsync.email.service.EmailService emailService;

    public InterviewHandshakeInterceptor(
        JwtService jwtService,
        DevSyncUserDetailsService userDetailsService,
        InterviewSessionRepository sessionRepository,
        InterviewParticipantRepository participantRepository,
        com.devsync.email.service.EmailService emailService
    ) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.sessionRepository = sessionRepository;
        this.participantRepository = participantRepository;
        this.emailService = emailService;
    }

    @Override
    public boolean beforeHandshake(
        ServerHttpRequest request,
        ServerHttpResponse response,
        WebSocketHandler wsHandler,
        Map<String, Object> attributes
    ) {
        URI uri = request.getURI();
        UUID sessionId = extractSessionId(uri.getPath());
        if (sessionId == null) {
            response.setStatusCode(HttpStatus.BAD_REQUEST);
            return false;
        }

        String token = UriComponentsBuilder.fromUri(uri).build().getQueryParams().getFirst("token");
        if (token == null || token.isBlank()) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        io.jsonwebtoken.Claims claims;
        UUID userId;
        try {
            claims = jwtService.parseAndValidate(token);
            userId = jwtService.extractUserId(claims);
        } catch (JwtException | IllegalArgumentException ex) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        DevSyncUserDetails userDetails;
        try {
            userDetails = userDetailsService.loadUserById(userId);
        } catch (Exception ex) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        if (!userDetails.isEnabled() || !jwtService.isTokenVersionCurrent(claims, userDetails.getTokenVersion())) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
        if (emailService.isVerificationEnforced() && userDetails.requiresVerification()) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }

        if (!sessionRepository.existsById(sessionId)) {
            response.setStatusCode(HttpStatus.NOT_FOUND);
            return false;
        }

        InterviewParticipant participant = participantRepository
            .findBySessionIdAndUserIdWithUser(sessionId, userId)
            .orElse(null);
        if (participant == null) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }

        attributes.put(InterviewRealtimeService.ATTR_SESSION_ID, sessionId);
        attributes.put(InterviewRealtimeService.ATTR_USER_ID, userId);
        attributes.put(InterviewRealtimeService.ATTR_USERNAME, userDetails.getUsername());
        attributes.put(InterviewRealtimeService.ATTR_FULL_NAME, participant.getUser().getFullName());
        attributes.put(InterviewRealtimeService.ATTR_ROLE, participant.getRole().name());
        return true;
    }

    @Override
    public void afterHandshake(
        ServerHttpRequest request,
        ServerHttpResponse response,
        WebSocketHandler wsHandler,
        Exception exception
    ) {}

    private UUID extractSessionId(String path) {
        if (path == null) return null;
        String marker = "/ws/interviews/";
        int idx = path.indexOf(marker);
        if (idx < 0) return null;
        String raw = path.substring(idx + marker.length());
        int slash = raw.indexOf('/');
        if (slash >= 0) raw = raw.substring(0, slash);
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}
