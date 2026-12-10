package com.devsync.project.dto;

import com.devsync.project.model.ProjectRole;
import jakarta.validation.constraints.NotNull;

public record UpdateMemberRoleRequest(
    @NotNull(message = "Role is required")
    ProjectRole role
) {}
