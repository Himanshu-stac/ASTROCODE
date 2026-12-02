package com.devsync.ai.dto;

import java.util.UUID;

public record AIChatResponse(
    UUID conversationId,
    String title,
    AIMessageDto userMessage,
    AIMessageDto assistantMessage
) {}
