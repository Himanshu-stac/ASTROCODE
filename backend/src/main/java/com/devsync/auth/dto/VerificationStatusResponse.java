package com.devsync.auth.dto;

public record VerificationStatusResponse(
    boolean emailVerified,
    boolean verificationRequired,
    boolean verificationEnforced,
    boolean emailDeliveryEnabled,
    String maskedEmail,
    long cooldownRemainingSeconds
) {}
