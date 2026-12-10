package com.devsync.auth.dto;

public record VerificationPreviewResponse(
    boolean valid,
    boolean expired,
    boolean alreadyUsed,
    String maskedEmail,
    String username,
    String message
) {}
