package com.devsync.interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record InterviewRunTestsRequest(
    @NotBlank(message = "Language is required")
    @Size(max = 40)
    String language,

    @NotBlank(message = "Source code cannot be empty")
    String sourceCode,

    Boolean publicOnly
) {}
