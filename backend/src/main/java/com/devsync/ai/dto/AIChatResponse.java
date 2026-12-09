package com.devsync.ai.dto;

import java.util.UUID;

public record AIChatResponse(
    UUID conversationId,
    String title,
    AIMessageDto userMessage,
    AIMessageDto assistantMessage,
    boolean fallbackUsed,
    int retryCount,
    Integer promptTokens,
    Integer completionTokens,
    Integer totalTokens,
    Integer userMinuteRemaining,
    Integer userDailyRemaining,
    Integer userDailyLimit
) {}
