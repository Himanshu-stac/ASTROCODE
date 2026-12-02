package com.devsync.project.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.collaboration.event.ProjectFileDeletedEvent;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ConflictException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.dto.CreateFileRequest;
import com.devsync.project.dto.ProjectFileResponse;
import com.devsync.project.dto.UpdateFileRequest;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.repository.ProjectFileRepository;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProjectFileService {

    private final ProjectFileRepository fileRepository;
    private final UserRepository userRepository;
    private final ProjectAuthorizationService authService;
    private final ApplicationEventPublisher eventPublisher;

    public ProjectFileService(
        ProjectFileRepository fileRepository,
        UserRepository userRepository,
        ProjectAuthorizationService authService,
        ApplicationEventPublisher eventPublisher
    ) {
        this.fileRepository = fileRepository;
        this.userRepository = userRepository;
        this.authService = authService;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public List<ProjectFileResponse> listFiles(UUID projectId, UUID actorId) {
        authService.requireMembership(projectId, actorId);
        return fileRepository.findAllByProjectIdOrdered(projectId)
            .stream()
            .map(ProjectFileResponse::from)
            .toList();
    }

    @Transactional(readOnly = true)
    public ProjectFileResponse getFile(UUID fileId, UUID actorId) {
        ProjectFile file = fileRepository.findById(fileId)
            .orElseThrow(() -> new ResourceNotFoundException("File or folder not found"));
        authService.requireMembership(file.getProject().getId(), actorId);
        return ProjectFileResponse.from(file);
    }

    @Transactional
    public ProjectFileResponse createFile(UUID projectId, UUID actorId, CreateFileRequest request) {
        authService.requireEditorOrOwner(projectId, actorId);
        Project project = authService.loadProjectOrThrow(projectId);
        User actor = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        ProjectFile parent = resolveParentFolder(projectId, request.parentId());
        String name = validateNodeName(request.name());
        ensureUniqueSiblingName(projectId, parent, name);

        String language = request.nodeType() == FileNodeType.FOLDER
            ? null
            : resolveLanguage(request.language(), name);
        String content = request.nodeType() == FileNodeType.FOLDER ? "" : request.content();

        ProjectFile saved = fileRepository.save(
            new ProjectFile(project, parent, name, request.nodeType(), language, content, actor)
        );
        return ProjectFileResponse.from(saved);
    }

    @Transactional
    public ProjectFileResponse updateFile(UUID fileId, UUID actorId, UpdateFileRequest request) {
        ProjectFile file = fileRepository.findById(fileId)
            .orElseThrow(() -> new ResourceNotFoundException("File or folder not found"));
        UUID projectId = file.getProject().getId();
        authService.requireEditorOrOwner(projectId, actorId);

        User actor = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        ProjectFile targetParent = file.getParent();
        boolean parentChanged = false;
        if (Boolean.TRUE.equals(request.moveToRoot())) {
            parentChanged = targetParent != null;
            targetParent = null;
        } else if (request.parentId() != null) {
            targetParent = resolveParentFolder(projectId, request.parentId());
            if (file.getNodeType() == FileNodeType.FOLDER) {
                validateNotSelfOrDescendant(file.getId(), targetParent);
            }
            parentChanged = file.getParent() == null || !file.getParent().getId().equals(targetParent.getId());
        }

        String nextName = request.name() != null
            ? validateNodeName(request.name())
            : file.getName();
        boolean nameChanged = !file.getName().equalsIgnoreCase(nextName);

        if (nameChanged || parentChanged) {
            ensureUniqueSiblingName(projectId, targetParent, nextName);
        }

        file.setParent(targetParent);
        file.setName(nextName);
        if (file.getNodeType() == FileNodeType.FILE) {
            if (request.content() != null) {
                file.setContent(request.content());
            }
            if (request.language() != null && !request.language().isBlank()) {
                file.setLanguage(request.language().trim().toLowerCase(Locale.ROOT));
            } else if (nameChanged) {
                file.setLanguage(inferLanguageFromFilename(nextName));
            }
        }
        file.setUpdatedBy(actor);

        ProjectFile saved = fileRepository.saveAndFlush(file);
        return ProjectFileResponse.from(saved);
    }

    @Transactional
    public void deleteFile(UUID fileId, UUID actorId) {
        ProjectFile file = fileRepository.findById(fileId)
            .orElseThrow(() -> new ResourceNotFoundException("File or folder not found"));
        authService.requireEditorOrOwner(file.getProject().getId(), actorId);
        fileRepository.deleteByIdCascading(fileId);
        eventPublisher.publishEvent(new ProjectFileDeletedEvent(fileId));
    }

    private static String validateNodeName(String rawName) {
        String name = rawName == null ? "" : rawName.trim();
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
            throw new BadRequestException("Invalid file or folder name");
        }
        return name;
    }

    private ProjectFile resolveParentFolder(UUID projectId, UUID parentId) {
        if (parentId == null) {
            return null;
        }
        ProjectFile parent = fileRepository.findByIdAndProjectId(parentId, projectId)
            .orElseThrow(() -> new ResourceNotFoundException("Parent folder not found in project"));
        if (parent.getNodeType() != FileNodeType.FOLDER) {
            throw new BadRequestException("Parent node must be a folder");
        }
        return parent;
    }

    private void ensureUniqueSiblingName(UUID projectId, ProjectFile parent, String name) {
        boolean exists = parent == null
            ? fileRepository.existsByProjectIdAndParentIdIsNullAndNameIgnoreCase(projectId, name)
            : fileRepository.existsByProjectIdAndParentIdAndNameIgnoreCase(projectId, parent.getId(), name);
        if (exists) {
            throw new ConflictException("An item named '" + name + "' already exists in this folder");
        }
    }

    private void validateNotSelfOrDescendant(UUID folderId, ProjectFile candidateParent) {
        ProjectFile cursor = candidateParent;
        while (cursor != null) {
            if (cursor.getId().equals(folderId)) {
                throw new BadRequestException("Cannot move a folder inside itself or a descendant");
            }
            cursor = cursor.getParent();
        }
    }

    private static String resolveLanguage(String requested, String filename) {
        if (requested != null && !requested.isBlank()) {
            return requested.trim().toLowerCase(Locale.ROOT);
        }
        return inferLanguageFromFilename(filename);
    }

    public static String inferLanguageFromFilename(String filename) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".java")) return "java";
        if (lower.endsWith(".py")) return "python";
        if (lower.endsWith(".c")) return "c";
        if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".hpp") || lower.endsWith(".h")) return "cpp";
        if (lower.endsWith(".js") || lower.endsWith(".jsx")) return "javascript";
        if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
        if (lower.endsWith(".json")) return "json";
        if (lower.endsWith(".md")) return "markdown";
        return "plaintext";
    }
}
