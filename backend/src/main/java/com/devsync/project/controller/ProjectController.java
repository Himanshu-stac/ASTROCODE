package com.devsync.project.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectMemberResponse;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.project.dto.UpdateProjectRequest;
import com.devsync.project.service.ProjectService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private final ProjectService projectService;

    public ProjectController(ProjectService projectService) {
        this.projectService = projectService;
    }

    @PostMapping
    public ResponseEntity<ProjectResponse> createProject(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CreateProjectRequest request
    ) {
        ProjectResponse created = projectService.createProject(principal.getId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    public ResponseEntity<List<ProjectResponse>> listProjects(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestParam(required = false) String search
    ) {
        return ResponseEntity.ok(projectService.listProjects(principal.getId(), search));
    }

    @GetMapping("/{projectId}")
    public ResponseEntity<ProjectDetailResponse> getProjectDetail(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(projectService.getProjectDetail(projectId, principal.getId()));
    }

    @PutMapping("/{projectId}")
    public ResponseEntity<ProjectResponse> updateProject(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody UpdateProjectRequest request
    ) {
        return ResponseEntity.ok(projectService.updateProject(projectId, principal.getId(), request));
    }

    @DeleteMapping("/{projectId}")
    public ResponseEntity<Void> deleteProject(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        projectService.deleteProject(projectId, principal.getId());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{projectId}/members")
    public ResponseEntity<List<ProjectMemberResponse>> listMembers(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(projectService.listMembers(projectId, principal.getId()));
    }

    @org.springframework.web.bind.annotation.PatchMapping("/{projectId}/members/{memberId}/role")
    public ResponseEntity<ProjectMemberResponse> updateMemberRole(
        @PathVariable UUID projectId,
        @PathVariable UUID memberId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody com.devsync.project.dto.UpdateMemberRoleRequest request
    ) {
        return ResponseEntity.ok(
            projectService.updateMemberRole(projectId, memberId, principal.getId(), request)
        );
    }

    @DeleteMapping("/{projectId}/members/{memberId}")
    public ResponseEntity<Void> removeMember(
        @PathVariable UUID projectId,
        @PathVariable UUID memberId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        projectService.removeMember(projectId, memberId, principal.getId());
        return ResponseEntity.noContent().build();
    }
}
