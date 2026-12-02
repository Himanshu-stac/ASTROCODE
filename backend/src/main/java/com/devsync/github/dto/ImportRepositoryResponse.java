package com.devsync.github.dto;

import com.devsync.project.dto.ProjectResponse;

public record ImportRepositoryResponse(
    ProjectResponse project,
    GitHubProjectLinkDto link,
    int importedFiles
) {}
