package com.devsync.github.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ImportRepositoryRequest(
    @NotBlank(message = "Repository owner is required")
    String owner,
    @NotBlank(message = "Repository name is required")
    String repo,
    String branch,
    @Size(max = 120, message = "Project name must not exceed 120 characters")
    String projectName,
    @Size(max = 500, message = "Description must not exceed 500 characters")
    String description
) {}
