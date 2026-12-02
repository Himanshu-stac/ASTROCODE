package com.devsync.project.dto;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record UpdateFileRequest(
    @Size(min = 1, max = 255, message = "Name must be between 1 and 255 characters")
    @Pattern(
        regexp = "^[^\\\\/:*?\"<>|]+$",
        message = "Name contains invalid path characters"
    )
    String name,

    String content,

    @Size(max = 30, message = "Language must not exceed 30 characters")
    String language,

    UUID parentId,

    Boolean moveToRoot
) {}
