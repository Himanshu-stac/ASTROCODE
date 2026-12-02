package com.devsync.project.service;

import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectMemberRepository;
import com.devsync.project.repository.ProjectRepository;
import com.devsync.room.model.RoomMember;
import com.devsync.room.model.RoomRole;
import com.devsync.room.model.RoomStatus;
import com.devsync.room.repository.RoomMemberRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

@Service
public class ProjectAuthorizationService {

    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final RoomMemberRepository roomMemberRepository;

    public ProjectAuthorizationService(
        ProjectRepository projectRepository,
        ProjectMemberRepository projectMemberRepository,
        RoomMemberRepository roomMemberRepository
    ) {
        this.projectRepository = projectRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.roomMemberRepository = roomMemberRepository;
    }

    public ProjectMember requireMembership(UUID projectId, UUID userId) {
        if (!projectRepository.existsById(projectId)) {
            throw new ResourceNotFoundException("Project not found");
        }
        Optional<ProjectMember> directMember = projectMemberRepository.findByProjectIdAndUserId(projectId, userId);
        if (directMember.isPresent()) {
            return directMember.get();
        }
        List<RoomMember> activeRoomMemberships = roomMemberRepository.findAllByProjectIdAndRoomStatusAndUserId(
            projectId,
            RoomStatus.ACTIVE,
            userId
        );
        if (activeRoomMemberships.isEmpty()) {
            throw new AccessDeniedException("You do not have access to this project");
        }
        boolean canEdit = activeRoomMemberships.stream()
            .anyMatch(rm -> rm.getRole() == RoomRole.OWNER || rm.getRole() == RoomRole.EDITOR);
        RoomMember primary = activeRoomMemberships.get(0);
        return new ProjectMember(
            primary.getRoom().getProject(),
            primary.getUser(),
            canEdit ? ProjectRole.EDITOR : ProjectRole.VIEWER
        );
    }

    public ProjectMember requireEditorOrOwner(UUID projectId, UUID userId) {
        ProjectMember member = requireMembership(projectId, userId);
        if (member.getRole() == ProjectRole.VIEWER) {
            throw new AccessDeniedException("Viewers cannot modify project files");
        }
        return member;
    }

    public ProjectMember requireOwner(UUID projectId, UUID userId) {
        ProjectMember member = requireMembership(projectId, userId);
        if (member.getRole() != ProjectRole.OWNER) {
            throw new AccessDeniedException("Only the project owner can perform this action");
        }
        return member;
    }

    public Project loadProjectOrThrow(UUID projectId) {
        return projectRepository.findById(projectId)
            .orElseThrow(() -> new ResourceNotFoundException("Project not found"));
    }
}
