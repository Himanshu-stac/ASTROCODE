package com.devsync.github.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record CommitPushRequest(
    @NotBlank(message = "Commit message is required")
    @Size(max = 500, message = "Commit message must not exceed 500 characters")
    String message,
    String branch,
    List<UUID> fileIds
) {}
