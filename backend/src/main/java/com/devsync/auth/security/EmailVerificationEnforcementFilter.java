package com.devsync.auth.security;

import com.devsync.email.service.EmailService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class EmailVerificationEnforcementFilter extends OncePerRequestFilter {

    private final ObjectProvider<EmailService> emailServiceProvider;
    private final ObjectMapper objectMapper;

    public EmailVerificationEnforcementFilter(ObjectProvider<EmailService> emailServiceProvider, ObjectMapper objectMapper) {
        this.emailServiceProvider = emailServiceProvider;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return path == null
            || path.startsWith("/api/auth/")
            || path.equals("/api/auth")
            || path.startsWith("/api/health")
            || path.startsWith("/api/dev/")
            || path.startsWith("/actuator/")
            || path.startsWith("/ws/");
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        EmailService emailService = emailServiceProvider.getIfAvailable();
        if (authentication != null
            && authentication.isAuthenticated()
            && authentication.getPrincipal() instanceof DevSyncUserDetails userDetails
            && emailService != null
            && emailService.isVerificationEnforced()
            && userDetails.requiresVerification()) {

            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("timestamp", Instant.now().toString());
            body.put("status", 403);
            body.put("error", "Forbidden");
            body.put("code", "EMAIL_VERIFICATION_REQUIRED");
            body.put("message", "Please verify your email address before using ASTROCODE.");
            body.put("path", request.getRequestURI());
            objectMapper.writeValue(response.getOutputStream(), body);
            return;
        }
        filterChain.doFilter(request, response);
    }
}
