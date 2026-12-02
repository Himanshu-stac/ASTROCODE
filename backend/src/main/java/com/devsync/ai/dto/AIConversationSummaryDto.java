package com.devsync.ai.dto;

import java.time.Instant;
import java.util.UUID;

public record AIConversationSummaryDto(
    UUID id,
    UUID projectId,
    String title,
    String provider,
    String model,
    Instant createdAt,
    Instant updatedAt
) {}
