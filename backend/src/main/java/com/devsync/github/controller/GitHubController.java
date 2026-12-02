package com.devsync.github.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.github.dto.CommitPushRequest;
import com.devsync.github.dto.GitHubAuthorizeUrlDto;
import com.devsync.github.dto.GitHubBranchDto;
import com.devsync.github.dto.GitHubFilePreviewDto;
import com.devsync.github.dto.GitHubOAuthCallbackRequest;
import com.devsync.github.dto.GitHubProjectStateDto;
import com.devsync.github.dto.GitHubPushResponse;
import com.devsync.github.dto.GitHubRepoDto;
import com.devsync.github.dto.GitHubStatusDto;
import com.devsync.github.dto.GitHubTreeEntryDto;
import com.devsync.github.dto.ImportRepositoryRequest;
import com.devsync.github.dto.ImportRepositoryResponse;
import com.devsync.github.dto.SwitchBranchRequest;
import com.devsync.github.service.GitHubOAuthService;
import com.devsync.github.service.GitHubService;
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
@RequestMapping("/api/github")
public class GitHubController {

    private final GitHubOAuthService oAuthService;
    private final GitHubService gitHubService;

    public GitHubController(GitHubOAuthService oAuthService, GitHubService gitHubService) {
        this.oAuthService = oAuthService;
        this.gitHubService = gitHubService;
    }

    @GetMapping("/status")
    public ResponseEntity<GitHubStatusDto> status(@AuthenticationPrincipal DevSyncUserDetails principal) {
        return ResponseEntity.ok(oAuthService.getConnectionStatus(principal.getId()));
    }

    @GetMapping("/oauth/authorize-url")
    public ResponseEntity<GitHubAuthorizeUrlDto> authorizeUrl(@AuthenticationPrincipal DevSyncUserDetails principal) {
        return ResponseEntity.ok(oAuthService.createAuthorizeUrl(principal.getId()));
    }

    @PostMapping("/oauth/callback")
    public ResponseEntity<GitHubStatusDto> oauthCallback(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody GitHubOAuthCallbackRequest request
    ) {
        return ResponseEntity.ok(
            oAuthService.completeOAuthCallback(principal.getId(), request.code(), request.state())
        );
    }

    @DeleteMapping("/connection")
    public ResponseEntity<Void> disconnect(@AuthenticationPrincipal DevSyncUserDetails principal) {
        oAuthService.disconnect(principal.getId());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/repositories")
    public ResponseEntity<List<GitHubRepoDto>> listRepositories(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestParam(required = false) String query
    ) {
        return ResponseEntity.ok(gitHubService.listRepositories(principal.getId(), query));
    }

    @GetMapping("/repositories/{owner}/{repo}/branches")
    public ResponseEntity<List<GitHubBranchDto>> listBranches(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable String owner,
        @PathVariable String repo
    ) {
        return ResponseEntity.ok(gitHubService.listBranches(principal.getId(), owner, repo));
    }

    @GetMapping("/repositories/{owner}/{repo}/tree")
    public ResponseEntity<List<GitHubTreeEntryDto>> browseTree(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable String owner,
        @PathVariable String repo,
        @RequestParam(required = false) String branch
    ) {
        return ResponseEntity.ok(gitHubService.browseTree(principal.getId(), owner, repo, branch));
    }

    @GetMapping("/repositories/{owner}/{repo}/file")
    public ResponseEntity<GitHubFilePreviewDto> previewFile(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable String owner,
        @PathVariable String repo,
        @RequestParam String path,
        @RequestParam(required = false) String branch
    ) {
        return ResponseEntity.ok(gitHubService.previewFile(principal.getId(), owner, repo, path, branch));
    }

    @PostMapping("/repositories/import")
    public ResponseEntity<ImportRepositoryResponse> importRepository(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody ImportRepositoryRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(gitHubService.importRepository(principal.getId(), request));
    }

    @GetMapping("/projects/{projectId}")
    public ResponseEntity<GitHubProjectStateDto> projectState(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable UUID projectId
    ) {
        return ResponseEntity.ok(gitHubService.getProjectGitHubState(principal.getId(), projectId));
    }

    @PutMapping("/projects/{projectId}/branch")
    public ResponseEntity<GitHubProjectStateDto> switchBranch(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable UUID projectId,
        @Valid @RequestBody SwitchBranchRequest request
    ) {
        return ResponseEntity.ok(gitHubService.switchBranch(principal.getId(), projectId, request));
    }

    @PostMapping("/projects/{projectId}/push")
    public ResponseEntity<GitHubPushResponse> commitAndPush(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable UUID projectId,
        @Valid @RequestBody CommitPushRequest request
    ) {
        return ResponseEntity.ok(gitHubService.commitAndPush(principal.getId(), projectId, request));
    }
}
