package com.devsync.execution.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record ExecutionRequest(
    UUID projectId,
    UUID fileId,

    @NotBlank(message = "Language is required")
    @Size(max = 30, message = "Language must not exceed 30 characters")
    String language,

    @NotBlank(message = "Source code must not be empty")
    String sourceCode,

    String stdin
) {}
