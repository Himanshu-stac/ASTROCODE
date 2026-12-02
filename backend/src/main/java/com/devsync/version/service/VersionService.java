package com.devsync.version.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.collaboration.event.ProjectVersionRestoredEvent;
import com.devsync.collaboration.repository.DocumentUpdateRepository;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.service.ProjectAuthorizationService;
import com.devsync.project.service.ProjectFileService;
import com.devsync.version.dto.CreateVersionRequest;
import com.devsync.version.dto.CreateVersionResponse;
import com.devsync.version.dto.FileDiffDto;
import com.devsync.version.dto.RestoreVersionResponse;
import com.devsync.version.dto.VersionChangedFileDto;
import com.devsync.version.dto.VersionComparisonDto;
import com.devsync.version.dto.VersionSummaryDto;
import com.devsync.version.model.FileChangeType;
import com.devsync.version.model.SnapshotType;
import com.devsync.version.model.VersionSnapshot;
import com.devsync.version.model.VersionSnapshotFile;
import com.devsync.version.repository.VersionSnapshotFileRepository;
import com.devsync.version.repository.VersionSnapshotRepository;
import com.devsync.version.service.TextDiffUtils.DiffStats;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class VersionService {

    private static final int FULL_SNAPSHOT_INTERVAL = 5;
    private static final long AUTO_CHECKPOINT_DEBOUNCE_SECONDS = 15L;

    private record LiveFileState(UUID fileId, String path, String language, String content) {}

    private final VersionSnapshotRepository snapshotRepository;
    private final VersionSnapshotFileRepository snapshotFileRepository;
    private final ProjectFileRepository fileRepository;
    private final DocumentUpdateRepository documentUpdateRepository;
    private final UserRepository userRepository;
    private final ProjectAuthorizationService projectAuthService;
    private final ApplicationEventPublisher eventPublisher;
    private final ConcurrentHashMap<UUID, Object> projectLocks = new ConcurrentHashMap<>();

    public VersionService(
        VersionSnapshotRepository snapshotRepository,
        VersionSnapshotFileRepository snapshotFileRepository,
        ProjectFileRepository fileRepository,
        DocumentUpdateRepository documentUpdateRepository,
        UserRepository userRepository,
        ProjectAuthorizationService projectAuthService,
        ApplicationEventPublisher eventPublisher
    ) {
        this.snapshotRepository = snapshotRepository;
        this.snapshotFileRepository = snapshotFileRepository;
        this.fileRepository = fileRepository;
        this.documentUpdateRepository = documentUpdateRepository;
        this.userRepository = userRepository;
        this.projectAuthService = projectAuthService;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public CreateVersionResponse createSnapshot(UUID projectId, UUID actorId, CreateVersionRequest request) {
        projectAuthService.requireEditorOrOwner(projectId, actorId);
        synchronized (lockFor(projectId)) {
            User actor = userRepository.findById(actorId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
            Project project = projectAuthService.loadProjectOrThrow(projectId);

            Optional<VersionSnapshot> latestOpt =
                snapshotRepository.findTopByProjectIdOrderByVersionNumberDesc(projectId);

            if (request.checkpoint() && latestOpt.isPresent()) {
                VersionSnapshot latest = latestOpt.get();
                if (latest.getSnapshotType() == SnapshotType.AUTO_CHECKPOINT
                    && latest.getCreatedAt().isAfter(Instant.now().minusSeconds(AUTO_CHECKPOINT_DEBOUNCE_SECONDS))) {
                    VersionSnapshot loaded = snapshotRepository
                        .findByIdAndProjectIdWithDetails(latest.getId(), projectId)
                        .orElse(latest);
                    return new CreateVersionResponse(false, toSummaryDto(loaded));
                }
            }

            Map<String, LiveFileState> currentState = loadCurrentLiveState(projectId);
            Map<String, LiveFileState> previousState = latestOpt.isPresent()
                ? reconstructStateAtVersion(projectId, latestOpt.get().getVersionNumber())
                : Map.of();

            List<FileDiffEntry> deltaEntries = computeDeltaEntries(previousState, currentState);
            if (request.checkpoint() && latestOpt.isPresent() && deltaEntries.isEmpty()) {
                VersionSnapshot loaded = snapshotRepository
                    .findByIdAndProjectIdWithDetails(latestOpt.get().getId(), projectId)
                    .orElse(latestOpt.get());
                return new CreateVersionResponse(false, toSummaryDto(loaded));
            }

            SnapshotType type = request.checkpoint() ? SnapshotType.AUTO_CHECKPOINT : SnapshotType.MANUAL;
            String description = (request.description() != null && !request.description().isBlank())
                ? request.description().trim()
                : (request.checkpoint() ? "Auto-saved checkpoint" : "Manual checkpoint");

            VersionSnapshot saved = persistSnapshotInternal(
                project,
                actor,
                type,
                description,
                currentState,
                deltaEntries
            );
            return new CreateVersionResponse(true, toSummaryDto(saved));
        }
    }

    @Transactional(readOnly = true)
    public List<VersionSummaryDto> listVersions(UUID projectId, UUID actorId) {
        projectAuthService.requireMembership(projectId, actorId);
        return snapshotRepository.findAllByProjectIdWithDetails(projectId)
            .stream()
            .map(this::toSummaryDto)
            .toList();
    }

    @Transactional(readOnly = true)
    public VersionComparisonDto compareVersions(
        UUID projectId,
        UUID actorId,
        UUID baseVersionId,
        UUID targetVersionId
    ) {
        projectAuthService.requireMembership(projectId, actorId);

        VersionSnapshot baseSnapshot = snapshotRepository.findByIdAndProjectIdWithDetails(baseVersionId, projectId)
            .orElseThrow(() -> new ResourceNotFoundException("Base version snapshot not found"));
        Map<String, LiveFileState> baseState = reconstructStateAtVersion(projectId, baseSnapshot.getVersionNumber());

        Map<String, LiveFileState> targetState;
        Integer targetVersionNum = null;
        String targetLabel = "Current Workspace";
        if (targetVersionId != null) {
            VersionSnapshot targetSnapshot = snapshotRepository
                .findByIdAndProjectIdWithDetails(targetVersionId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Target version snapshot not found"));
            targetVersionNum = targetSnapshot.getVersionNumber();
            targetLabel = "v" + targetVersionNum;
            targetState = reconstructStateAtVersion(projectId, targetVersionNum);
        } else {
            targetState = loadCurrentLiveState(projectId);
        }

        Set<String> allPaths = new TreeSet<>();
        allPaths.addAll(baseState.keySet());
        allPaths.addAll(targetState.keySet());

        List<FileDiffDto> fileDiffs = new ArrayList<>();
        int totalAdd = 0;
        int totalDel = 0;
        for (String path : allPaths) {
            LiveFileState before = baseState.get(path);
            LiveFileState after = targetState.get(path);
            if (before == null && after != null) {
                DiffStats diff = TextDiffUtils.computeLineDiff("", after.content());
                totalAdd += diff.additions();
                fileDiffs.add(new FileDiffDto(
                    path,
                    after.language(),
                    FileChangeType.ADDED,
                    diff.additions(),
                    0,
                    "",
                    after.content(),
                    diff.lines()
                ));
            } else if (before != null && after == null) {
                DiffStats diff = TextDiffUtils.computeLineDiff(before.content(), "");
                totalDel += diff.deletions();
                fileDiffs.add(new FileDiffDto(
                    path,
                    before.language(),
                    FileChangeType.DELETED,
                    0,
                    diff.deletions(),
                    before.content(),
                    "",
                    diff.lines()
                ));
            } else if (before != null && !Objects.equals(before.content(), after.content())) {
                DiffStats diff = TextDiffUtils.computeLineDiff(before.content(), after.content());
                totalAdd += diff.additions();
                totalDel += diff.deletions();
                fileDiffs.add(new FileDiffDto(
                    path,
                    after.language(),
                    FileChangeType.MODIFIED,
                    diff.additions(),
                    diff.deletions(),
                    before.content(),
                    after.content(),
                    diff.lines()
                ));
            }
        }

        return new VersionComparisonDto(
            projectId,
            baseSnapshot.getVersionNumber(),
            "v" + baseSnapshot.getVersionNumber(),
            targetVersionNum,
            targetLabel,
            totalAdd,
            totalDel,
            fileDiffs
        );
    }

    @Transactional
    public RestoreVersionResponse restoreVersion(UUID projectId, UUID versionId, UUID actorId) {
        projectAuthService.requireEditorOrOwner(projectId, actorId);
        synchronized (lockFor(projectId)) {
            User actor = userRepository.findById(actorId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
            Project project = projectAuthService.loadProjectOrThrow(projectId);

            VersionSnapshot target = snapshotRepository.findByIdAndProjectIdWithDetails(versionId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Target version snapshot not found"));

            Map<String, LiveFileState> targetState = reconstructStateAtVersion(projectId, target.getVersionNumber());
            Map<String, LiveFileState> currentState = loadCurrentLiveState(projectId);

            // Auto-create safety checkpoint before overwriting live files if workspace changed
            VersionSnapshot preRestore = null;
            Optional<VersionSnapshot> latestOpt =
                snapshotRepository.findTopByProjectIdOrderByVersionNumberDesc(projectId);
            Map<String, LiveFileState> latestSnapshotState = latestOpt.isPresent()
                ? reconstructStateAtVersion(projectId, latestOpt.get().getVersionNumber())
                : Map.of();
            List<FileDiffEntry> preRestoreDelta = computeDeltaEntries(latestSnapshotState, currentState);
            if (!preRestoreDelta.isEmpty()) {
                preRestore = persistSnapshotInternal(
                    project,
                    actor,
                    SnapshotType.PRE_RESTORE,
                    "Safety checkpoint before restoring v" + target.getVersionNumber(),
                    currentState,
                    preRestoreDelta
                );
            }

            List<ProjectFile> allNodes = fileRepository.findAllByProjectIdOrdered(projectId);
            Map<UUID, ProjectFile> nodesById = new HashMap<>();
            Map<String, ProjectFile> foldersByPath = new HashMap<>();
            Map<String, ProjectFile> existingFilesByPath = new HashMap<>();

            for (ProjectFile node : allNodes) {
                nodesById.put(node.getId(), node);
            }
            for (ProjectFile node : allNodes) {
                String path = buildPath(node, nodesById);
                if (node.getNodeType() == FileNodeType.FOLDER) {
                    foldersByPath.put(path, node);
                } else {
                    existingFilesByPath.put(path, node);
                }
            }

            Set<UUID> restoredFileIds = new HashSet<>();
            Set<UUID> deletedFileIds = new HashSet<>();

            // 1. Delete files absent from target snapshot and clear their CRDT history
            for (Map.Entry<String, ProjectFile> entry : existingFilesByPath.entrySet()) {
                if (!targetState.containsKey(entry.getKey())) {
                    UUID delId = entry.getValue().getId();
                    deletedFileIds.add(delId);
                    documentUpdateRepository.deleteAllByFileId(delId);
                    fileRepository.deleteByIdCascading(delId);
                }
            }

            // 2. Restore modified or recreated files and reset CRDT state so collaborators resync cleanly
            int restoredCount = 0;
            for (LiveFileState desired : targetState.values()) {
                ProjectFile existing = existingFilesByPath.get(desired.path());
                if (existing != null) {
                    existing.setContent(desired.content());
                    existing.setLanguage(desired.language());
                    existing.setUpdatedBy(actor);
                    fileRepository.save(existing);
                    documentUpdateRepository.deleteAllByFileId(existing.getId());
                    restoredFileIds.add(existing.getId());
                } else {
                    ProjectFile parent = ensureFolderHierarchy(project, desired.path(), foldersByPath, actor);
                    String fileName = desired.path().contains("/")
                        ? desired.path().substring(desired.path().lastIndexOf('/') + 1)
                        : desired.path();
                    String lang = desired.language() != null
                        ? desired.language()
                        : ProjectFileService.inferLanguageFromFilename(fileName);
                    ProjectFile recreated = fileRepository.save(new ProjectFile(
                        project,
                        parent,
                        fileName,
                        FileNodeType.FILE,
                        lang,
                        desired.content(),
                        actor
                    ));
                    restoredFileIds.add(recreated.getId());
                }
                restoredCount++;
            }

            // 3. Record audit snapshot representing this restore operation
            Map<String, LiveFileState> postRestoreState = loadCurrentLiveState(projectId);
            List<FileDiffEntry> restoreDelta = computeDeltaEntries(currentState, postRestoreState);
            VersionSnapshot restoreAudit = persistSnapshotInternal(
                project,
                actor,
                SnapshotType.RESTORE,
                "Restored workspace to v" + target.getVersionNumber() + " (" + target.getDescription() + ")",
                postRestoreState,
                restoreDelta
            );

            // 4. Notify Yjs CRDT + Room WebSocket services after DB transaction commits
            eventPublisher.publishEvent(new ProjectVersionRestoredEvent(
                projectId,
                restoredFileIds,
                deletedFileIds,
                target.getVersionNumber(),
                actor.getUsername()
            ));

            return new RestoreVersionResponse(
                projectId,
                target.getVersionNumber(),
                restoredCount,
                deletedFileIds.size(),
                toSummaryDto(restoreAudit),
                preRestore != null ? toSummaryDto(preRestore) : null
            );
        }
    }

    private VersionSnapshot persistSnapshotInternal(
        Project project,
        User actor,
        SnapshotType type,
        String description,
        Map<String, LiveFileState> currentState,
        List<FileDiffEntry> deltaEntries
    ) {
        int nextVersion = snapshotRepository.findMaxVersionNumber(project.getId()) + 1;
        boolean full = nextVersion == 1 || (nextVersion - 1) % FULL_SNAPSHOT_INTERVAL == 0;

        UUID baseFullId = null;
        if (!full) {
            List<VersionSnapshot> prior = snapshotRepository.findAllByProjectIdWithDetails(project.getId());
            baseFullId = prior.stream()
                .filter(VersionSnapshot::isFullSnapshot)
                .map(VersionSnapshot::getId)
                .findFirst()
                .orElse(null);
        }

        VersionSnapshot snapshot = new VersionSnapshot();
        snapshot.setProject(project);
        snapshot.setVersionNumber(nextVersion);
        snapshot.setDescription(description.length() > 500 ? description.substring(0, 500) : description);
        snapshot.setSnapshotType(type);
        snapshot.setFullSnapshot(full);
        snapshot.setBaseSnapshotId(baseFullId);
        snapshot.setChangedFilesCount(deltaEntries.size());
        snapshot.setCreatedBy(actor);

        Map<String, FileDiffEntry> deltaByPath = new HashMap<>();
        for (FileDiffEntry entry : deltaEntries) {
            deltaByPath.put(entry.path(), entry);
        }

        if (full) {
            // Store complete baseline for fast reconstruction + change markers for timeline display
            for (LiveFileState file : currentState.values()) {
                FileDiffEntry delta = deltaByPath.get(file.path());
                VersionSnapshotFile row = new VersionSnapshotFile();
                row.setSnapshot(snapshot);
                row.setFileId(file.fileId());
                row.setFilePath(file.path());
                row.setLanguage(file.language());
                row.setChangeType(delta != null ? delta.changeType() : (nextVersion == 1 ? FileChangeType.ADDED : FileChangeType.UNCHANGED));
                row.setContent(file.content());
                row.setAdditions(delta != null ? delta.additions() : 0);
                row.setDeletions(delta != null ? delta.deletions() : 0);
                snapshot.getFiles().add(row);
            }
            for (FileDiffEntry entry : deltaEntries) {
                if (entry.changeType() == FileChangeType.DELETED) {
                    snapshot.getFiles().add(toFileRow(snapshot, entry));
                }
            }
        } else {
            // Incremental delta only stores changed/added/deleted files
            for (FileDiffEntry entry : deltaEntries) {
                snapshot.getFiles().add(toFileRow(snapshot, entry));
            }
        }

        return snapshotRepository.save(snapshot);
    }

    private VersionSnapshotFile toFileRow(VersionSnapshot snapshot, FileDiffEntry entry) {
        VersionSnapshotFile row = new VersionSnapshotFile();
        row.setSnapshot(snapshot);
        row.setFileId(entry.fileId());
        row.setFilePath(entry.path());
        row.setLanguage(entry.language());
        row.setChangeType(entry.changeType());
        row.setContent(entry.content());
        row.setAdditions(entry.additions());
        row.setDeletions(entry.deletions());
        return row;
    }

    private Map<String, LiveFileState> reconstructStateAtVersion(UUID projectId, int targetVersionNumber) {
        List<VersionSnapshot> chain = snapshotRepository
            .findByProjectIdAndVersionNumberLessThanEqualOrderByVersionNumberAsc(projectId, targetVersionNumber);
        if (chain.isEmpty()) {
            return Map.of();
        }

        int startIdx = 0;
        for (int i = chain.size() - 1; i >= 0; i--) {
            if (chain.get(i).isFullSnapshot()) {
                startIdx = i;
                break;
            }
        }

        List<VersionSnapshot> relevant = chain.subList(startIdx, chain.size());
        List<UUID> snapshotIds = relevant.stream().map(VersionSnapshot::getId).toList();
        List<VersionSnapshotFile> rows = snapshotFileRepository.findBySnapshotIdInOrderBySnapshotIdAsc(snapshotIds);

        Map<UUID, List<VersionSnapshotFile>> rowsBySnap = new HashMap<>();
        for (VersionSnapshotFile row : rows) {
            rowsBySnap.computeIfAbsent(row.getSnapshot().getId(), ignored -> new ArrayList<>()).add(row);
        }

        Map<String, LiveFileState> state = new LinkedHashMap<>();
        for (VersionSnapshot snap : relevant) {
            List<VersionSnapshotFile> snapRows = rowsBySnap.getOrDefault(snap.getId(), List.of());
            for (VersionSnapshotFile row : snapRows) {
                if (row.getChangeType() == FileChangeType.DELETED) {
                    state.remove(row.getFilePath());
                } else {
                    state.put(row.getFilePath(), new LiveFileState(
                        row.getFileId(),
                        row.getFilePath(),
                        row.getLanguage(),
                        row.getContent() != null ? row.getContent() : ""
                    ));
                }
            }
        }
        return state;
    }

    private Map<String, LiveFileState> loadCurrentLiveState(UUID projectId) {
        List<ProjectFile> allNodes = fileRepository.findAllByProjectIdOrdered(projectId);
        Map<UUID, ProjectFile> byId = new HashMap<>();
        for (ProjectFile node : allNodes) {
            byId.put(node.getId(), node);
        }

        Map<String, LiveFileState> state = new LinkedHashMap<>();
        for (ProjectFile node : allNodes) {
            if (node.getNodeType() != FileNodeType.FILE) continue;
            String path = buildPath(node, byId);
            String lang = node.getLanguage() != null
                ? node.getLanguage()
                : ProjectFileService.inferLanguageFromFilename(node.getName());
            state.put(path, new LiveFileState(
                node.getId(),
                path,
                lang,
                node.getContent() != null ? node.getContent() : ""
            ));
        }
        return state;
    }

    private record FileDiffEntry(
        UUID fileId,
        String path,
        String language,
        FileChangeType changeType,
        String content,
        int additions,
        int deletions
    ) {}

    private List<FileDiffEntry> computeDeltaEntries(
        Map<String, LiveFileState> previous,
        Map<String, LiveFileState> current
    ) {
        Set<String> allPaths = new TreeSet<>();
        allPaths.addAll(previous.keySet());
        allPaths.addAll(current.keySet());

        List<FileDiffEntry> entries = new ArrayList<>();
        for (String path : allPaths) {
            LiveFileState prev = previous.get(path);
            LiveFileState curr = current.get(path);
            if (prev == null && curr != null) {
                DiffStats diff = TextDiffUtils.computeLineDiff("", curr.content());
                entries.add(new FileDiffEntry(
                    curr.fileId(), path, curr.language(), FileChangeType.ADDED, curr.content(), diff.additions(), 0
                ));
            } else if (prev != null && curr == null) {
                DiffStats diff = TextDiffUtils.computeLineDiff(prev.content(), "");
                entries.add(new FileDiffEntry(
                    prev.fileId(), path, prev.language(), FileChangeType.DELETED, null, 0, diff.deletions()
                ));
            } else if (prev != null && !Objects.equals(prev.content(), curr.content())) {
                DiffStats diff = TextDiffUtils.computeLineDiff(prev.content(), curr.content());
                entries.add(new FileDiffEntry(
                    curr.fileId(), path, curr.language(), FileChangeType.MODIFIED, curr.content(), diff.additions(), diff.deletions()
                ));
            }
        }
        return entries;
    }

    private ProjectFile ensureFolderHierarchy(
        Project project,
        String filePath,
        Map<String, ProjectFile> foldersByPath,
        User actor
    ) {
        String[] parts = filePath.split("/");
        ProjectFile parent = null;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.length - 1; i++) {
            if (i > 0) sb.append("/");
            sb.append(parts[i]);
            String folderKey = sb.toString();
            ProjectFile folder = foldersByPath.get(folderKey);
            if (folder == null) {
                folder = fileRepository.save(
                    new ProjectFile(project, parent, parts[i], FileNodeType.FOLDER, null, "", actor)
                );
                foldersByPath.put(folderKey, folder);
            }
            parent = folder;
        }
        return parent;
    }

    private String buildPath(ProjectFile node, Map<UUID, ProjectFile> byId) {
        List<String> segments = new ArrayList<>();
        ProjectFile cursor = node;
        int guard = 0;
        while (cursor != null && guard++ < 50) {
            segments.add(0, cursor.getName());
            UUID parentId = cursor.getParent() != null ? cursor.getParent().getId() : null;
            cursor = parentId != null ? byId.get(parentId) : null;
        }
        return String.join("/", segments);
    }

    private VersionSummaryDto toSummaryDto(VersionSnapshot snapshot) {
        List<VersionChangedFileDto> changed = snapshot.getFiles().stream()
            .filter(f -> f.getChangeType() != FileChangeType.UNCHANGED)
            .map(f -> new VersionChangedFileDto(
                f.getFileId(),
                f.getFilePath(),
                f.getLanguage(),
                f.getChangeType(),
                f.getAdditions(),
                f.getDeletions()
            ))
            .toList();

        return new VersionSummaryDto(
            snapshot.getId(),
            snapshot.getProject().getId(),
            snapshot.getVersionNumber(),
            snapshot.getDescription(),
            snapshot.getSnapshotType(),
            snapshot.isFullSnapshot(),
            snapshot.getChangedFilesCount(),
            snapshot.getCreatedBy().getId(),
            snapshot.getCreatedBy().getUsername(),
            snapshot.getCreatedBy().getFullName(),
            snapshot.getCreatedAt(),
            changed
        );
    }

    private Object lockFor(UUID projectId) {
        return projectLocks.computeIfAbsent(projectId, ignored -> new Object());
    }
}
