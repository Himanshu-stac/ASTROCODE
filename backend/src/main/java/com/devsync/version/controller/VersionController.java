package com.devsync.version.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.version.dto.CreateVersionRequest;
import com.devsync.version.dto.CreateVersionResponse;
import com.devsync.version.dto.RestoreVersionResponse;
import com.devsync.version.dto.VersionComparisonDto;
import com.devsync.version.dto.VersionSummaryDto;
import com.devsync.version.service.VersionService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class VersionController {

    private final VersionService versionService;

    public VersionController(VersionService versionService) {
        this.versionService = versionService;
    }

    @GetMapping("/projects/{projectId}/versions")
    public ResponseEntity<List<VersionSummaryDto>> listVersions(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(versionService.listVersions(projectId, principal.getId()));
    }

    @PostMapping("/projects/{projectId}/versions")
    public ResponseEntity<CreateVersionResponse> createVersion(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CreateVersionRequest request
    ) {
        CreateVersionResponse res = versionService.createSnapshot(projectId, principal.getId(), request);
        return ResponseEntity.status(res.created() ? HttpStatus.CREATED : HttpStatus.OK).body(res);
    }

    @GetMapping("/projects/{projectId}/versions/compare")
    public ResponseEntity<VersionComparisonDto> compareVersions(
        @PathVariable UUID projectId,
        @RequestParam UUID baseVersionId,
        @RequestParam(required = false) UUID targetVersionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(
            versionService.compareVersions(projectId, principal.getId(), baseVersionId, targetVersionId)
        );
    }

    @PostMapping("/projects/{projectId}/versions/{versionId}/restore")
    public ResponseEntity<RestoreVersionResponse> restoreVersion(
        @PathVariable UUID projectId,
        @PathVariable UUID versionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(versionService.restoreVersion(projectId, versionId, principal.getId()));
    }
}
