package com.devsync.project.dto;

import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import java.time.Instant;
import java.util.UUID;

public record ProjectMemberResponse(
    UUID id,
    UUID userId,
    String username,
    String email,
    String fullName,
    ProjectRole role,
    Instant joinedAt
) {
    public static ProjectMemberResponse from(ProjectMember member) {
        return new ProjectMemberResponse(
            member.getId(),
            member.getUser().getId(),
            member.getUser().getUsername(),
            member.getUser().getEmail(),
            member.getUser().getFullName(),
            member.getRole(),
            member.getJoinedAt()
        );
    }
}
