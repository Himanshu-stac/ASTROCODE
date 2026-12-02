package com.devsync.ai.dto;

public record AIStatusDto(
    String provider,
    String model,
    boolean externalConfigured,
    int rateLimitPerMinute,
    int maxCodeBytes
) {}
