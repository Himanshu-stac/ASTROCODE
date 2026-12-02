package com.devsync.execution.exception;

public class Judge0TimeoutException extends RuntimeException {
    public Judge0TimeoutException(String message, Throwable cause) {
        super(message, cause);
    }

    public Judge0TimeoutException(String message) {
        super(message);
    }
}
