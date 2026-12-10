package com.devsync.room.websocket;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.auth.security.DevSyncUserDetailsService;
import com.devsync.auth.security.JwtService;
import com.devsync.room.model.CodingRoom;
import com.devsync.room.model.RoomMember;
import com.devsync.room.model.RoomStatus;
import com.devsync.room.repository.CodingRoomRepository;
import com.devsync.room.repository.RoomMemberRepository;
import com.devsync.room.service.RoomRealtimeService;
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
public class RoomHandshakeInterceptor implements HandshakeInterceptor {

    private final JwtService jwtService;
    private final DevSyncUserDetailsService userDetailsService;
    private final CodingRoomRepository roomRepository;
    private final RoomMemberRepository roomMemberRepository;
    private final com.devsync.email.service.EmailService emailService;

    public RoomHandshakeInterceptor(
        JwtService jwtService,
        DevSyncUserDetailsService userDetailsService,
        CodingRoomRepository roomRepository,
        RoomMemberRepository roomMemberRepository,
        com.devsync.email.service.EmailService emailService
    ) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.roomRepository = roomRepository;
        this.roomMemberRepository = roomMemberRepository;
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
        UUID roomId = extractRoomId(uri.getPath());
        if (roomId == null) {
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

        CodingRoom room = roomRepository.findById(roomId).orElse(null);
        if (room == null) {
            response.setStatusCode(HttpStatus.NOT_FOUND);
            return false;
        }
        if (room.getStatus() == RoomStatus.CLOSED) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }

        RoomMember membership = roomMemberRepository.findByRoomIdAndUserIdWithUser(roomId, userId).orElse(null);
        if (membership == null) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }

        attributes.put(RoomRealtimeService.ATTR_USER_ID, userDetails.getId());
        attributes.put(RoomRealtimeService.ATTR_USERNAME, userDetails.getUsername());
        attributes.put(RoomRealtimeService.ATTR_FULL_NAME, membership.getUser().getFullName());
        attributes.put(RoomRealtimeService.ATTR_ROOM_ID, roomId);
        attributes.put(RoomRealtimeService.ATTR_ROOM_ROLE, membership.getRole());
        return true;
    }

    @Override
    public void afterHandshake(
        ServerHttpRequest request,
        ServerHttpResponse response,
        WebSocketHandler wsHandler,
        Exception exception
    ) {
        // No-op
    }

    private static UUID extractRoomId(String path) {
        if (path == null) return null;
        String prefix = "/ws/rooms/";
        int idx = path.indexOf(prefix);
        if (idx < 0) return null;
        String raw = path.substring(idx + prefix.length());
        int slashIdx = raw.indexOf('/');
        if (slashIdx >= 0) {
            raw = raw.substring(0, slashIdx);
        }
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}
