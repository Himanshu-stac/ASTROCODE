package com.devsync.github.dto;

import java.time.Instant;
import java.util.UUID;

public record GitHubProjectLinkDto(
    UUID projectId,
    String repoFullName,
    String repoOwner,
    String repoName,
    String defaultBranch,
    String activeBranch,
    String lastCommitSha,
    Instant lastSyncedAt
) {}
