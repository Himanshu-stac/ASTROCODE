package com.devsync.github.dto;

public record GitHubTreeEntryDto(
    String path,
    String type,
    long size,
    String sha
) {}
