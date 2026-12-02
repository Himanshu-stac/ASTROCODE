package com.devsync.ai.dto;

import com.devsync.ai.model.AIActionType;
import com.devsync.ai.model.AIRole;
import java.time.Instant;
import java.util.UUID;

public record AIMessageDto(
    UUID id,
    AIRole role,
    AIActionType actionType,
    String content,
    String language,
    String fileName,
    String selectionSnippet,
    String provider,
    String model,
    Long latencyMs,
    Instant createdAt
) {}
