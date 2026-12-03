package com.devsync.execution.exception;

public class ExecutionTimeoutException extends RuntimeException {
    public ExecutionTimeoutException(String message) {
        super(message);
    }

    public ExecutionTimeoutException(String message, Throwable cause) {
        super(message, cause);
    }
}
