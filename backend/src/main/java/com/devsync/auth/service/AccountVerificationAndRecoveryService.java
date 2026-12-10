package com.devsync.auth.service;

import com.devsync.auth.dto.AuthActionResponse;
import com.devsync.auth.dto.CorrectUnverifiedEmailRequest;
import com.devsync.auth.dto.ForgotPasswordRequest;
import com.devsync.auth.dto.ResendVerificationRequest;
import com.devsync.auth.dto.ResetPasswordRequest;
import com.devsync.auth.dto.VerificationPreviewResponse;
import com.devsync.auth.dto.VerificationStatusResponse;
import com.devsync.auth.dto.VerifyEmailRequest;
import com.devsync.auth.event.UserEmailVerifiedEvent;
import com.devsync.auth.event.UserSessionsRevokedEvent;
import com.devsync.auth.model.EmailVerificationToken;
import com.devsync.auth.model.PasswordResetToken;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.EmailVerificationTokenRepository;
import com.devsync.auth.repository.PasswordResetTokenRepository;
import com.devsync.auth.repository.RefreshTokenRepository;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ConflictException;
import com.devsync.common.exception.TooManyRequestsException;
import com.devsync.common.exception.UnauthorizedException;
import com.devsync.email.service.EmailService;
import com.devsync.email.service.EmailTemplateService;
import com.devsync.notification.model.NotificationType;
import com.devsync.notification.service.NotificationService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Deque;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class AccountVerificationAndRecoveryService {

    private static final Logger log = LoggerFactory.getLogger(AccountVerificationAndRecoveryService.class);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Pattern PASSWORD_COMPLEXITY = Pattern.compile("^(?=.*[A-Za-z])(?=.*\\d).{8,100}$");

    private final UserRepository userRepository;
    private final EmailVerificationTokenRepository verificationTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final AppProperties appProperties;
    private final EmailService emailService;
    private final EmailTemplateService templateService;
    private final NotificationService notificationService;
    private final ApplicationEventPublisher eventPublisher;

    private final ConcurrentHashMap<String, Instant> resendEmailCooldowns = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Instant> resetEmailCooldowns = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Deque<Instant>> ipRateBuckets = new ConcurrentHashMap<>();

    public AccountVerificationAndRecoveryService(
        UserRepository userRepository,
        EmailVerificationTokenRepository verificationTokenRepository,
        PasswordResetTokenRepository passwordResetTokenRepository,
        RefreshTokenRepository refreshTokenRepository,
        PasswordEncoder passwordEncoder,
        AppProperties appProperties,
        EmailService emailService,
        EmailTemplateService templateService,
        NotificationService notificationService,
        ApplicationEventPublisher eventPublisher
    ) {
        this.userRepository = userRepository;
        this.verificationTokenRepository = verificationTokenRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.appProperties = appProperties;
        this.emailService = emailService;
        this.templateService = templateService;
        this.notificationService = notificationService;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public void issueVerificationTokenAndQueueEmail(User user) {
        Instant now = Instant.now();
        verificationTokenRepository.revokeActiveByUserId(user.getId(), now);

        String rawToken = generateRawToken();
        String tokenHash = sha256Hex(rawToken);
        int expiryHours = Math.max(1, appProperties.getEmail().getVerificationExpiryHours());
        EmailVerificationToken token = new EmailVerificationToken(
            user,
            user.getEmail(),
            tokenHash,
            now.plus(expiryHours, ChronoUnit.HOURS)
        );
        verificationTokenRepository.save(token);

        resendEmailCooldowns.put("verify:" + sha256Hex(normalizeEmail(user.getEmail())), now);
        emailService.queueEmail(
            templateService.buildVerificationEmail(user.getEmail(), user.getFullName(), rawToken)
        );
    }

    @Transactional(readOnly = true)
    public VerificationPreviewResponse previewVerificationToken(String rawToken) {
        if (!StringUtils.hasText(rawToken) || rawToken.length() > 256) {
            return new VerificationPreviewResponse(false, false, false, null, null, "Invalid verification link.");
        }
        String tokenHash = sha256Hex(rawToken.trim());
        Optional<EmailVerificationToken> found = verificationTokenRepository.findByTokenHash(tokenHash);
        if (found.isEmpty()) {
            return new VerificationPreviewResponse(false, false, false, null, null, "Verification link was not found or is invalid.");
        }

        EmailVerificationToken token = found.get();
        if (token.getConsumedAt() != null) {
            return new VerificationPreviewResponse(
                false, false, true, maskEmail(token.getTargetEmail()), null,
                "This email address has already been verified using this link."
            );
        }
        if (token.getRevokedAt() != null) {
            return new VerificationPreviewResponse(
                false, false, false, maskEmail(token.getTargetEmail()), null,
                "A newer verification link was issued. Please use the latest email from ASTROCODE."
            );
        }
        if (token.getExpiresAt().isBefore(Instant.now())) {
            return new VerificationPreviewResponse(
                false, true, false, maskEmail(token.getTargetEmail()), null,
                "This verification link has expired. Request a new verification email to continue."
            );
        }

        User user = token.getUser();
        return new VerificationPreviewResponse(
            true,
            false,
            false,
            maskEmail(token.getTargetEmail()),
            user != null ? user.getUsername() : null,
            "Confirm your account credentials to finish verifying your email address."
        );
    }

    @Transactional
    public AuthActionResponse verifyEmail(VerifyEmailRequest request, String clientIp) {
        enforceIpRateLimit("verify-attempt:" + safeIp(clientIp), 20, Duration.ofMinutes(10));

        String rawToken = request.token() != null ? request.token().trim() : "";
        if (!StringUtils.hasText(rawToken)) {
            throw new BadRequestException("Verification token is required.");
        }

        String tokenHash = sha256Hex(rawToken);
        EmailVerificationToken token = verificationTokenRepository.findByTokenHashForUpdate(tokenHash)
            .orElseThrow(() -> new BadRequestException("Invalid or expired verification link."));

        Instant now = Instant.now();
        if (token.getConsumedAt() != null) {
            throw new BadRequestException("This verification link has already been used.");
        }
        if (token.getRevokedAt() != null) {
            throw new BadRequestException("This verification link is no longer active. Please use the latest link.");
        }
        if (token.getExpiresAt().isBefore(now)) {
            throw new BadRequestException("This verification link has expired. Please request a new verification email.");
        }

        User user = token.getUser();
        if (!token.getTargetEmail().equalsIgnoreCase(user.getEmail())) {
            throw new BadRequestException("This verification link does not match your current account email.");
        }

        boolean passwordUpdated = false;
        if (StringUtils.hasText(request.newPassword())) {
            String candidatePassword = request.newPassword();
            if (!PASSWORD_COMPLEXITY.matcher(candidatePassword).matches()) {
                throw new BadRequestException(
                    "New password must be 8-100 characters long and include at least one letter and one number."
                );
            }
            user.setPasswordHash(passwordEncoder.encode(candidatePassword));
            user.setPasswordChangedAt(now);
            user.incrementTokenVersion();
            refreshTokenRepository.revokeAllActiveByUserId(user.getId());
            passwordUpdated = true;
        } else if (StringUtils.hasText(request.password())) {
            if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
                throw new BadRequestException(
                    "Password did not match. Enter your registration password or set a new password to verify ownership."
                );
            }
        } else {
            throw new BadRequestException(
                "Please confirm your password or set a new password to verify account ownership."
            );
        }

        token.setConsumedAt(now);
        verificationTokenRepository.save(token);
        verificationTokenRepository.revokeActiveByUserId(user.getId(), now);

        boolean firstVerification = !user.isEmailVerified();
        user.setEmailVerified(true);
        if (user.getEmailVerifiedAt() == null) {
            user.setEmailVerifiedAt(now);
        }
        userRepository.save(user);

        if (passwordUpdated) {
            eventPublisher.publishEvent(new UserSessionsRevokedEvent(user.getId(), "Credentials updated during verification"));
        }

        if (firstVerification) {
            emailService.queueEmail(
                templateService.buildWelcomeEmail(user.getEmail(), user.getFullName())
            );
            notificationService.createNotification(
                user.getId(),
                NotificationType.EMAIL_VERIFIED,
                "Email verified",
                "Your email address " + maskEmail(user.getEmail()) + " is verified and your ASTROCODE account is active.",
                null,
                null
            );
            eventPublisher.publishEvent(new UserEmailVerifiedEvent(user.getId(), user.getEmail()));
        }

        return new AuthActionResponse(
            true,
            "Your email address has been verified. You can now sign in to ASTROCODE.",
            maskEmail(user.getEmail()),
            0L
        );
    }

    @Transactional
    public AuthActionResponse resendVerification(ResendVerificationRequest request, String clientIp) {
        enforceIpRateLimit("resend-ip:" + safeIp(clientIp), 12, Duration.ofMinutes(15));
        String normalizedEmail = normalizeEmail(request.email());
        String key = "verify:" + sha256Hex(normalizedEmail);
        int cooldownSeconds = Math.max(10, appProperties.getEmail().getVerificationResendCooldownSeconds());
        enforceCooldown(resendEmailCooldowns, key, cooldownSeconds,
            "Please wait before requesting another verification email.");

        Optional<User> userOpt = userRepository.findByEmailIgnoreCase(normalizedEmail);
        if (userOpt.isPresent()) {
            User user = userOpt.get();
            if (user.isEnabled() && !user.isEmailVerified()) {
                Optional<EmailVerificationToken> latest =
                    verificationTokenRepository.findTopByUserIdOrderByCreatedAtDesc(user.getId());
                if (latest.isPresent()) {
                    long elapsed = Duration.between(latest.get().getCreatedAt(), Instant.now()).getSeconds();
                    if (elapsed < cooldownSeconds) {
                        long wait = cooldownSeconds - Math.max(0, elapsed);
                        throw new TooManyRequestsException(
                            "Please wait " + wait + " seconds before requesting another verification email.",
                            wait
                        );
                    }
                }
                issueVerificationTokenAndQueueEmail(user);
            }
        }

        resendEmailCooldowns.put(key, Instant.now());
        return new AuthActionResponse(
            true,
            "If an unverified account exists for that email address, a new verification link has been sent.",
            maskEmail(normalizedEmail),
            cooldownSeconds
        );
    }

    @Transactional(readOnly = true)
    public VerificationStatusResponse getVerificationStatus(UUID authenticatedUserId) {
        boolean deliveryEnabled = emailService.isDeliveryOperational();
        boolean verificationEnforced = emailService.isVerificationEnforced();
        if (authenticatedUserId == null) {
            return new VerificationStatusResponse(
                false,
                appProperties.getEmail().isVerificationRequired(),
                verificationEnforced,
                deliveryEnabled,
                null,
                0L
            );
        }

        User user = userRepository.findById(authenticatedUserId).orElse(null);
        if (user == null) {
            return new VerificationStatusResponse(
                false,
                appProperties.getEmail().isVerificationRequired(),
                verificationEnforced,
                deliveryEnabled,
                null,
                0L
            );
        }

        long cooldownRemaining = 0L;
        if (!user.isEmailVerified()) {
            Optional<EmailVerificationToken> latest =
                verificationTokenRepository.findTopByUserIdOrderByCreatedAtDesc(user.getId());
            if (latest.isPresent()) {
                long cooldown = Math.max(10, appProperties.getEmail().getVerificationResendCooldownSeconds());
                long elapsed = Duration.between(latest.get().getCreatedAt(), Instant.now()).getSeconds();
                cooldownRemaining = Math.max(0L, cooldown - Math.max(0L, elapsed));
            }
        }

        return new VerificationStatusResponse(
            user.isEmailVerified(),
            user.isVerificationRequired(),
            verificationEnforced,
            deliveryEnabled,
            maskEmail(user.getEmail()),
            cooldownRemaining
        );
    }

    @Transactional
    public AuthActionResponse correctUnverifiedEmail(CorrectUnverifiedEmailRequest request, String clientIp) {
        enforceIpRateLimit("correct-email:" + safeIp(clientIp), 10, Duration.ofMinutes(15));

        String identifier = request.identifier().trim();
        User user = userRepository.findByEmailIgnoreCase(identifier)
            .or(() -> userRepository.findByUsernameIgnoreCase(identifier))
            .orElseThrow(() -> new UnauthorizedException("Invalid account credentials."));

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new UnauthorizedException("Invalid account credentials.");
        }
        if (user.isEmailVerified()) {
            throw new BadRequestException("Verified email addresses cannot be modified from this recovery form.");
        }

        String normalizedNewEmail = normalizeEmail(request.newEmail());
        if (normalizedNewEmail.equalsIgnoreCase(user.getEmail())) {
            issueVerificationTokenAndQueueEmail(user);
            return new AuthActionResponse(
                true,
                "A fresh verification link has been sent to your email address.",
                maskEmail(normalizedNewEmail),
                appProperties.getEmail().getVerificationResendCooldownSeconds()
            );
        }

        if (userRepository.existsByEmailIgnoreCase(normalizedNewEmail)) {
            throw new ConflictException("That email address is already associated with another account.");
        }

        user.setEmail(normalizedNewEmail);
        userRepository.save(user);
        issueVerificationTokenAndQueueEmail(user);

        return new AuthActionResponse(
            true,
            "Your email address was updated and a new verification link has been sent.",
            maskEmail(normalizedNewEmail),
            appProperties.getEmail().getVerificationResendCooldownSeconds()
        );
    }

    @Transactional
    public AuthActionResponse forgotPassword(ForgotPasswordRequest request, String clientIp) {
        enforceIpRateLimit("forgot-ip:" + safeIp(clientIp), 12, Duration.ofMinutes(15));

        String normalizedEmail = normalizeEmail(request.email());
        String key = "reset:" + sha256Hex(normalizedEmail);
        int cooldownSeconds = Math.max(10, appProperties.getEmail().getPasswordResetResendCooldownSeconds());
        enforceCooldown(resetEmailCooldowns, key, cooldownSeconds,
            "Please wait before requesting another password reset email.");

        Optional<User> userOpt = userRepository.findByEmailIgnoreCase(normalizedEmail);
        if (userOpt.isPresent()) {
            User user = userOpt.get();
            if (user.isEnabled()) {
                Optional<PasswordResetToken> latest =
                    passwordResetTokenRepository.findTopByUserIdOrderByCreatedAtDesc(user.getId());
                if (latest.isPresent()) {
                    long elapsed = Duration.between(latest.get().getCreatedAt(), Instant.now()).getSeconds();
                    if (elapsed < cooldownSeconds) {
                        long wait = cooldownSeconds - Math.max(0L, elapsed);
                        throw new TooManyRequestsException(
                            "Please wait " + wait + " seconds before requesting another password reset.",
                            wait
                        );
                    }
                }

                Instant now = Instant.now();
                passwordResetTokenRepository.revokeActiveByUserId(user.getId(), now);

                String rawToken = generateRawToken();
                String tokenHash = sha256Hex(rawToken);
                int expiryMinutes = Math.max(5, appProperties.getEmail().getPasswordResetExpiryMinutes());
                PasswordResetToken token = new PasswordResetToken(
                    user,
                    tokenHash,
                    now.plus(expiryMinutes, ChronoUnit.MINUTES)
                );
                passwordResetTokenRepository.save(token);

                emailService.queueEmail(
                    templateService.buildPasswordResetEmail(user.getEmail(), user.getFullName(), rawToken)
                );
            }
        }

        resetEmailCooldowns.put(key, Instant.now());
        return new AuthActionResponse(
            true,
            "If an account exists for that email address, password reset instructions have been sent.",
            maskEmail(normalizedEmail),
            cooldownSeconds
        );
    }

    @Transactional
    public AuthActionResponse resetPassword(ResetPasswordRequest request, String clientIp) {
        enforceIpRateLimit("reset-ip:" + safeIp(clientIp), 15, Duration.ofMinutes(15));

        if (!request.newPassword().equals(request.confirmPassword())) {
            throw new BadRequestException("Password confirmation does not match.");
        }

        String rawToken = request.token().trim();
        String tokenHash = sha256Hex(rawToken);
        PasswordResetToken token = passwordResetTokenRepository.findByTokenHashForUpdate(tokenHash)
            .orElseThrow(() -> new BadRequestException("Invalid or expired password reset link."));

        Instant now = Instant.now();
        if (token.getConsumedAt() != null) {
            throw new BadRequestException("This password reset link has already been used.");
        }
        if (token.getRevokedAt() != null) {
            throw new BadRequestException("This password reset link is no longer active. Please request a new one.");
        }
        if (token.getExpiresAt().isBefore(now)) {
            throw new BadRequestException("This password reset link has expired. Please request a new one.");
        }

        User user = token.getUser();
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setPasswordChangedAt(now);
        user.incrementTokenVersion();
        userRepository.save(user);

        token.setConsumedAt(now);
        passwordResetTokenRepository.save(token);
        passwordResetTokenRepository.revokeActiveByUserId(user.getId(), now);
        refreshTokenRepository.revokeAllActiveByUserId(user.getId());

        eventPublisher.publishEvent(new UserSessionsRevokedEvent(user.getId(), "Password changed"));

        emailService.queueEmail(
            templateService.buildPasswordChangedEmail(user.getEmail(), user.getFullName())
        );
        notificationService.createNotification(
            user.getId(),
            NotificationType.PASSWORD_CHANGED,
            "Password changed",
            "Your ASTROCODE password was changed. Existing active sessions have been signed out.",
            null,
            null
        );

        return new AuthActionResponse(
            true,
            "Your password has been updated. Please sign in with your new password.",
            maskEmail(user.getEmail()),
            0L
        );
    }

    public void enforceRegistrationRateLimit(String clientIp) {
        enforceIpRateLimit("register:" + safeIp(clientIp), 200, Duration.ofMinutes(15));
    }

    public String maskEmail(String email) {
        if (!StringUtils.hasText(email)) return null;
        int atIdx = email.indexOf('@');
        if (atIdx <= 0) return "***";
        String local = email.substring(0, atIdx);
        String domain = email.substring(atIdx);
        if (local.length() == 1) {
            return local.charAt(0) + "***" + domain;
        }
        return local.substring(0, Math.min(2, local.length())) + "***" + domain;
    }

    @Scheduled(cron = "0 15 3 * * *")
    @Transactional
    public void purgeExpiredTokensAndCooldowns() {
        Instant cutoff = Instant.now().minus(30, ChronoUnit.DAYS);
        verificationTokenRepository.findAll().stream()
            .filter(t -> t.getExpiresAt().isBefore(cutoff))
            .forEach(verificationTokenRepository::delete);
        passwordResetTokenRepository.findAll().stream()
            .filter(t -> t.getExpiresAt().isBefore(cutoff))
            .forEach(passwordResetTokenRepository::delete);
        Instant staleCooldown = Instant.now().minus(1, ChronoUnit.HOURS);
        resendEmailCooldowns.entrySet().removeIf(e -> e.getValue().isBefore(staleCooldown));
        resetEmailCooldowns.entrySet().removeIf(e -> e.getValue().isBefore(staleCooldown));
        log.debug("Completed scheduled purge of stale auth verification/reset caches");
    }

    private void enforceCooldown(ConcurrentHashMap<String, Instant> map, String key, int cooldownSeconds, String message) {
        Instant lastSent = map.get(key);
        if (lastSent != null) {
            long elapsed = Duration.between(lastSent, Instant.now()).getSeconds();
            if (elapsed < cooldownSeconds) {
                long remaining = Math.max(1L, cooldownSeconds - Math.max(0L, elapsed));
                throw new TooManyRequestsException(
                    message + " Try again in " + remaining + " seconds.",
                    remaining
                );
            }
        }
    }

    private void enforceIpRateLimit(String bucketKey, int maxRequests, Duration window) {
        if (ipRateBuckets.size() > 10_000) {
            ipRateBuckets.clear();
        }
        Deque<Instant> bucket = ipRateBuckets.computeIfAbsent(bucketKey, k -> new ConcurrentLinkedDeque<>());
        Instant cutoff = Instant.now().minus(window);
        synchronized (bucket) {
            while (!bucket.isEmpty() && bucket.peekFirst().isBefore(cutoff)) {
                bucket.pollFirst();
            }
            if (bucket.size() >= maxRequests) {
                Instant oldest = bucket.peekFirst();
                long retryAfter = oldest != null
                    ? Math.max(1L, Duration.between(Instant.now(), oldest.plus(window)).getSeconds())
                    : 60L;
                throw new TooManyRequestsException(
                    "Too many requests. Please try again in " + retryAfter + " seconds.",
                    retryAfter
                );
            }
            bucket.addLast(Instant.now());
        }
    }

    private String generateRawToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String sha256Hex(String raw) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", ex);
        }
    }

    private String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }

    private String safeIp(String clientIp) {
        return StringUtils.hasText(clientIp) ? clientIp.trim() : "unknown";
    }
}
