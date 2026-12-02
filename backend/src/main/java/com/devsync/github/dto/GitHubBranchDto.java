package com.devsync.github.dto;

public record GitHubBranchDto(
    String name,
    String commitSha,
    boolean isProtected
) {}
