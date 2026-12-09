package com.devsync.interview.dto;

import java.util.UUID;

public record InterviewTestCaseResultDto(
    UUID testCaseId,
    String title,
    boolean hidden,
    boolean passed,
    String verdict,
    String input,
    String expectedOutput,
    String actualOutput,
    String stderr,
    Integer executionTimeMs,
    Integer memoryUsageKb
) {}
