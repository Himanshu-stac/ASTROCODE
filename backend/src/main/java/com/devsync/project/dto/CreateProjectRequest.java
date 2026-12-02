package com.devsync.project.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateProjectRequest(
    @NotBlank(message = "Project name is required")
    @Size(min = 2, max = 120, message = "Project name must be between 2 and 120 characters")
    String name,

    @Size(max = 500, message = "Description must not exceed 500 characters")
    String description,

    @Size(max = 30, message = "Default language must not exceed 30 characters")
    String defaultLanguage
) {}
