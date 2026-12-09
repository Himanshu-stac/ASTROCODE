package com.devsync.interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record InterviewTestCaseRequest(
    @NotBlank(message = "Test case title is required")
    @Size(max = 120)
    String title,
    String input,
    String expectedOutput,
    boolean hidden
) {}
