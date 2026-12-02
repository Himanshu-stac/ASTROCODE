package com.devsync.github.dto;

import jakarta.validation.constraints.NotBlank;

public record SwitchBranchRequest(
    @NotBlank(message = "Branch name is required")
    String branch,
    boolean pullFiles
) {}
