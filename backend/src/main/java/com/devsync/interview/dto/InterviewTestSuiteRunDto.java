package com.devsync.interview.dto;

import java.util.List;

public record InterviewTestSuiteRunDto(
    String verdict,
    int passedTests,
    int totalTests,
    Integer executionTimeMs,
    Integer memoryUsageKb,
    String compileOutput,
    String stderr,
    List<InterviewTestCaseResultDto> results
) {}
