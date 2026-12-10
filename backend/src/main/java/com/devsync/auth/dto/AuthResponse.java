package com.devsync.auth.dto;

public record AuthResponse(
    String accessToken,
    String tokenType,
    long expiresIn,
    UserProfileResponse user,
    boolean verificationRequired,
    String maskedEmail,
    String message
) {
    public AuthResponse(String accessToken, String tokenType, long expiresIn, UserProfileResponse user) {
        this(accessToken, tokenType, expiresIn, user, false, null, null);
    }
}
