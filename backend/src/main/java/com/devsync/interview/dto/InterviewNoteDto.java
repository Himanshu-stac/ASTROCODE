package com.devsync.interview.dto;

import java.time.Instant;
import java.util.UUID;

public record InterviewNoteDto(
    UUID id,
    UUID authorId,
    String authorUsername,
    String authorName,
    String category,
    String content,
    Instant createdAt,
    Instant updatedAt
) {}
