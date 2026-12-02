package com.devsync.project.dto;

import java.util.List;

public record ProjectDetailResponse(
    ProjectResponse project,
    List<ProjectMemberResponse> members,
    List<ProjectFileResponse> files
) {}
