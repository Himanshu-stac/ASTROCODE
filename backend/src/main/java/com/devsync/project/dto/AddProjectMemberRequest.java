package com.devsync.project.dto;

import com.devsync.project.model.ProjectRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record AddProjectMemberRequest(
    @NotBlank(message = "Username or email is required")
    String identifier,

    @NotNull(message = "Role is required")
    ProjectRole role
) {}
