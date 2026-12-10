package com.devsync.auth.dto;

public record AuthActionResponse(
    boolean success,
    String message,
    String maskedEmail,
    long cooldownSeconds
) {}
