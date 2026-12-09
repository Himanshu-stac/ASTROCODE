package com.devsync.interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record InterviewAiEvaluateRequest(
    @NotBlank(message = "AI evaluation action is required")
    String action,
    @Size(max = 32768) String sourceCode,
    @Size(max = 40) String language,
    @Size(max = 4000) String prompt,
    Boolean saveAsNote
) {}
