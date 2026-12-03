package com.devsync.execution.exception;

public class ExecutionUnavailableException extends RuntimeException {
    public ExecutionUnavailableException(String message) {
        super(message);
    }

    public ExecutionUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
