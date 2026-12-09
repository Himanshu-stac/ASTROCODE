package com.devsync.interview.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record InterviewSubmissionDto(
    UUID id,
    UUID submittedById,
    String submittedByUsername,
    String submittedByName,
    String language,
    String fileName,
    String sourceCode,
    String stdin,
    String executionStatus,
    String stdout,
    String stderr,
    String compileOutput,
    String executionTime,
    Integer memoryUsageKb,
    int elapsedSeconds,
    Instant submittedAt,
    Integer passedTests,
    Integer totalTests,
    Integer executionTimeMs,
    List<InterviewTestCaseResultDto> testResults
) {}
