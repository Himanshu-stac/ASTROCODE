package com.devsync.project.dto;

import com.devsync.project.model.FileNodeType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record CreateFileRequest(
    @NotBlank(message = "Name is required")
    @Size(min = 1, max = 255, message = "Name must be between 1 and 255 characters")
    @Pattern(
        regexp = "^[^\\\\/:*?\"<>|]+$",
        message = "Name contains invalid path characters"
    )
    String name,

    @NotNull(message = "Node type is required")
    FileNodeType nodeType,

    UUID parentId,

    @Size(max = 30, message = "Language must not exceed 30 characters")
    String language,

    String content
) {}
