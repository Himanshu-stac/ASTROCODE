package com.devsync.project.dto;

import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectRole;
import java.time.Instant;
import java.util.UUID;

public record ProjectResponse(
    UUID id,
    String name,
    String description,
    String defaultLanguage,
    UUID ownerId,
    String ownerUsername,
    ProjectRole currentUserRole,
    long memberCount,
    long fileCount,
    Instant lastOpenedAt,
    Instant createdAt,
    Instant updatedAt
) {
    public static ProjectResponse from(
        Project project,
        ProjectRole currentUserRole,
        long memberCount,
        long fileCount
    ) {
        return new ProjectResponse(
            project.getId(),
            project.getName(),
            project.getDescription(),
            project.getDefaultLanguage(),
            project.getOwner().getId(),
            project.getOwner().getUsername(),
            currentUserRole,
            memberCount,
            fileCount,
            project.getLastOpenedAt(),
            project.getCreatedAt(),
            project.getUpdatedAt()
        );
    }
}
