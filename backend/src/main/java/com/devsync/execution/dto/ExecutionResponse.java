package com.devsync.execution.dto;

import com.devsync.execution.model.ExecutionHistory;
import java.time.Instant;
import java.util.UUID;

public record ExecutionResponse(
    UUID id,
    UUID projectId,
    UUID fileId,
    String language,
    Integer statusId,
    String status,
    String stdout,
    String stderr,
    String compileOutput,
    String compileError,
    String executionTime,
    Integer memoryUsageKb,
    Integer memory,
    boolean timedOut,
    Instant createdAt
) {
    public static ExecutionResponse from(ExecutionHistory history) {
        return new ExecutionResponse(
            history.getId(),
            history.getProject() != null ? history.getProject().getId() : null,
            history.getFile() != null ? history.getFile().getId() : null,
            history.getLanguage(),
            history.getStatusId(),
            history.getStatusDescription(),
            history.getStdout(),
            history.getStderr(),
            history.getCompileOutput(),
            history.getCompileOutput(),
            history.getExecutionTime(),
            history.getMemoryUsageKb(),
            history.getMemoryUsageKb(),
            history.isTimedOut(),
            history.getCreatedAt()
        );
    }
}
