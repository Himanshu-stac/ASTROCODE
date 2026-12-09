package com.devsync.interview.dto;

import java.util.UUID;

public record InterviewAiAdvisorResponse(
    boolean advisory,
    String action,
    String provider,
    String model,
    String content,
    UUID savedNoteId,
    Long latencyMs,
    boolean fallbackUsed,
    Integer totalTokens
) {}
