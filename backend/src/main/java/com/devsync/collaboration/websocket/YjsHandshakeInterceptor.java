package com.devsync.collaboration.websocket;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.auth.security.DevSyncUserDetailsService;
import com.devsync.auth.security.JwtService;
import com.devsync.collaboration.service.YjsDocumentService;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.service.ProjectAuthorizationService;
import com.devsync.room.model.CodingRoom;
import com.devsync.room.model.RoomMember;
import com.devsync.room.model.RoomRole;
import com.devsync.room.model.RoomStatus;
import com.devsync.room.repository.CodingRoomRepository;
import com.devsync.room.repository.RoomMemberRepository;
import io.jsonwebtoken.JwtException;
import java.net.URI;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class YjsHandshakeInterceptor implements HandshakeInterceptor {

    private final JwtService jwtService;
    private final DevSyncUserDetailsService userDetailsService;
    private final ProjectFileRepository projectFileRepository;
    private final ProjectAuthorizationService projectAuthorizationService;
    private final CodingRoomRepository codingRoomRepository;
    private final RoomMemberRepository roomMemberRepository;
    private final com.devsync.email.service.EmailService emailService;

    public YjsHandshakeInterceptor(
        JwtService jwtService,
        DevSyncUserDetailsService userDetailsService,
        ProjectFileRepository projectFileRepository,
        ProjectAuthorizationService projectAuthorizationService,
        CodingRoomRepository codingRoomRepository,
        RoomMemberRepository roomMemberRepository,
        com.devsync.email.service.EmailService emailService
    ) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.projectFileRepository = projectFileRepository;
        this.projectAuthorizationService = projectAuthorizationService;
        this.codingRoomRepository = codingRoomRepository;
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
        UUID fileId = extractFileId(uri.getPath());
        if (fileId == null) {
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

        ProjectFile file = projectFileRepository.findById(fileId).orElse(null);
        if (file == null || file.getNodeType() != FileNodeType.FILE) {
            response.setStatusCode(HttpStatus.NOT_FOUND);
            return false;
        }

        String roomIdParam = UriComponentsBuilder.fromUri(uri).build().getQueryParams().getFirst("roomId");
        ProjectRole effectiveRole;
        if (roomIdParam != null && !roomIdParam.isBlank()) {
            UUID roomId;
            try {
                roomId = UUID.fromString(roomIdParam.trim());
            } catch (IllegalArgumentException ex) {
                response.setStatusCode(HttpStatus.BAD_REQUEST);
                return false;
            }
            CodingRoom room = codingRoomRepository.findById(roomId).orElse(null);
            if (room == null) {
                response.setStatusCode(HttpStatus.NOT_FOUND);
                return false;
            }
            if (room.getStatus() != RoomStatus.ACTIVE || !room.getProject().getId().equals(file.getProject().getId())) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }
            RoomMember roomMember = roomMemberRepository.findByRoomIdAndUserId(roomId, userId).orElse(null);
            if (roomMember == null) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }
            effectiveRole = (roomMember.getRole() == RoomRole.OWNER || roomMember.getRole() == RoomRole.EDITOR)
                ? ProjectRole.EDITOR
                : ProjectRole.VIEWER;
            attributes.put(YjsDocumentService.ATTR_ROOM_ID, roomId);
        } else {
            ProjectMember membership;
            try {
                membership = projectAuthorizationService.requireMembership(file.getProject().getId(), userId);
            } catch (ResourceNotFoundException ex) {
                response.setStatusCode(HttpStatus.NOT_FOUND);
                return false;
            } catch (AccessDeniedException ex) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }
            effectiveRole = membership.getRole();
        }

        attributes.put(YjsDocumentService.ATTR_USER_ID, userDetails.getId());
        attributes.put(YjsDocumentService.ATTR_USERNAME, userDetails.getUsername());
        attributes.put(YjsDocumentService.ATTR_PROJECT_ID, file.getProject().getId());
        attributes.put(YjsDocumentService.ATTR_FILE_ID, file.getId());
        attributes.put(YjsDocumentService.ATTR_PROJECT_ROLE, effectiveRole);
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

    private static UUID extractFileId(String path) {
        if (path == null) return null;
        String prefix = "/ws/yjs/";
        int idx = path.indexOf(prefix);
        if (idx < 0) return null;
        String rawId = path.substring(idx + prefix.length());
        int slashIdx = rawId.indexOf('/');
        if (slashIdx >= 0) {
            rawId = rawId.substring(0, slashIdx);
        }
        try {
            return UUID.fromString(rawId);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}
