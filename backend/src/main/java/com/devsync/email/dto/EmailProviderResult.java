package com.devsync.email.dto;

public record EmailProviderResult(
    boolean accepted,
    String providerMessageId,
    int httpStatus,
    boolean retryable,
    Integer retryAfterSeconds,
    String sanitizedError
) {
    public static EmailProviderResult accepted(String providerMessageId, int httpStatus) {
        return new EmailProviderResult(true, providerMessageId, httpStatus, false, null, null);
    }

    public static EmailProviderResult retryableFailure(int httpStatus, Integer retryAfterSeconds, String sanitizedError) {
        return new EmailProviderResult(false, null, httpStatus, true, retryAfterSeconds, sanitizedError);
    }

    public static EmailProviderResult permanentFailure(int httpStatus, String sanitizedError) {
        return new EmailProviderResult(false, null, httpStatus, false, null, sanitizedError);
    }
}
