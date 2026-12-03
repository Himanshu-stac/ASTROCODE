package com.devsync.execution.dto;

public record ExecutionProviderResult(
    String providerToken,
    Integer statusId,
    String statusDescription,
    String stdout,
    String stderr,
    String compileOutput,
    String executionTime,
    Integer memoryUsageKb,
    Integer exitCode,
    boolean timedOut
) {}
