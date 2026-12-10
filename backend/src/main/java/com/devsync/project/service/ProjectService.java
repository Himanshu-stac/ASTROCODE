package com.devsync.project.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.collaboration.event.ProjectDeletedEvent;
import com.devsync.collaboration.event.ProjectMemberRemovedEvent;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ConflictException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectFileResponse;
import com.devsync.project.dto.ProjectMemberResponse;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.project.dto.UpdateProjectRequest;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.repository.ProjectMemberRepository;
import com.devsync.project.repository.ProjectRepository;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository memberRepository;
    private final ProjectFileRepository fileRepository;
    private final UserRepository userRepository;
    private final ProjectAuthorizationService authService;
    private final ApplicationEventPublisher eventPublisher;
    private final com.devsync.notification.service.NotificationService notificationService;

    public ProjectService(
        ProjectRepository projectRepository,
        ProjectMemberRepository memberRepository,
        ProjectFileRepository fileRepository,
        UserRepository userRepository,
        ProjectAuthorizationService authService,
        ApplicationEventPublisher eventPublisher,
        com.devsync.notification.service.NotificationService notificationService
    ) {
        this.projectRepository = projectRepository;
        this.memberRepository = memberRepository;
        this.fileRepository = fileRepository;
        this.userRepository = userRepository;
        this.authService = authService;
        this.eventPublisher = eventPublisher;
        this.notificationService = notificationService;
    }

    @Transactional
    public ProjectResponse createProject(UUID actorId, CreateProjectRequest request) {
        User owner = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        String lang = normalizeLanguage(request.defaultLanguage());
        String desc = trimToNull(request.description());

        Project project = projectRepository.save(new Project(request.name().trim(), desc, lang, owner));
        memberRepository.save(new ProjectMember(project, owner, ProjectRole.OWNER));
        seedStarterTree(project, owner, lang);

        long fileCount = fileRepository.countByProjectId(project.getId());
        return ProjectResponse.from(project, ProjectRole.OWNER, 1L, fileCount);
    }

    @Transactional(readOnly = true)
    public List<ProjectResponse> listProjects(UUID actorId, String search) {
        List<Project> projects = (search == null || search.isBlank())
            ? projectRepository.findAllAccessibleByUserId(actorId)
            : projectRepository.searchAccessibleByUserId(actorId, search.trim());

        return projects.stream()
            .map(project -> toProjectResponse(project, actorId))
            .toList();
    }

    @Transactional
    public ProjectDetailResponse getProjectDetail(UUID projectId, UUID actorId) {
        ProjectMember membership = authService.requireMembership(projectId, actorId);
        Project project = authService.loadProjectOrThrow(projectId);
        project.setLastOpenedAt(Instant.now());
        projectRepository.save(project);

        List<ProjectMemberResponse> members = memberRepository.findAllByProjectIdWithUser(projectId)
            .stream()
            .map(ProjectMemberResponse::from)
            .toList();

        List<ProjectFileResponse> files = fileRepository.findAllByProjectIdOrdered(projectId)
            .stream()
            .map(ProjectFileResponse::from)
            .toList();

        ProjectResponse summary = ProjectResponse.from(
            project,
            membership.getRole(),
            members.size(),
            files.size()
        );
        return new ProjectDetailResponse(summary, members, files);
    }

    @Transactional
    public ProjectResponse updateProject(UUID projectId, UUID actorId, UpdateProjectRequest request) {
        authService.requireOwner(projectId, actorId);
        Project project = authService.loadProjectOrThrow(projectId);

        project.setName(request.name().trim());
        project.setDescription(trimToNull(request.description()));
        if (request.defaultLanguage() != null && !request.defaultLanguage().isBlank()) {
            project.setDefaultLanguage(normalizeLanguage(request.defaultLanguage()));
        }

        Project saved = projectRepository.saveAndFlush(project);
        return toProjectResponse(saved, actorId);
    }

    @Transactional
    public void deleteProject(UUID projectId, UUID actorId) {
        authService.requireOwner(projectId, actorId);
        authService.loadProjectOrThrow(projectId);
        projectRepository.deleteByIdCascading(projectId);
        eventPublisher.publishEvent(new ProjectDeletedEvent(projectId));
    }

    @Transactional(readOnly = true)
    public List<ProjectMemberResponse> listMembers(UUID projectId, UUID actorId) {
        authService.requireMembership(projectId, actorId);
        return memberRepository.findAllByProjectIdWithUser(projectId)
            .stream()
            .map(ProjectMemberResponse::from)
            .toList();
    }

    @Transactional
    public ProjectMemberResponse updateMemberRole(
        UUID projectId,
        UUID memberId,
        UUID actorId,
        com.devsync.project.dto.UpdateMemberRoleRequest request
    ) {
        ProjectMember actorMembership = authService.requireOwner(projectId, actorId);
        if (request.role() == ProjectRole.OWNER) {
            throw new BadRequestException("Cannot assign additional OWNER role; use EDITOR or VIEWER");
        }
        ProjectMember target = memberRepository.findByIdAndProjectId(memberId, projectId)
            .orElseThrow(() -> new ResourceNotFoundException("Project member not found"));
        if (target.getRole() == ProjectRole.OWNER) {
            throw new BadRequestException("Project owner role cannot be modified");
        }
        target.setRole(request.role());
        ProjectMember saved = memberRepository.save(target);
        notificationService.createNotification(
            target.getUser().getId(),
            com.devsync.notification.model.NotificationType.PROJECT_ROLE_CHANGED,
            "Project role updated",
            "Your role on \"" + actorMembership.getProject().getName() + "\" is now " + request.role().name() + ".",
            projectId,
            null
        );
        return ProjectMemberResponse.from(saved);
    }

    @Transactional
    public void removeMember(UUID projectId, UUID memberId, UUID actorId) {
        ProjectMember actorMembership = authService.requireOwner(projectId, actorId);
        ProjectMember target = memberRepository.findByIdAndProjectId(memberId, projectId)
            .orElseThrow(() -> new ResourceNotFoundException("Project member not found"));

        if (target.getRole() == ProjectRole.OWNER) {
            throw new BadRequestException("Project owner cannot be removed");
        }
        UUID removedUserId = target.getUser().getId();
        memberRepository.delete(target);
        eventPublisher.publishEvent(new ProjectMemberRemovedEvent(projectId, removedUserId));
        notificationService.createNotification(
            removedUserId,
            com.devsync.notification.model.NotificationType.PROJECT_ACCESS_REMOVED,
            "Project access removed",
            "You were removed from collaborators on \"" + actorMembership.getProject().getName() + "\".",
            projectId,
            null
        );
    }

    private ProjectResponse toProjectResponse(Project project, UUID actorId) {
        ProjectRole role = memberRepository.findByProjectIdAndUserId(project.getId(), actorId)
            .map(ProjectMember::getRole)
            .orElse(ProjectRole.VIEWER);
        long memberCount = memberRepository.countByProjectId(project.getId());
        long fileCount = fileRepository.countByProjectId(project.getId());
        return ProjectResponse.from(project, role, memberCount, fileCount);
    }

    private void seedStarterTree(Project project, User owner, String lang) {
        ProjectFile srcFolder = fileRepository.save(
            new ProjectFile(project, null, "src", FileNodeType.FOLDER, null, "", owner)
        );
        String fileName = switch (lang) {
            case "python" -> "main.py";
            case "c" -> "main.c";
            case "cpp" -> "main.cpp";
            case "javascript" -> "index.js";
            case "typescript" -> "index.ts";
            default -> "Main.java";
        };
        String starterBody = switch (lang) {
            case "python" -> "def main():\n    print(\"Hello from ASTROCODE\")\n\nif __name__ == \"__main__\":\n    main()\n";
            case "c" -> "#include <stdio.h>\n\nint main(void) {\n    printf(\"Hello from ASTROCODE\\n\");\n    return 0;\n}\n";
            case "cpp" -> "#include <iostream>\n\nint main() {\n    std::cout << \"Hello from ASTROCODE\" << std::endl;\n    return 0;\n}\n";
            case "javascript" -> "console.log('Hello from ASTROCODE');\n";
            case "typescript" -> "const greeting: string = 'Hello from ASTROCODE';\nconsole.log(greeting);\n";
            default -> "public class Main {\n    public static void main(String[] args) {\n        System.out.println(\"Hello from ASTROCODE\");\n    }\n}\n";
        };
        fileRepository.save(new ProjectFile(project, srcFolder, fileName, FileNodeType.FILE, lang, starterBody, owner));
        fileRepository.save(new ProjectFile(
            project,
            null,
            "README.md",
            FileNodeType.FILE,
            "markdown",
            "# " + project.getName() + "\n\nCreated with ASTROCODE — CHILL, PILL and CODE.\n",
            owner
        ));
    }

    private static String normalizeLanguage(String raw) {
        if (raw == null || raw.isBlank()) {
            return "java";
        }
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private static String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
