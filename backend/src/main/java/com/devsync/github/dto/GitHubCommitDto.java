package com.devsync.github.dto;

public record GitHubCommitDto(
    String sha,
    String shortSha,
    String message,
    String authorName,
    String authorLogin,
    String authoredAt,
    String htmlUrl
) {}
