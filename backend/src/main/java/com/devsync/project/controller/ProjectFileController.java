package com.devsync.project.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.project.dto.CreateFileRequest;
import com.devsync.project.dto.ProjectFileResponse;
import com.devsync.project.dto.UpdateFileRequest;
import com.devsync.project.service.ProjectFileService;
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
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ProjectFileController {

    private final ProjectFileService projectFileService;

    public ProjectFileController(ProjectFileService projectFileService) {
        this.projectFileService = projectFileService;
    }

    @GetMapping("/projects/{projectId}/files")
    public ResponseEntity<List<ProjectFileResponse>> listFiles(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(projectFileService.listFiles(projectId, principal.getId()));
    }

    @PostMapping("/projects/{projectId}/files")
    public ResponseEntity<ProjectFileResponse> createFile(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CreateFileRequest request
    ) {
        ProjectFileResponse created = projectFileService.createFile(projectId, principal.getId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/files/{fileId}")
    public ResponseEntity<ProjectFileResponse> getFile(
        @PathVariable UUID fileId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(projectFileService.getFile(fileId, principal.getId()));
    }

    @PutMapping("/files/{fileId}")
    public ResponseEntity<ProjectFileResponse> updateFile(
        @PathVariable UUID fileId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody UpdateFileRequest request
    ) {
        return ResponseEntity.ok(projectFileService.updateFile(fileId, principal.getId(), request));
    }

    @DeleteMapping("/files/{fileId}")
    public ResponseEntity<Void> deleteFile(
        @PathVariable UUID fileId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        projectFileService.deleteFile(fileId, principal.getId());
        return ResponseEntity.noContent().build();
    }
}
