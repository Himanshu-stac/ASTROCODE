package com.devsync.notification.websocket;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.auth.security.DevSyncUserDetailsService;
import com.devsync.auth.security.JwtService;
import com.devsync.common.config.AppProperties;
import com.devsync.email.service.EmailService;
import com.devsync.notification.service.NotificationRealtimeService;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class NotificationHandshakeInterceptor implements HandshakeInterceptor {

    private final JwtService jwtService;
    private final DevSyncUserDetailsService userDetailsService;
    private final EmailService emailService;
    private final AppProperties appProperties;

    public NotificationHandshakeInterceptor(
        JwtService jwtService,
        DevSyncUserDetailsService userDetailsService,
        EmailService emailService,
        AppProperties appProperties
    ) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.emailService = emailService;
        this.appProperties = appProperties;
    }

    @Override
    public boolean beforeHandshake(
        ServerHttpRequest request,
        ServerHttpResponse response,
        WebSocketHandler wsHandler,
        Map<String, Object> attributes
    ) {
        if (!appProperties.getNotifications().isEnabled()) {
            response.setStatusCode(HttpStatus.SERVICE_UNAVAILABLE);
            return false;
        }

        String token = extractToken(request);
        if (!StringUtils.hasText(token)) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        try {
            Claims claims = jwtService.parseAndValidate(token);
            UUID userId = jwtService.extractUserId(claims);
            DevSyncUserDetails userDetails = userDetailsService.loadUserById(userId);
            if (!userDetails.isEnabled()) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }
            if (!jwtService.isTokenVersionCurrent(claims, userDetails.getTokenVersion())) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            if (emailService.isVerificationEnforced() && userDetails.requiresVerification()) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }

            attributes.put(NotificationRealtimeService.ATTR_USER_ID, userId);
            return true;
        } catch (JwtException | IllegalArgumentException ex) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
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

    private String extractToken(ServerHttpRequest request) {
        MultiValueMap<String, String> queryParams = UriComponentsBuilder.fromUri(request.getURI())
            .build()
            .getQueryParams();
        String queryToken = queryParams.getFirst("token");
        if (StringUtils.hasText(queryToken)) {
            return queryToken.trim();
        }
        String authHeader = request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        if (StringUtils.hasText(authHeader) && authHeader.startsWith("Bearer ")) {
            return authHeader.substring(7).trim();
        }
        return null;
    }
}
