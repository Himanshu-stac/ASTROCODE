package com.devsync.ai.exception;

public class AiProviderUnavailableException extends RuntimeException {

    private final Integer retryAfterSeconds;
    private final boolean upstreamQuotaExceeded;

    public AiProviderUnavailableException(String message) {
        this(message, null, false);
    }

    public AiProviderUnavailableException(String message, Integer retryAfterSeconds, boolean upstreamQuotaExceeded) {
        super(message);
        this.retryAfterSeconds = retryAfterSeconds;
        this.upstreamQuotaExceeded = upstreamQuotaExceeded;
    }

    public Integer getRetryAfterSeconds() {
        return retryAfterSeconds;
    }

    public boolean isUpstreamQuotaExceeded() {
        return upstreamQuotaExceeded;
    }
}
