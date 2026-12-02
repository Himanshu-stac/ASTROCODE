package com.devsync.ai.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AIConversationDetailDto(
    UUID id,
    UUID projectId,
    String title,
    String provider,
    String model,
    Instant createdAt,
    Instant updatedAt,
    List<AIMessageDto> messages
) {}
