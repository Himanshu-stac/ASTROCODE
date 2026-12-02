package com.devsync.github.dto;

public record GitHubFilePreviewDto(
    String path,
    String branch,
    String sha,
    long size,
    String content,
    String language
) {}
