package com.devsync.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.devsync.auth.dto.AuthActionResponse;
import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.CorrectUnverifiedEmailRequest;
import com.devsync.auth.dto.ForgotPasswordRequest;
import com.devsync.auth.dto.LoginRequest;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.auth.dto.ResendVerificationRequest;
import com.devsync.auth.dto.ResetPasswordRequest;
import com.devsync.auth.dto.VerificationPreviewResponse;
import com.devsync.auth.dto.VerificationStatusResponse;
import com.devsync.auth.dto.VerifyEmailRequest;
import com.devsync.auth.model.EmailVerificationToken;
import com.devsync.auth.model.PasswordResetToken;
import com.devsync.auth.model.Role;
import com.devsync.auth.model.RoleName;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.EmailVerificationTokenRepository;
import com.devsync.auth.repository.PasswordResetTokenRepository;
import com.devsync.auth.repository.RoleRepository;
import com.devsync.auth.repository.UserRepository;
import com.devsync.auth.security.JwtService;
import com.devsync.email.provider.MockEmailProvider;
import com.devsync.email.service.EmailService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
    "app.email.enabled=true",
    "app.email.provider=mock",
    "app.email.verification-required=true",
    "app.email.verification-resend-cooldown-seconds=10",
    "app.email.password-reset-resend-cooldown-seconds=10"
})
class AuthVerificationAndPasswordResetIntegrationTest {

    private static final Pattern TOKEN_PATTERN = Pattern.compile("token=([A-Za-z0-9_\\-%]+)");

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private MockEmailProvider mockEmailProvider;

    @Autowired
    private EmailService emailService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RoleRepository roleRepository;

    @Autowired
    private EmailVerificationTokenRepository verificationTokenRepository;

    @Autowired
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeEach
    void resetMockEmails() {
        mockEmailProvider.clear();
    }

    @Test
    void enforcesRegistrationVerificationBlocksUnverifiedAccessAndPreventsPreRegistrationAbuse() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String email = "verify_" + suffix + "@astrocode.test";
        String username = "vuser_" + suffix;

        // 1. Register creates unverified account without issuing access token
        ResponseEntity<AuthResponse> regRes = restTemplate.postForEntity(
            "/api/auth/register",
            new RegisterRequest(username, email, "Pass1234!", "Verify Tester"),
            AuthResponse.class
        );
        assertThat(regRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(regRes.getBody().accessToken()).isNull();
        assertThat(regRes.getBody().verificationRequired()).isTrue();
        assertThat(regRes.getBody().user().emailVerified()).isFalse();

        // 2. Token is stored only as hash, never plaintext; mock email contains link
        MockEmailProvider.SentEmailRecord emailSent = awaitEmail(email, "verify-email");
        String rawToken = extractTokenFromText(emailSent.textBody());
        User dbUser = userRepository.findByEmailIgnoreCase(email).orElseThrow();
        EmailVerificationToken storedToken = verificationTokenRepository.findTopByUserIdOrderByCreatedAtDesc(dbUser.getId()).orElseThrow();
        assertThat(storedToken.getTokenHash()).hasSize(64).isNotEqualTo(rawToken);

        // 3. Unverified user cannot log in or access protected REST/WebSocket
        ResponseEntity<JsonNode> unverifiedLogin = restTemplate.postForEntity(
            "/api/auth/login",
            new LoginRequest(email, "Pass1234!"),
            JsonNode.class
        );
        assertThat(unverifiedLogin.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(unverifiedLogin.getBody().path("code").asText()).isEqualTo("EMAIL_VERIFICATION_REQUIRED");

        String syntheticToken = jwtService.generateAccessToken(dbUser);
        HttpHeaders authHeaders = new HttpHeaders();
        authHeaders.setBearerAuth(syntheticToken);
        ResponseEntity<JsonNode> restBlocked = restTemplate.exchange(
            "/api/projects", HttpMethod.GET, new HttpEntity<>(authHeaders), JsonNode.class
        );
        assertThat(restBlocked.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        assertThatThrownBy(() -> wsClient.execute(
            new TextWebSocketHandler(),
            "ws://localhost:" + port + "/ws/notifications?token=" + syntheticToken
        ).get(5, TimeUnit.SECONDS)).isInstanceOf(Exception.class);

        // 4. GET preview does NOT consume token (link scanner protection)
        VerificationPreviewResponse preview = restTemplate.getForObject(
            "/api/auth/verify-email/preview?token=" + rawToken,
            VerificationPreviewResponse.class
        );
        assertThat(preview.valid()).isTrue();
        assertThat(userRepository.findById(dbUser.getId()).orElseThrow().isEmailVerified()).isFalse();

        // 5. POST verify without credentials is rejected; wrong password rejected
        ResponseEntity<JsonNode> noCreds = restTemplate.postForEntity(
            "/api/auth/verify-email",
            new VerifyEmailRequest(rawToken, null, null),
            JsonNode.class
        );
        assertThat(noCreds.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        ResponseEntity<JsonNode> wrongPass = restTemplate.postForEntity(
            "/api/auth/verify-email",
            new VerifyEmailRequest(rawToken, "WrongPass123", null),
            JsonNode.class
        );
        assertThat(wrongPass.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // 6. Concurrent verification attempts -> exactly 1 succeeds (with newPassword pre-registration takeover defense)
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch startGate = new CountDownLatch(1);
        List<Future<ResponseEntity<String>>> futures = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            futures.add(pool.submit(() -> {
                startGate.await();
                return restTemplate.postForEntity(
                    "/api/auth/verify-email",
                    new VerifyEmailRequest(rawToken, null, "OwnerNewPass123!"),
                    String.class
                );
            }));
        }
        startGate.countDown();
        int okCount = 0;
        int failCount = 0;
        for (Future<ResponseEntity<String>> f : futures) {
            if (f.get(10, TimeUnit.SECONDS).getStatusCode() == HttpStatus.OK) {
                okCount++;
            } else {
                failCount++;
            }
        }
        pool.shutdown();
        assertThat(okCount).isEqualTo(1);
        assertThat(failCount).isEqualTo(1);

        // 7. Token cannot be reused; old password invalid; new password logs in cleanly
        ResponseEntity<String> reuse = restTemplate.postForEntity(
            "/api/auth/verify-email",
            new VerifyEmailRequest(rawToken, null, "OwnerNewPass123!"),
            String.class
        );
        assertThat(reuse.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        ResponseEntity<JsonNode> oldPassLogin = restTemplate.postForEntity(
            "/api/auth/login",
            new LoginRequest(email, "Pass1234!"),
            JsonNode.class
        );
        assertThat(oldPassLogin.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        ResponseEntity<AuthResponse> loginOk = restTemplate.postForEntity(
            "/api/auth/login",
            new LoginRequest(email, "OwnerNewPass123!"),
            AuthResponse.class
        );
        assertThat(loginOk.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(loginOk.getBody().accessToken()).isNotBlank();
        assertThat(loginOk.getBody().user().emailVerified()).isTrue();

        // Welcome email queued after verification
        awaitEmail(email, "welcome");
    }

    @Test
    void resendCooldownGenericResponseUnverifiedEmailCorrectionAndLegacyRolloutWork() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String wrongEmail = "typo_" + suffix + "@astrocode.test";
        String correctedEmail = "real_" + suffix + "@astrocode.test";

        restTemplate.postForEntity(
            "/api/auth/register",
            new RegisterRequest("rc_" + suffix, wrongEmail, "Pass1234!", "Resend User"),
            AuthResponse.class
        );
        awaitEmail(wrongEmail, "verify-email");

        // Resend within cooldown returns 429; unknown email within cooldown also returns 429 (anti-enumeration)
        ResponseEntity<JsonNode> earlyResend = restTemplate.postForEntity(
            "/api/auth/resend-verification",
            new ResendVerificationRequest(wrongEmail),
            JsonNode.class
        );
        assertThat(earlyResend.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(earlyResend.getHeaders().getFirst("Retry-After")).isNotBlank();

        // Unknown email first call returns generic 200 (never reveals non-existence)
        ResponseEntity<AuthActionResponse> unknownResend = restTemplate.postForEntity(
            "/api/auth/resend-verification",
            new ResendVerificationRequest("nonexistent_" + suffix + "@astrocode.test"),
            AuthActionResponse.class
        );
        assertThat(unknownResend.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(unknownResend.getBody().success()).isTrue();

        // Unverified user can safely correct mistyped email with password proof
        mockEmailProvider.clear();
        ResponseEntity<AuthActionResponse> corrected = restTemplate.postForEntity(
            "/api/auth/correct-email",
            new CorrectUnverifiedEmailRequest("rc_" + suffix, "Pass1234!", correctedEmail),
            AuthActionResponse.class
        );
        assertThat(corrected.getStatusCode()).isEqualTo(HttpStatus.OK);
        MockEmailProvider.SentEmailRecord newLinkEmail = awaitEmail(correctedEmail, "verify-email");
        assertThat(newLinkEmail.to()).isEqualTo(correctedEmail);

        // Verification status when unauthenticated does not disclose any email
        VerificationStatusResponse anonStatus = restTemplate.getForObject(
            "/api/auth/verification-status",
            VerificationStatusResponse.class
        );
        assertThat(anonStatus.maskedEmail()).isNull();
        assertThat(anonStatus.verificationEnforced()).isTrue();

        // Legacy account rollout (verification_required=false, email_verified=false) is not locked out
        Role userRole = roleRepository.findByName(RoleName.USER).orElseThrow();
        User legacy = new User("legacy_" + suffix, "legacy_" + suffix + "@astrocode.test",
            passwordEncoder.encode("LegacyPass123"), "Legacy Dev");
        legacy.setEmailVerified(false);
        legacy.setVerificationRequired(false);
        legacy.addRole(userRole);
        userRepository.save(legacy);

        ResponseEntity<AuthResponse> legacyLogin = restTemplate.postForEntity(
            "/api/auth/login",
            new LoginRequest(legacy.getEmail(), "LegacyPass123"),
            AuthResponse.class
        );
        assertThat(legacyLogin.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(legacyLogin.getBody().user().emailVerified()).isFalse();
        assertThat(legacyLogin.getBody().user().verificationRequired()).isFalse();
    }

    @Test
    void passwordResetRevokesJwtRefreshTokensAndActiveWebSockets() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String email = "pwreset_" + suffix + "@astrocode.test";

        // Create already-verified user directly
        Role userRole = roleRepository.findByName(RoleName.USER).orElseThrow();
        User user = new User("pwr_" + suffix, email, passwordEncoder.encode("OldPass123!"), "Reset User");
        user.setEmailVerified(true);
        user.setEmailVerifiedAt(Instant.now());
        user.setVerificationRequired(true);
        user.addRole(userRole);
        user = userRepository.save(user);

        // Login and open notification WebSocket
        ResponseEntity<AuthResponse> loginRes = restTemplate.postForEntity(
            "/api/auth/login",
            new LoginRequest(email, "OldPass123!"),
            AuthResponse.class
        );
        assertThat(loginRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        String oldJwt = loginRes.getBody().accessToken();
        List<String> setCookies = loginRes.getHeaders().get(HttpHeaders.SET_COOKIE);
        String refreshCookieHeader = setCookies != null && !setCookies.isEmpty() ? setCookies.get(0).split(";", 2)[0] : "";

        CountDownLatch closedLatch = new CountDownLatch(1);
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        WebSocketSession wsSession = wsClient.execute(
            new TextWebSocketHandler() {
                @Override
                public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                    closedLatch.countDown();
                }
            },
            "ws://localhost:" + port + "/ws/notifications?token=" + oldJwt
        ).get(5, TimeUnit.SECONDS);
        assertThat(wsSession.isOpen()).isTrue();

        // Unknown email forgot-password returns generic 200
        ResponseEntity<AuthActionResponse> unknownForgot = restTemplate.postForEntity(
            "/api/auth/forgot-password",
            new ForgotPasswordRequest("nobody_" + suffix + "@astrocode.test"),
            AuthActionResponse.class
        );
        assertThat(unknownForgot.getStatusCode()).isEqualTo(HttpStatus.OK);

        // Real user forgot-password
        ResponseEntity<AuthActionResponse> realForgot = restTemplate.postForEntity(
            "/api/auth/forgot-password",
            new ForgotPasswordRequest(email),
            AuthActionResponse.class
        );
        assertThat(realForgot.getStatusCode()).isEqualTo(HttpStatus.OK);
        MockEmailProvider.SentEmailRecord resetMail = awaitEmail(email, "password-reset");
        String resetToken = extractTokenFromText(resetMail.textBody());

        // Mismatched confirmation fails
        ResponseEntity<JsonNode> mismatch = restTemplate.postForEntity(
            "/api/auth/reset-password",
            new ResetPasswordRequest(resetToken, "NewPass999!", "Different999!"),
            JsonNode.class
        );
        assertThat(mismatch.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Valid password reset succeeds
        ResponseEntity<AuthActionResponse> resetOk = restTemplate.postForEntity(
            "/api/auth/reset-password",
            new ResetPasswordRequest(resetToken, "NewPass999!", "NewPass999!"),
            AuthActionResponse.class
        );
        assertThat(resetOk.getStatusCode()).isEqualTo(HttpStatus.OK);

        // Active notification WebSocket was disconnected
        assertThat(closedLatch.await(5, TimeUnit.SECONDS)).isTrue();

        // Old JWT rejected; old refresh token rejected; old password rejected; reset token cannot be reused
        HttpHeaders oldAuth = new HttpHeaders();
        oldAuth.setBearerAuth(oldJwt);
        ResponseEntity<JsonNode> oldJwtBlocked = restTemplate.exchange(
            "/api/projects", HttpMethod.GET, new HttpEntity<>(oldAuth), JsonNode.class
        );
        assertThat(oldJwtBlocked.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        if (!refreshCookieHeader.isBlank()) {
            HttpHeaders cookieHeaders = new HttpHeaders();
            cookieHeaders.add(HttpHeaders.COOKIE, refreshCookieHeader);
            ResponseEntity<JsonNode> refreshBlocked = restTemplate.exchange(
                "/api/auth/refresh", HttpMethod.POST, new HttpEntity<>(cookieHeaders), JsonNode.class
            );
            assertThat(refreshBlocked.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }

        ResponseEntity<JsonNode> oldPassLogin = restTemplate.postForEntity(
            "/api/auth/login", new LoginRequest(email, "OldPass123!"), JsonNode.class
        );
        assertThat(oldPassLogin.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        ResponseEntity<AuthResponse> newPassLogin = restTemplate.postForEntity(
            "/api/auth/login", new LoginRequest(email, "NewPass999!"), AuthResponse.class
        );
        assertThat(newPassLogin.getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<JsonNode> reusedReset = restTemplate.postForEntity(
            "/api/auth/reset-password",
            new ResetPasswordRequest(resetToken, "AnotherPass1!", "AnotherPass1!"),
            JsonNode.class
        );
        assertThat(reusedReset.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    private MockEmailProvider.SentEmailRecord awaitEmail(String recipient, String templateIdentifier) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            emailService.processPendingOutbox();
            var match = mockEmailProvider.getSentEmails().stream()
                .filter(e -> e.to().equalsIgnoreCase(recipient)
                    && templateIdentifier.equals(e.templateIdentifier()))
                .findFirst();
            if (match.isPresent()) {
                return match.get();
            }
            Thread.sleep(50);
        }
        throw new AssertionError("Timed out waiting for mock email " + templateIdentifier + " to " + recipient);
    }

    private String extractTokenFromText(String text) {
        Matcher m = TOKEN_PATTERN.matcher(text);
        assertThat(m.find()).isTrue();
        return URLDecoder.decode(m.group(1), StandardCharsets.UTF_8);
    }
}
