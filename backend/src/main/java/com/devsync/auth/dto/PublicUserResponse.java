package com.devsync.auth.dto;

import com.devsync.auth.model.User;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PublicUserResponse(
    UUID id,
    String username,
    String fullName,
    String bio,
    String avatarUrl,
    List<String> roles,
    Instant createdAt
) {
    public static PublicUserResponse from(User user) {
        List<String> roleNames = user.getRoles().stream()
            .map(role -> role.getName().name())
            .sorted()
            .toList();
        return new PublicUserResponse(
            user.getId(),
            user.getUsername(),
            user.getFullName(),
            user.getBio(),
            user.getAvatarUrl(),
            roleNames,
            user.getCreatedAt()
        );
    }
}
