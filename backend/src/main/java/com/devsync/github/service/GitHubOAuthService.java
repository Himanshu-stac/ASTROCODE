package com.devsync.github.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.github.client.GitHubApiClient;
import com.devsync.github.client.GitHubApiClient.GitHubOAuthToken;
import com.devsync.github.client.GitHubApiClient.GitHubUserProfile;
import com.devsync.github.dto.GitHubAuthorizeUrlDto;
import com.devsync.github.dto.GitHubStatusDto;
import com.devsync.github.exception.GitHubIntegrationException;
import com.devsync.github.model.GitHubConnection;
import com.devsync.github.model.GitHubConnectionStatus;
import com.devsync.github.repository.GitHubConnectionRepository;
import com.devsync.github.security.GitHubTokenCryptoService;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GitHubOAuthService {

    private record PendingOAuthState(UUID userId, Instant expiresAt) {}

    private final AppProperties appProperties;
    private final GitHubApiClient gitHubApiClient;
    private final GitHubConnectionRepository connectionRepository;
    private final UserRepository userRepository;
    private final GitHubTokenCryptoService cryptoService;
    private final SecureRandom secureRandom = new SecureRandom();
    private final ConcurrentHashMap<String, PendingOAuthState> pendingStates = new ConcurrentHashMap<>();

    public GitHubOAuthService(
        AppProperties appProperties,
        GitHubApiClient gitHubApiClient,
        GitHubConnectionRepository connectionRepository,
        UserRepository userRepository,
        GitHubTokenCryptoService cryptoService
    ) {
        this.appProperties = appProperties;
        this.gitHubApiClient = gitHubApiClient;
        this.connectionRepository = connectionRepository;
        this.userRepository = userRepository;
        this.cryptoService = cryptoService;
    }

    @Transactional(readOnly = true)
    public GitHubStatusDto getConnectionStatus(UUID userId) {
        boolean configured = gitHubApiClient.isOAuthConfigured();
        Optional<GitHubConnection> opt = connectionRepository.findByUserId(userId);
        if (opt.isEmpty()) {
            return new GitHubStatusDto(configured, false, "DISCONNECTED", null, null, null, null, null);
        }
        GitHubConnection conn = opt.get();
        boolean active = conn.getStatus() == GitHubConnectionStatus.CONNECTED;
        return new GitHubStatusDto(
            configured,
            active,
            conn.getStatus().name(),
            conn.getGithubUsername(),
            conn.getAvatarUrl(),
            conn.getProfileUrl(),
            conn.getTokenScopes(),
            conn.getConnectedAt()
        );
    }

    public GitHubAuthorizeUrlDto createAuthorizeUrl(UUID userId) {
        AppProperties.GitHub cfg = appProperties.getGithub();
        if (!gitHubApiClient.isOAuthConfigured()) {
            throw new GitHubIntegrationException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "GitHub OAuth is not configured on the backend (set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET)."
            );
        }

        cleanupExpiredStates();
        byte[] stateBytes = new byte[24];
        secureRandom.nextBytes(stateBytes);
        String state = Base64.getUrlEncoder().withoutPadding().encodeToString(stateBytes);
        pendingStates.put(state, new PendingOAuthState(userId, Instant.now().plusSeconds(600)));

        String oauthBase = cfg.getOauthBaseUrl().endsWith("/")
            ? cfg.getOauthBaseUrl().substring(0, cfg.getOauthBaseUrl().length() - 1)
            : cfg.getOauthBaseUrl();
        String authorizeUrl = oauthBase + "/login/oauth/authorize"
            + "?client_id=" + encode(cfg.getClientId().trim())
            + "&redirect_uri=" + encode(cfg.getRedirectUri().trim())
            + "&scope=" + encode(cfg.getScopes().trim())
            + "&state=" + encode(state);

        return new GitHubAuthorizeUrlDto(authorizeUrl, state);
    }

    @Transactional
    public GitHubStatusDto completeOAuthCallback(UUID userId, String code, String state) {
        PendingOAuthState pending = pendingStates.get(state);
        if (pending == null || pending.expiresAt().isBefore(Instant.now())) {
            pendingStates.remove(state);
            throw new BadRequestException("Invalid or expired GitHub OAuth state parameter");
        }
        if (!pending.userId().equals(userId) || !pendingStates.remove(state, pending)) {
            throw new BadRequestException("Invalid or expired GitHub OAuth state parameter");
        }

        GitHubOAuthToken token = gitHubApiClient.exchangeCodeForToken(
            code.trim(),
            appProperties.getGithub().getRedirectUri().trim()
        );
        GitHubUserProfile profile = gitHubApiClient.getAuthenticatedUser(token.accessToken());

        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        GitHubConnection conn = connectionRepository.findByUserId(userId)
            .orElseGet(GitHubConnection::new);
        conn.setUser(user);
        conn.setGithubUserId(profile.id());
        conn.setGithubUsername(profile.login());
        conn.setAvatarUrl(profile.avatarUrl());
        conn.setProfileUrl(profile.htmlUrl());
        conn.setTokenScopes(token.scope());
        conn.setEncryptedAccessToken(cryptoService.encrypt(token.accessToken()));
        conn.setStatus(GitHubConnectionStatus.CONNECTED);
        conn = connectionRepository.save(conn);

        return new GitHubStatusDto(
            gitHubApiClient.isOAuthConfigured(),
            true,
            conn.getStatus().name(),
            conn.getGithubUsername(),
            conn.getAvatarUrl(),
            conn.getProfileUrl(),
            conn.getTokenScopes(),
            conn.getConnectedAt()
        );
    }

    @Transactional
    public void disconnect(UUID userId) {
        connectionRepository.deleteByUserId(userId);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markRevoked(UUID userId) {
        connectionRepository.findByUserId(userId).ifPresent(conn -> {
            conn.setStatus(GitHubConnectionStatus.REVOKED);
            connectionRepository.save(conn);
        });
    }

    @Transactional(readOnly = true)
    public String requireDecryptedToken(UUID userId) {
        GitHubConnection conn = connectionRepository.findByUserId(userId)
            .orElseThrow(() -> new GitHubIntegrationException(
                HttpStatus.PRECONDITION_REQUIRED,
                "GitHub account is not connected. Connect your GitHub account in Settings first."
            ));
        if (conn.getStatus() == GitHubConnectionStatus.REVOKED) {
            throw new GitHubIntegrationException(
                HttpStatus.UNAUTHORIZED,
                "GitHub access token has expired or been revoked. Reconnect your GitHub account."
            );
        }
        return cryptoService.decrypt(conn.getEncryptedAccessToken());
    }

    private void cleanupExpiredStates() {
        Instant now = Instant.now();
        pendingStates.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
    }

    private String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
