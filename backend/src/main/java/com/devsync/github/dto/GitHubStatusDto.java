package com.devsync.github.dto;

import java.time.Instant;

public record GitHubStatusDto(
    boolean oauthConfigured,
    boolean connected,
    String status,
    String githubUsername,
    String avatarUrl,
    String profileUrl,
    String scopes,
    Instant connectedAt
) {}
