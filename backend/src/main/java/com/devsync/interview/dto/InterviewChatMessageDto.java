package com.devsync.interview.dto;

import java.time.Instant;
import java.util.UUID;

public record InterviewChatMessageDto(
    UUID id,
    UUID sessionId,
    UUID senderId,
    String senderUsername,
    String senderName,
    String content,
    Instant createdAt
) {}
