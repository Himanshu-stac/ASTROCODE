package com.devsync.auth.dto;

import com.devsync.auth.model.User;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record UserProfileResponse(
    UUID id,
    String username,
    String email,
    String fullName,
    String bio,
    String avatarUrl,
    List<String> roles,
    Instant createdAt,
    Instant updatedAt,
    boolean emailVerified,
    boolean verificationRequired
) {
    public UserProfileResponse(
        UUID id,
        String username,
        String email,
        String fullName,
        String bio,
        String avatarUrl,
        List<String> roles,
        Instant createdAt,
        Instant updatedAt
    ) {
        this(id, username, email, fullName, bio, avatarUrl, roles, createdAt, updatedAt, false, false);
    }

    public static UserProfileResponse from(User user) {
        List<String> roleNames = user.getRoles().stream()
            .map(role -> role.getName().name())
            .sorted()
            .toList();
        return new UserProfileResponse(
            user.getId(),
            user.getUsername(),
            user.getEmail(),
            user.getFullName(),
            user.getBio(),
            user.getAvatarUrl(),
            roleNames,
            user.getCreatedAt(),
            user.getUpdatedAt(),
            user.isEmailVerified(),
            user.isVerificationRequired()
        );
    }
}
