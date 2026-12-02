package com.devsync.github.dto;

public record GitHubPushResponse(
    String commitSha,
    String shortSha,
    String branch,
    String message,
    String htmlUrl,
    int filesCommitted
) {}
