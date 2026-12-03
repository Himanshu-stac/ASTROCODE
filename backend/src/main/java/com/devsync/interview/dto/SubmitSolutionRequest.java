package com.devsync.interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SubmitSolutionRequest(
    @NotBlank(message = "Language is required")
    @Size(max = 40)
    String language,

    @Size(max = 255)
    String fileName,

    @NotBlank(message = "Source code cannot be empty")
    String sourceCode,

    String stdin,
    String executionStatus,
    String stdout,
    String stderr,
    String compileOutput,
    String executionTime,
    Integer memoryUsageKb
) {}
