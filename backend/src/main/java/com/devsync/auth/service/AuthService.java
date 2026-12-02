package com.devsync.auth.service;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.LoginRequest;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.auth.dto.UserProfileResponse;
import com.devsync.auth.model.RefreshToken;
import com.devsync.auth.model.Role;
import com.devsync.auth.model.RoleName;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.RefreshTokenRepository;
import com.devsync.auth.repository.RoleRepository;
import com.devsync.auth.repository.UserRepository;
import com.devsync.auth.security.JwtService;
import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.ConflictException;
import com.devsync.common.exception.UnauthorizedException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AppProperties appProperties;

    public AuthService(
        UserRepository userRepository,
        RoleRepository roleRepository,
        RefreshTokenRepository refreshTokenRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService,
        AppProperties appProperties
    ) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.appProperties = appProperties;
    }

    public record AuthResult(AuthResponse response, String rawRefreshToken) {}

    @Transactional
    public AuthResult register(RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();
        String normalizedUsername = request.username().trim();

        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ConflictException("An account with this email already exists");
        }
        if (userRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
            throw new ConflictException("This username is already taken");
        }

        Role defaultRole = roleRepository.findByName(RoleName.USER)
            .orElseThrow(() -> new IllegalStateException("Default USER role is missing from database"));

        User user = new User(
            normalizedUsername,
            normalizedEmail,
            passwordEncoder.encode(request.password()),
            request.fullName().trim()
        );
        user.addRole(defaultRole);
        User saved = userRepository.save(user);

        return issueSession(saved);
    }

    @Transactional
    public AuthResult login(LoginRequest request) {
        String identifier = request.identifier().trim();
        User user = userRepository.findByEmailIgnoreCase(identifier)
            .or(() -> userRepository.findByUsernameIgnoreCase(identifier))
            .orElseThrow(() -> new UnauthorizedException("Invalid credentials"));

        if (!user.isEnabled()) {
            throw new UnauthorizedException("Account is disabled");
        }
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new UnauthorizedException("Invalid credentials");
        }

        return issueSession(user);
    }

    @Transactional(noRollbackFor = UnauthorizedException.class)
    public AuthResult refresh(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new UnauthorizedException("Refresh token is missing");
        }

        String tokenHash = sha256Hex(rawRefreshToken);
        RefreshToken stored = refreshTokenRepository.findByTokenHash(tokenHash)
            .orElseThrow(() -> new UnauthorizedException("Invalid refresh token"));

        if (stored.isRevoked()) {
            // Replay/reuse detection: revoke all active tokens for this user.
            log.warn("Refresh token reuse detected for user {}", stored.getUser().getId());
            refreshTokenRepository.revokeAllActiveByUserId(stored.getUser().getId());
            throw new UnauthorizedException("Refresh token has been revoked");
        }

        if (stored.getExpiresAt().isBefore(Instant.now())) {
            stored.setRevoked(true);
            refreshTokenRepository.save(stored);
            throw new UnauthorizedException("Refresh token has expired");
        }

        User user = stored.getUser();
        if (!user.isEnabled()) {
            throw new UnauthorizedException("Account is disabled");
        }

        String nextRawToken = generateOpaqueToken();
        String nextHash = sha256Hex(nextRawToken);

        stored.setRevoked(true);
        stored.setReplacedByTokenHash(nextHash);
        refreshTokenRepository.save(stored);

        saveRefreshToken(user, nextHash);

        String accessToken = jwtService.generateAccessToken(user);
        AuthResponse response = new AuthResponse(
            accessToken,
            "Bearer",
            jwtService.getAccessExpirationMs(),
            UserProfileResponse.from(user)
        );
        return new AuthResult(response, nextRawToken);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        String tokenHash = sha256Hex(rawRefreshToken);
        refreshTokenRepository.findByTokenHash(tokenHash).ifPresent(token -> {
            token.setRevoked(true);
            refreshTokenRepository.save(token);
        });
    }

    private AuthResult issueSession(User user) {
        String rawRefreshToken = generateOpaqueToken();
        saveRefreshToken(user, sha256Hex(rawRefreshToken));

        String accessToken = jwtService.generateAccessToken(user);
        AuthResponse response = new AuthResponse(
            accessToken,
            "Bearer",
            jwtService.getAccessExpirationMs(),
            UserProfileResponse.from(user)
        );
        return new AuthResult(response, rawRefreshToken);
    }

    private void saveRefreshToken(User user, String tokenHash) {
        Instant expiresAt = Instant.now().plusMillis(appProperties.getJwt().getRefreshExpirationMs());
        refreshTokenRepository.save(new RefreshToken(user, tokenHash, expiresAt));
    }

    private static String generateOpaqueToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", ex);
        }
    }
}
