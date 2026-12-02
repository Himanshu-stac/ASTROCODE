package com.devsync.ai.dto;

import com.devsync.ai.model.AIActionType;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record AIChatRequest(
    UUID conversationId,
    UUID projectId,
    AIActionType actionType,
    @Size(max = 8192, message = "Prompt must not exceed 8192 characters")
    String prompt,
    @Size(max = 40)
    String language,
    @Size(max = 255)
    String fileName,
    String selectedCode,
    String fileContent,
    String compilationError
) {}
