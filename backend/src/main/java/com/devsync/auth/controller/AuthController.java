package com.devsync.auth.controller;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.LoginRequest;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.auth.service.AuthService;
import com.devsync.common.config.AppProperties;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final AppProperties appProperties;
    private final com.devsync.auth.service.AccountVerificationAndRecoveryService verificationService;

    public AuthController(
        AuthService authService,
        AppProperties appProperties,
        com.devsync.auth.service.AccountVerificationAndRecoveryService verificationService
    ) {
        this.authService = authService;
        this.appProperties = appProperties;
        this.verificationService = verificationService;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(
        @Valid @RequestBody RegisterRequest request,
        HttpServletRequest httpRequest
    ) {
        AuthService.AuthResult result = authService.register(request, extractClientIp(httpRequest));
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(HttpStatus.CREATED);
        if (result.rawRefreshToken() != null) {
            ResponseCookie cookie = buildRefreshCookie(result.rawRefreshToken(), true);
            builder.header(HttpHeaders.SET_COOKIE, cookie.toString());
        } else {
            ResponseCookie clearedCookie = buildRefreshCookie("", false);
            builder.header(HttpHeaders.SET_COOKIE, clearedCookie.toString());
        }
        return builder.body(result.response());
    }

    @org.springframework.web.bind.annotation.GetMapping("/verify-email/preview")
    public ResponseEntity<com.devsync.auth.dto.VerificationPreviewResponse> previewVerifyEmail(
        @org.springframework.web.bind.annotation.RequestParam String token
    ) {
        return ResponseEntity.ok(verificationService.previewVerificationToken(token));
    }

    @PostMapping("/verify-email")
    public ResponseEntity<com.devsync.auth.dto.AuthActionResponse> verifyEmail(
        @Valid @RequestBody com.devsync.auth.dto.VerifyEmailRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(verificationService.verifyEmail(request, extractClientIp(httpRequest)));
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<com.devsync.auth.dto.AuthActionResponse> resendVerification(
        @Valid @RequestBody com.devsync.auth.dto.ResendVerificationRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(verificationService.resendVerification(request, extractClientIp(httpRequest)));
    }

    @org.springframework.web.bind.annotation.GetMapping("/verification-status")
    public ResponseEntity<com.devsync.auth.dto.VerificationStatusResponse> verificationStatus(
        @org.springframework.security.core.annotation.AuthenticationPrincipal com.devsync.auth.security.DevSyncUserDetails userDetails
    ) {
        return ResponseEntity.ok(
            verificationService.getVerificationStatus(userDetails != null ? userDetails.getId() : null)
        );
    }

    @PostMapping("/correct-email")
    public ResponseEntity<com.devsync.auth.dto.AuthActionResponse> correctUnverifiedEmail(
        @Valid @RequestBody com.devsync.auth.dto.CorrectUnverifiedEmailRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(verificationService.correctUnverifiedEmail(request, extractClientIp(httpRequest)));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<com.devsync.auth.dto.AuthActionResponse> forgotPassword(
        @Valid @RequestBody com.devsync.auth.dto.ForgotPasswordRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(verificationService.forgotPassword(request, extractClientIp(httpRequest)));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<com.devsync.auth.dto.AuthActionResponse> resetPassword(
        @Valid @RequestBody com.devsync.auth.dto.ResetPasswordRequest request,
        HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(verificationService.resetPassword(request, extractClientIp(httpRequest)));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        AuthService.AuthResult result = authService.login(request);
        ResponseCookie cookie = buildRefreshCookie(result.rawRefreshToken(), true);
        return ResponseEntity.ok()
            .header(HttpHeaders.SET_COOKIE, cookie.toString())
            .body(result.response());
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(HttpServletRequest request) {
        String rawRefreshToken = extractRefreshCookie(request);
        AuthService.AuthResult result = authService.refresh(rawRefreshToken);
        ResponseCookie cookie = buildRefreshCookie(result.rawRefreshToken(), true);
        return ResponseEntity.ok()
            .header(HttpHeaders.SET_COOKIE, cookie.toString())
            .body(result.response());
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        String rawRefreshToken = extractRefreshCookie(request);
        authService.logout(rawRefreshToken);
        ResponseCookie clearedCookie = buildRefreshCookie("", false);
        return ResponseEntity.noContent()
            .header(HttpHeaders.SET_COOKIE, clearedCookie.toString())
            .build();
    }

    private ResponseCookie buildRefreshCookie(String value, boolean active) {
        Duration maxAge = active
            ? Duration.ofMillis(appProperties.getJwt().getRefreshExpirationMs())
            : Duration.ZERO;

        return ResponseCookie.from(appProperties.getJwt().getRefreshCookieName(), value)
            .httpOnly(true)
            .secure(appProperties.getJwt().isCookieSecure())
            .sameSite(appProperties.getJwt().getCookieSameSite())
            .path("/api/auth")
            .maxAge(maxAge)
            .build();
    }

    private String extractRefreshCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        String cookieName = appProperties.getJwt().getRefreshCookieName();
        for (Cookie cookie : cookies) {
            if (cookieName.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }

    private String extractClientIp(HttpServletRequest request) {
        if (request == null) {
            return "unknown";
        }
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (forwardedFor != null && !forwardedFor.isBlank()) {
            return forwardedFor.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return request.getRemoteAddr();
    }
}
