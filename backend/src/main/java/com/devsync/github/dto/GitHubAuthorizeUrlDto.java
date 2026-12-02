package com.devsync.github.dto;

public record GitHubAuthorizeUrlDto(
    String authorizeUrl,
    String state
) {}
