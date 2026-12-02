package com.devsync.github.dto;

public record GitHubRepoDto(
    long id,
    String name,
    String fullName,
    String owner,
    String description,
    boolean isPrivate,
    String defaultBranch,
    String language,
    String htmlUrl,
    String updatedAt
) {}
