package com.devsync.project.dto;

import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.ProjectFile;
import java.time.Instant;
import java.util.UUID;

public record ProjectFileResponse(
    UUID id,
    UUID projectId,
    UUID parentId,
    String name,
    FileNodeType nodeType,
    String language,
    String content,
    Instant createdAt,
    Instant updatedAt
) {
    public static ProjectFileResponse from(ProjectFile file) {
        return new ProjectFileResponse(
            file.getId(),
            file.getProject().getId(),
            file.getParent() != null ? file.getParent().getId() : null,
            file.getName(),
            file.getNodeType(),
            file.getLanguage(),
            file.getContent(),
            file.getCreatedAt(),
            file.getUpdatedAt()
        );
    }
}
