package com.devsync.github.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.github.client.GitHubApiClient;
import com.devsync.github.client.GitHubApiClient.GitHubTokenUnauthorizedException;
import com.devsync.github.dto.CommitPushRequest;
import com.devsync.github.dto.GitHubBranchDto;
import com.devsync.github.dto.GitHubCommitDto;
import com.devsync.github.dto.GitHubFilePreviewDto;
import com.devsync.github.dto.GitHubProjectLinkDto;
import com.devsync.github.dto.GitHubProjectStateDto;
import com.devsync.github.dto.GitHubPushResponse;
import com.devsync.github.dto.GitHubRepoDto;
import com.devsync.github.dto.GitHubTreeEntryDto;
import com.devsync.github.dto.ImportRepositoryRequest;
import com.devsync.github.dto.ImportRepositoryResponse;
import com.devsync.github.dto.SwitchBranchRequest;
import com.devsync.github.exception.GitHubIntegrationException;
import com.devsync.github.model.ProjectGitHubLink;
import com.devsync.github.repository.ProjectGitHubLinkRepository;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.repository.ProjectMemberRepository;
import com.devsync.project.repository.ProjectRepository;
import com.devsync.project.service.ProjectAuthorizationService;
import com.devsync.project.service.ProjectFileService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GitHubService {

    private static final Pattern SAFE_SEGMENT = Pattern.compile("^[A-Za-z0-9._-]+$");
    private static final Set<String> BINARY_EXTENSIONS = Set.of(
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".svgz",
        ".pdf", ".zip", ".tar", ".gz", ".7z", ".jar", ".war", ".class",
        ".exe", ".dll", ".so", ".dylib", ".bin", ".woff", ".woff2", ".ttf", ".eot",
        ".mp3", ".mp4", ".wav", ".mov", ".avi"
    );

    private final GitHubOAuthService oAuthService;
    private final GitHubApiClient gitHubApiClient;
    private final ProjectGitHubLinkRepository linkRepository;
    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository memberRepository;
    private final ProjectFileRepository fileRepository;
    private final ProjectAuthorizationService projectAuthService;
    private final UserRepository userRepository;
    private final AppProperties appProperties;

    public GitHubService(
        GitHubOAuthService oAuthService,
        GitHubApiClient gitHubApiClient,
        ProjectGitHubLinkRepository linkRepository,
        ProjectRepository projectRepository,
        ProjectMemberRepository memberRepository,
        ProjectFileRepository fileRepository,
        ProjectAuthorizationService projectAuthService,
        UserRepository userRepository,
        AppProperties appProperties
    ) {
        this.oAuthService = oAuthService;
        this.gitHubApiClient = gitHubApiClient;
        this.linkRepository = linkRepository;
        this.projectRepository = projectRepository;
        this.memberRepository = memberRepository;
        this.fileRepository = fileRepository;
        this.projectAuthService = projectAuthService;
        this.userRepository = userRepository;
        this.appProperties = appProperties;
    }

    public List<GitHubRepoDto> listRepositories(UUID userId, String query) {
        return withToken(userId, token -> gitHubApiClient.listUserRepositories(token, query));
    }

    public List<GitHubBranchDto> listBranches(UUID userId, String owner, String repo) {
        validateOwnerRepo(owner, repo);
        return withToken(userId, token -> gitHubApiClient.listBranches(token, owner.trim(), repo.trim()));
    }

    public List<GitHubTreeEntryDto> browseTree(UUID userId, String owner, String repo, String branch) {
        validateOwnerRepo(owner, repo);
        String targetBranch = requireTargetBranch(userId, owner.trim(), repo.trim(), branch);
        return withToken(userId, token -> gitHubApiClient.getRecursiveTree(token, owner.trim(), repo.trim(), targetBranch));
    }

    public GitHubFilePreviewDto previewFile(UUID userId, String owner, String repo, String path, String branch) {
        validateOwnerRepo(owner, repo);
        String cleanPath = validateFilePath(path);
        String targetBranch = requireTargetBranch(userId, owner.trim(), repo.trim(), branch);
        return withToken(userId, token ->
            gitHubApiClient.getFileContent(token, owner.trim(), repo.trim(), cleanPath, targetBranch)
        );
    }

    @Transactional
    public ImportRepositoryResponse importRepository(UUID userId, ImportRepositoryRequest request) {
        validateOwnerRepo(request.owner(), request.repo());
        String owner = request.owner().trim();
        String repoName = request.repo().trim();

        User actor = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        GitHubRepoDto repoMeta = withToken(userId, token -> gitHubApiClient.getRepository(token, owner, repoName));
        String targetBranch = (request.branch() != null && !request.branch().isBlank())
            ? request.branch().trim()
            : repoMeta.defaultBranch();

        List<GitHubBranchDto> branches = withToken(userId, token -> gitHubApiClient.listBranches(token, owner, repoName));
        String headCommitSha = branches.stream()
            .filter(b -> b.name().equals(targetBranch))
            .map(GitHubBranchDto::commitSha)
            .findFirst()
            .orElse(null);

        List<GitHubTreeEntryDto> entries = headCommitSha != null
            ? withToken(userId, token -> gitHubApiClient.getRecursiveTree(token, owner, repoName, targetBranch))
            : List.of();

        int maxFiles = Math.max(1, appProperties.getGithub().getMaxImportFiles());
        long maxBytes = Math.max(1024, appProperties.getGithub().getMaxFileBytes());

        List<GitHubFilePreviewDto> fetchedFiles = new ArrayList<>();
        for (GitHubTreeEntryDto entry : entries) {
            if (!"blob".equals(entry.type())) continue;
            if (entry.size() > maxBytes || isBinaryPath(entry.path())) continue;
            if (fetchedFiles.size() >= maxFiles) break;

            try {
                GitHubFilePreviewDto content = withToken(userId, token ->
                    gitHubApiClient.getFileContent(token, owner, repoName, entry.path(), targetBranch)
                );
                if (!content.content().contains("\u0000")) {
                    fetchedFiles.add(content);
                }
            } catch (GitHubIntegrationException ex) {
                if (ex.getStatus() == HttpStatus.UNAUTHORIZED) {
                    throw ex;
                }
                // Skip individual unreadable blobs
            }
        }

        String projectName = (request.projectName() != null && !request.projectName().isBlank())
            ? request.projectName().trim()
            : repoMeta.name();
        String description = (request.description() != null && !request.description().isBlank())
            ? request.description().trim()
            : repoMeta.description();
        String defaultLang = normalizeProjectLanguage(repoMeta.language());

        Project project = projectRepository.save(new Project(projectName, description, defaultLang, actor));
        memberRepository.save(new ProjectMember(project, actor, ProjectRole.OWNER));

        Map<String, ProjectFile> foldersByPath = new HashMap<>();
        int importedCount = 0;
        for (GitHubFilePreviewDto file : fetchedFiles) {
            String normalizedPath = validateFilePath(file.path());
            String[] segments = normalizedPath.split("/");
            ProjectFile parent = null;
            StringBuilder currentFolderPath = new StringBuilder();
            for (int i = 0; i < segments.length - 1; i++) {
                if (i > 0) currentFolderPath.append("/");
                currentFolderPath.append(segments[i]);
                String key = currentFolderPath.toString();
                ProjectFile folder = foldersByPath.get(key);
                if (folder == null) {
                    folder = fileRepository.save(
                        new ProjectFile(project, parent, segments[i], FileNodeType.FOLDER, null, "", actor)
                    );
                    foldersByPath.put(key, folder);
                }
                parent = folder;
            }
            String fileName = segments[segments.length - 1];
            fileRepository.save(new ProjectFile(
                project,
                parent,
                fileName,
                FileNodeType.FILE,
                file.language(),
                file.content(),
                actor
            ));
            importedCount++;
        }

        ProjectGitHubLink link = new ProjectGitHubLink();
        link.setProject(project);
        link.setConnectedBy(actor);
        link.setRepoFullName(repoMeta.fullName());
        link.setRepoOwner(owner);
        link.setRepoName(repoName);
        link.setDefaultBranch(repoMeta.defaultBranch());
        link.setActiveBranch(targetBranch);
        link.setLastCommitSha(headCommitSha);
        link.setLastSyncedAt(Instant.now());
        link = linkRepository.save(link);

        long totalNodes = fileRepository.countByProjectId(project.getId());
        ProjectResponse projectDto = ProjectResponse.from(project, ProjectRole.OWNER, 1L, totalNodes);
        return new ImportRepositoryResponse(projectDto, toLinkDto(link), importedCount);
    }

    @Transactional(readOnly = true)
    public GitHubProjectStateDto getProjectGitHubState(UUID userId, UUID projectId) {
        projectAuthService.requireMembership(projectId, userId);
        Optional<ProjectGitHubLink> optLink = linkRepository.findByProjectId(projectId);
        if (optLink.isEmpty()) {
            boolean connActive = oAuthService.getConnectionStatus(userId).connected();
            return new GitHubProjectStateDto(false, connActive, null, List.of(), List.of());
        }

        ProjectGitHubLink link = optLink.get();
        if (!oAuthService.getConnectionStatus(userId).connected()) {
            return new GitHubProjectStateDto(true, false, toLinkDto(link), List.of(), List.of());
        }

        try {
            List<GitHubBranchDto> branches = withToken(userId, token ->
                gitHubApiClient.listBranches(token, link.getRepoOwner(), link.getRepoName())
            );
            List<GitHubCommitDto> commits = withToken(userId, token ->
                gitHubApiClient.listCommits(token, link.getRepoOwner(), link.getRepoName(), link.getActiveBranch())
            );
            return new GitHubProjectStateDto(true, true, toLinkDto(link), branches, commits);
        } catch (GitHubIntegrationException ex) {
            if (ex.getStatus() == HttpStatus.UNAUTHORIZED) {
                return new GitHubProjectStateDto(true, false, toLinkDto(link), List.of(), List.of());
            }
            throw ex;
        }
    }

    @Transactional
    public GitHubProjectStateDto switchBranch(UUID userId, UUID projectId, SwitchBranchRequest request) {
        projectAuthService.requireEditorOrOwner(projectId, userId);
        ProjectGitHubLink link = linkRepository.findByProjectId(projectId)
            .orElseThrow(() -> new ResourceNotFoundException("Project is not linked to a GitHub repository"));

        String nextBranch = request.branch().trim();
        List<GitHubBranchDto> branches = withToken(userId, token ->
            gitHubApiClient.listBranches(token, link.getRepoOwner(), link.getRepoName())
        );
        GitHubBranchDto matched = branches.stream()
            .filter(b -> b.name().equals(nextBranch))
            .findFirst()
            .orElseThrow(() -> new BadRequestException("Branch '" + nextBranch + "' does not exist on GitHub"));

        link.setActiveBranch(matched.name());
        link.setLastCommitSha(matched.commitSha());
        link.setLastSyncedAt(Instant.now());
        linkRepository.save(link);

        List<GitHubCommitDto> commits = withToken(userId, token ->
            gitHubApiClient.listCommits(token, link.getRepoOwner(), link.getRepoName(), matched.name())
        );
        return new GitHubProjectStateDto(true, true, toLinkDto(link), branches, commits);
    }

    @Transactional
    public GitHubPushResponse commitAndPush(UUID userId, UUID projectId, CommitPushRequest request) {
        projectAuthService.requireEditorOrOwner(projectId, userId);
        ProjectGitHubLink link = linkRepository.findByProjectId(projectId)
            .orElseThrow(() -> new ResourceNotFoundException("Project is not linked to a GitHub repository"));

        String targetBranch = (request.branch() != null && !request.branch().isBlank())
            ? request.branch().trim()
            : link.getActiveBranch();

        List<ProjectFile> allNodes = fileRepository.findAllByProjectIdOrdered(projectId);
        Map<UUID, ProjectFile> nodesById = new HashMap<>();
        for (ProjectFile node : allNodes) {
            nodesById.put(node.getId(), node);
        }

        Set<UUID> filterIds = (request.fileIds() != null && !request.fileIds().isEmpty())
            ? new HashSet<>(request.fileIds())
            : null;

        Map<String, String> filesByPath = new LinkedHashMap<>();
        for (ProjectFile node : allNodes) {
            if (node.getNodeType() != FileNodeType.FILE) continue;
            if (filterIds != null && !filterIds.contains(node.getId())) continue;
            String relativePath = buildRelativePath(node, nodesById);
            filesByPath.put(relativePath, node.getContent() != null ? node.getContent() : "");
        }

        if (filesByPath.isEmpty()) {
            throw new BadRequestException("Select at least one file to commit and push to GitHub");
        }

        GitHubPushResponse pushResult = withToken(userId, token ->
            gitHubApiClient.commitAndPushFiles(
                token,
                link.getRepoOwner(),
                link.getRepoName(),
                targetBranch,
                request.message().trim(),
                filesByPath
            )
        );

        link.setActiveBranch(targetBranch);
        link.setLastCommitSha(pushResult.commitSha());
        link.setLastSyncedAt(Instant.now());
        linkRepository.save(link);
        return pushResult;
    }

    private <T> T withToken(UUID userId, Function<String, T> fn) {
        String token = oAuthService.requireDecryptedToken(userId);
        try {
            return fn.apply(token);
        } catch (GitHubTokenUnauthorizedException ex) {
            oAuthService.markRevoked(userId);
            throw new GitHubIntegrationException(HttpStatus.UNAUTHORIZED, ex.getMessage());
        }
    }

    private String requireTargetBranch(UUID userId, String owner, String repo, String requestedBranch) {
        if (requestedBranch != null && !requestedBranch.isBlank()) {
            return requestedBranch.trim();
        }
        GitHubRepoDto repoMeta = withToken(userId, token -> gitHubApiClient.getRepository(token, owner, repo));
        return repoMeta.defaultBranch();
    }

    private void validateOwnerRepo(String owner, String repo) {
        if (owner == null || !SAFE_SEGMENT.matcher(owner.trim()).matches()
            || repo == null || !SAFE_SEGMENT.matcher(repo.trim()).matches()) {
            throw new BadRequestException("Invalid GitHub repository owner or name");
        }
    }

    private String validateFilePath(String path) {
        if (path == null || path.isBlank()) {
            throw new BadRequestException("File path is required");
        }
        String normalized = path.replace('\\', '/').trim();
        while (normalized.startsWith("/")) {
            normalized = normalized.substring(1);
        }
        if (normalized.isBlank() || normalized.contains("..")) {
            throw new BadRequestException("Invalid repository file path");
        }
        return normalized;
    }

    private boolean isBinaryPath(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        for (String ext : BINARY_EXTENSIONS) {
            if (lower.endsWith(ext)) return true;
        }
        return false;
    }

    private String buildRelativePath(ProjectFile node, Map<UUID, ProjectFile> nodesById) {
        List<String> segments = new ArrayList<>();
        ProjectFile cursor = node;
        int guard = 0;
        while (cursor != null && guard++ < 50) {
            segments.add(0, cursor.getName());
            UUID parentId = cursor.getParent() != null ? cursor.getParent().getId() : null;
            cursor = parentId != null ? nodesById.get(parentId) : null;
        }
        return String.join("/", segments);
    }

    private String normalizeProjectLanguage(String githubLang) {
        if (githubLang == null || githubLang.isBlank()) return "java";
        return switch (githubLang.trim().toLowerCase(Locale.ROOT)) {
            case "python" -> "python";
            case "c" -> "c";
            case "c++" -> "cpp";
            case "javascript" -> "javascript";
            case "typescript" -> "typescript";
            default -> "java";
        };
    }

    private GitHubProjectLinkDto toLinkDto(ProjectGitHubLink link) {
        return new GitHubProjectLinkDto(
            link.getProject().getId(),
            link.getRepoFullName(),
            link.getRepoOwner(),
            link.getRepoName(),
            link.getDefaultBranch(),
            link.getActiveBranch(),
            link.getLastCommitSha(),
            link.getLastSyncedAt()
        );
    }
}
