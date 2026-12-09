package com.devsync.ai.dto;

import java.util.List;

public record AIStatusDto(
    String provider,
    String model,
    boolean externalConfigured,
    int rateLimitPerMinute,
    int maxCodeBytes,
    int maxPromptBytes,
    int maxContextBytes,
    int maxOutputTokens,
    List<String> fallbackModels,
    String circuitState,
    Integer userMinuteRemaining,
    Integer userDailyRemaining,
    Integer userDailyLimit,
    Integer globalDailyRemaining,
    Integer globalDailyLimit
) {}
