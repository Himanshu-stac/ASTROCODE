package com.devsync.execution.exception;

public class RateLimitExceededException extends RuntimeException {

    private final Integer retryAfterSeconds;

    public RateLimitExceededException(String message) {
        this(message, null);
    }

    public RateLimitExceededException(String message, Integer retryAfterSeconds) {
        super(message);
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public Integer getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
