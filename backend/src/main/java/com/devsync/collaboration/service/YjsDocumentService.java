package com.devsync.collaboration.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.collaboration.dto.DocumentMetaResponse;
import com.devsync.collaboration.dto.SeedClaimResponse;
import com.devsync.collaboration.event.ProjectDeletedEvent;
import com.devsync.collaboration.event.ProjectFileDeletedEvent;
import com.devsync.collaboration.event.ProjectMemberRemovedEvent;
import com.devsync.collaboration.event.ProjectVersionRestoredEvent;
import com.devsync.collaboration.model.DocumentUpdate;
import com.devsync.collaboration.repository.DocumentUpdateRepository;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.service.ProjectAuthorizationService;
import com.devsync.room.event.RoomAccessRevokedEvent;
import com.devsync.room.event.RoomClosedEvent;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;

@Service
public class YjsDocumentService {

    private static final Logger log = LoggerFactory.getLogger(YjsDocumentService.class);
    private static final long FLUSH_DEBOUNCE_MS = 2_000L;

    public static final String ATTR_USER_ID = "devsync.userId";
    public static final String ATTR_USERNAME = "devsync.username";
    public static final String ATTR_PROJECT_ID = "devsync.projectId";
    public static final String ATTR_FILE_ID = "devsync.fileId";
    public static final String ATTR_PROJECT_ROLE = "devsync.projectRole";
    public static final String ATTR_ROOM_ID = "devsync.roomId";

    private final DocumentUpdateRepository documentUpdateRepository;
    private final ProjectFileRepository projectFileRepository;
    private final UserRepository userRepository;
    private final ProjectAuthorizationService authService;
    private final TransactionTemplate transactionTemplate;

    private final ConcurrentHashMap<UUID, DocumentRoom> rooms = new ConcurrentHashMap<>();
    private final Set<UUID> seededFiles = ConcurrentHashMap.newKeySet();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "yjs-batch-flusher");
        t.setDaemon(true);
        return t;
    });

    public YjsDocumentService(
        DocumentUpdateRepository documentUpdateRepository,
        ProjectFileRepository projectFileRepository,
        UserRepository userRepository,
        ProjectAuthorizationService authService,
        TransactionTemplate transactionTemplate
    ) {
        this.documentUpdateRepository = documentUpdateRepository;
        this.projectFileRepository = projectFileRepository;
        this.userRepository = userRepository;
        this.authService = authService;
        this.transactionTemplate = transactionTemplate;
    }

    public DocumentMetaResponse getDocumentMeta(UUID fileId, UUID actorId) {
        ProjectFile file = loadEditableFileOrThrow(fileId);
        ProjectMember member = authService.requireMembership(file.getProject().getId(), actorId);
        long dbCount = documentUpdateRepository.countByFileId(fileId);
        DocumentRoom room = rooms.get(fileId);
        boolean hasPending = room != null && !room.pendingUpdatesSnapshot().isEmpty();
        boolean hasState = dbCount > 0 || hasPending;
        return new DocumentMetaResponse(
            fileId,
            hasState,
            dbCount,
            member.getRole() != ProjectRole.VIEWER
        );
    }

    /**
     * Atomically claims the initial CRDT seed slot so concurrent openers of an unseeded
     * project file never insert duplicate starter text.
     */
    public SeedClaimResponse tryClaimInitialSeed(UUID fileId, UUID actorId) {
        ProjectFile file = loadEditableFileOrThrow(fileId);
        authService.requireEditorOrOwner(file.getProject().getId(), actorId);

        synchronized (getSeedLock(fileId)) {
            if (seededFiles.contains(fileId) || documentUpdateRepository.countByFileId(fileId) > 0) {
                seededFiles.add(fileId);
                return new SeedClaimResponse(false);
            }
            DocumentRoom room = rooms.get(fileId);
            if (room != null && !room.pendingUpdatesSnapshot().isEmpty()) {
                seededFiles.add(fileId);
                return new SeedClaimResponse(false);
            }
            seededFiles.add(fileId);
            return new SeedClaimResponse(true);
        }
    }

    public DocumentMetaResponse compactDocument(
        UUID fileId,
        UUID actorId,
        String stateBase64,
        String latestContent
    ) {
        ProjectFile file = loadEditableFileOrThrow(fileId);
        authService.requireEditorOrOwner(file.getProject().getId(), actorId);

        byte[] fullState;
        try {
            fullState = Base64.getDecoder().decode(stateBase64);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid Base64 Yjs document state");
        }
        if (fullState.length == 0) {
            throw new BadRequestException("Encoded Yjs document state cannot be empty");
        }

        DocumentRoom room = rooms.get(fileId);
        if (room != null) {
            synchronized (room) {
                if (room.flushTask != null) {
                    room.flushTask.cancel(false);
                    room.flushTask = null;
                }
                room.pendingUpdates.clear();
            }
        }

        transactionTemplate.executeWithoutResult(status -> {
            ProjectFile managedFile = projectFileRepository.findById(fileId)
                .orElseThrow(() -> new ResourceNotFoundException("File not found"));
            User actor = userRepository.findById(actorId).orElse(null);

            if (latestContent != null) {
                managedFile.setContent(latestContent);
                if (actor != null) {
                    managedFile.setUpdatedBy(actor);
                }
                projectFileRepository.save(managedFile);
            }

            documentUpdateRepository.deleteAllByFileId(fileId);
            byte[] packed = Lib0Codec.packUpdateBatch(List.of(fullState));
            documentUpdateRepository.save(new DocumentUpdate(managedFile, 1L, packed, true, actor));
        });

        seededFiles.add(fileId);
        return new DocumentMetaResponse(fileId, true, 1L, true);
    }

    public void joinSession(WebSocketSession session) {
        UUID fileId = (UUID) session.getAttributes().get(ATTR_FILE_ID);
        UUID projectId = (UUID) session.getAttributes().get(ATTR_PROJECT_ID);
        ProjectRole role = (ProjectRole) session.getAttributes().get(ATTR_PROJECT_ROLE);
        DocumentRoom room = rooms.computeIfAbsent(fileId, id -> new DocumentRoom(id, projectId));
        room.sessions.add(session);

        // Replay persisted CRDT batches + any in-memory pending updates
        List<byte[]> replayUpdates = loadAllUpdatesForReplay(room);
        if (replayUpdates.isEmpty()) {
            sendBinary(session, Lib0Codec.buildEmptySyncStep2Frame());
        } else {
            for (byte[] update : replayUpdates) {
                sendBinary(session, Lib0Codec.buildSyncStep2Frame(update));
            }
        }

        // Prompt writable sessions to send back any offline edits via SyncStep2
        if (role != ProjectRole.VIEWER) {
            sendBinary(session, Lib0Codec.buildEmptySyncStep1Frame());
        }

        // Send active collaborators' latest awareness states to the newly connected session
        for (Map.Entry<String, byte[]> entry : room.sessionAwarenessFrames.entrySet()) {
            if (!entry.getKey().equals(session.getId())) {
                sendBinary(session, entry.getValue());
            }
        }
    }

    public void handleBinaryFrame(WebSocketSession session, byte[] rawFrame) {
        UUID fileId = (UUID) session.getAttributes().get(ATTR_FILE_ID);
        UUID userId = (UUID) session.getAttributes().get(ATTR_USER_ID);
        ProjectRole role = (ProjectRole) session.getAttributes().get(ATTR_PROJECT_ROLE);
        DocumentRoom room = rooms.get(fileId);
        if (room == null || rawFrame.length == 0) {
            return;
        }

        ByteBuffer buf = ByteBuffer.wrap(rawFrame);
        int messageType = (int) Lib0Codec.readVarUint(buf);

        switch (messageType) {
            case Lib0Codec.MSG_SYNC -> handleSyncMessage(room, session, userId, role, rawFrame, buf);
            case Lib0Codec.MSG_AWARENESS -> {
                byte[] payload = Lib0Codec.readVarUint8Array(buf);
                room.sessionAwarenessFrames.put(session.getId(), rawFrame);
                try {
                    room.sessionAwarenessClients.put(
                        session.getId(),
                        Lib0Codec.extractAwarenessClients(payload)
                    );
                } catch (IllegalArgumentException ex) {
                    log.debug("Ignoring malformed awareness metadata from session {}", session.getId());
                }
                broadcastToOthers(room, session, rawFrame);
            }
            case Lib0Codec.MSG_QUERY_AWARENESS -> {
                for (Map.Entry<String, byte[]> entry : room.sessionAwarenessFrames.entrySet()) {
                    if (!entry.getKey().equals(session.getId())) {
                        sendBinary(session, entry.getValue());
                    }
                }
            }
            default -> log.debug("Ignoring unknown Yjs message type {}", messageType);
        }
    }

    public void leaveSession(WebSocketSession session) {
        UUID fileId = (UUID) session.getAttributes().get(ATTR_FILE_ID);
        if (fileId == null) return;
        DocumentRoom room = rooms.get(fileId);
        if (room == null) return;

        room.sessions.remove(session);
        room.sessionAwarenessFrames.remove(session.getId());
        Map<Long, Long> removedClients = room.sessionAwarenessClients.remove(session.getId());
        if (removedClients != null && !removedClients.isEmpty()) {
            byte[] cleanupFrame = Lib0Codec.buildAwarenessRemoveFrame(removedClients);
            broadcastToOthers(room, session, cleanupFrame);
        }

        if (room.sessions.isEmpty()) {
            flushRoomUpdates(room);
            if (room.sessions.isEmpty()) {
                rooms.remove(fileId, room);
            }
        }
    }

    @EventListener
    public void onMemberRemoved(ProjectMemberRemovedEvent event) {
        for (DocumentRoom room : rooms.values()) {
            if (!room.projectId.equals(event.projectId())) continue;
            for (WebSocketSession session : room.sessions) {
                UUID sessionUserId = (UUID) session.getAttributes().get(ATTR_USER_ID);
                if (event.userId().equals(sessionUserId)) {
                    closeSessionSilently(session, new CloseStatus(4403, "Project access revoked"));
                }
            }
        }
    }

    @EventListener
    public void onFileDeleted(ProjectFileDeletedEvent event) {
        DocumentRoom room = rooms.remove(event.fileId());
        seededFiles.remove(event.fileId());
        if (room != null) {
            synchronized (room) {
                if (room.flushTask != null) {
                    room.flushTask.cancel(false);
                    room.flushTask = null;
                }
                room.pendingUpdates.clear();
            }
            for (WebSocketSession session : room.sessions) {
                closeSessionSilently(session, new CloseStatus(4404, "File deleted"));
            }
        }
    }

    @EventListener
    public void onProjectDeleted(ProjectDeletedEvent event) {
        for (DocumentRoom room : new ArrayList<>(rooms.values())) {
            if (!room.projectId.equals(event.projectId())) continue;
            rooms.remove(room.fileId, room);
            seededFiles.remove(room.fileId);
            synchronized (room) {
                if (room.flushTask != null) {
                    room.flushTask.cancel(false);
                    room.flushTask = null;
                }
                room.pendingUpdates.clear();
            }
            for (WebSocketSession session : room.sessions) {
                closeSessionSilently(session, new CloseStatus(4404, "Project deleted"));
            }
        }
    }

    @EventListener
    public void onRoomAccessRevoked(RoomAccessRevokedEvent event) {
        for (DocumentRoom room : rooms.values()) {
            if (!room.projectId.equals(event.projectId())) continue;
            for (WebSocketSession session : room.sessions) {
                UUID sessionUserId = (UUID) session.getAttributes().get(ATTR_USER_ID);
                UUID sessionRoomId = (UUID) session.getAttributes().get(ATTR_ROOM_ID);
                if (event.userId().equals(sessionUserId) && event.roomId().equals(sessionRoomId)) {
                    closeSessionSilently(session, new CloseStatus(4403, "Room access updated or revoked"));
                }
            }
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onUserSessionsRevoked(com.devsync.auth.event.UserSessionsRevokedEvent event) {
        if (event == null || event.userId() == null) return;
        for (DocumentRoom room : rooms.values()) {
            for (WebSocketSession session : room.sessions) {
                UUID sessionUserId = (UUID) session.getAttributes().get(ATTR_USER_ID);
                if (event.userId().equals(sessionUserId)) {
                    closeSessionSilently(session, CloseStatus.POLICY_VIOLATION.withReason("Session revoked"));
                }
            }
        }
    }

    @EventListener
    public void onRoomClosed(RoomClosedEvent event) {
        for (DocumentRoom room : rooms.values()) {
            if (!room.projectId.equals(event.projectId())) continue;
            for (WebSocketSession session : room.sessions) {
                UUID sessionRoomId = (UUID) session.getAttributes().get(ATTR_ROOM_ID);
                if (event.roomId().equals(sessionRoomId)) {
                    closeSessionSilently(session, new CloseStatus(4404, "Room closed"));
                }
            }
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onProjectVersionRestored(ProjectVersionRestoredEvent event) {
        for (UUID fileId : event.restoredFileIds()) {
            resetRoomAndCloseSessions(fileId, 4409, "Restored to version v" + event.versionNumber());
        }
        for (UUID fileId : event.deletedFileIds()) {
            resetRoomAndCloseSessions(fileId, 4404, "File removed in restored version v" + event.versionNumber());
        }
    }

    private void resetRoomAndCloseSessions(UUID fileId, int closeCode, String reason) {
        seededFiles.remove(fileId);
        DocumentRoom room = rooms.remove(fileId);
        if (room == null) return;
        synchronized (room) {
            if (room.flushTask != null) {
                room.flushTask.cancel(false);
                room.flushTask = null;
            }
            room.pendingUpdates.clear();
        }
        for (WebSocketSession session : new ArrayList<>(room.sessions)) {
            closeSessionSilently(session, new CloseStatus(closeCode, reason));
        }
    }

    @PreDestroy
    public void shutdown() {
        for (DocumentRoom room : rooms.values()) {
            flushRoomUpdates(room);
        }
        scheduler.shutdown();
    }

    private void handleSyncMessage(
        DocumentRoom room,
        WebSocketSession sender,
        UUID userId,
        ProjectRole role,
        byte[] rawFrame,
        ByteBuffer buf
    ) {
        int syncType = (int) Lib0Codec.readVarUint(buf);
        if (syncType == Lib0Codec.SYNC_STEP_1) {
            broadcastToOthers(room, sender, rawFrame);
            return;
        }

        if (syncType == Lib0Codec.SYNC_STEP_2 || syncType == Lib0Codec.SYNC_UPDATE) {
            if (role == ProjectRole.VIEWER) {
                log.warn("Blocked write frame from VIEWER user {} on file {}", userId, room.fileId);
                return;
            }
            byte[] updateBytes = Lib0Codec.readVarUint8Array(buf);
            if (Lib0Codec.isEmptyYjsUpdate(updateBytes)) {
                return;
            }
            seededFiles.add(room.fileId);
            synchronized (room) {
                room.pendingUpdates.add(updateBytes);
                room.lastActorId = userId;
                scheduleDebouncedFlush(room);
            }
            broadcastToOthers(room, sender, rawFrame);
        }
    }

    private void scheduleDebouncedFlush(DocumentRoom room) {
        if (room.flushTask != null && !room.flushTask.isDone()) {
            return;
        }
        room.flushTask = scheduler.schedule(
            () -> flushRoomUpdates(room),
            FLUSH_DEBOUNCE_MS,
            TimeUnit.MILLISECONDS
        );
    }

    public void flushRoomUpdates(DocumentRoom room) {
        List<byte[]> batch;
        UUID actorId;
        synchronized (room) {
            if (room.flushTask != null) {
                room.flushTask.cancel(false);
                room.flushTask = null;
            }
            if (room.pendingUpdates.isEmpty()) {
                return;
            }
            batch = new ArrayList<>(room.pendingUpdates);
            room.pendingUpdates.clear();
            actorId = room.lastActorId;
        }

        byte[] packed = Lib0Codec.packUpdateBatch(batch);
        try {
            transactionTemplate.executeWithoutResult(status -> {
                ProjectFile file = projectFileRepository.findById(room.fileId).orElse(null);
                if (file == null) return;
                long nextSeq = documentUpdateRepository.findMaxBatchSeqByFileId(room.fileId) + 1L;
                User actor = actorId != null ? userRepository.findById(actorId).orElse(null) : null;
                documentUpdateRepository.save(new DocumentUpdate(file, nextSeq, packed, false, actor));
            });
            log.debug("Flushed {} Yjs update(s) as 1 DB batch for file {}", batch.size(), room.fileId);
        } catch (Exception ex) {
            log.error("Failed to flush Yjs updates for file {}", room.fileId, ex);
            synchronized (room) {
                room.pendingUpdates.addAll(0, batch);
            }
        }
    }

    private List<byte[]> loadAllUpdatesForReplay(DocumentRoom room) {
        List<byte[]> result = new ArrayList<>();
        synchronized (room) {
            List<DocumentUpdate> rows = documentUpdateRepository.findAllByFileIdOrderByBatchSeqAsc(room.fileId);
            for (DocumentUpdate row : rows) {
                result.addAll(Lib0Codec.unpackUpdateBatch(row.getUpdateData()));
            }
            result.addAll(room.pendingUpdates);
            if (!result.isEmpty()) {
                seededFiles.add(room.fileId);
            }
        }
        return result;
    }

    private void broadcastToOthers(DocumentRoom room, WebSocketSession sender, byte[] rawFrame) {
        for (WebSocketSession peer : room.sessions) {
            if (!peer.getId().equals(sender.getId()) && peer.isOpen()) {
                sendBinary(peer, rawFrame);
            }
        }
    }

    private void sendBinary(WebSocketSession session, byte[] data) {
        if (!session.isOpen()) return;
        synchronized (session) {
            if (!session.isOpen()) return;
            try {
                session.sendMessage(new BinaryMessage(data));
            } catch (IOException | IllegalStateException ex) {
                log.debug("Failed sending binary frame to session {}: {}", session.getId(), ex.getMessage());
            }
        }
    }

    private void closeSessionSilently(WebSocketSession session, CloseStatus status) {
        try {
            if (session.isOpen()) {
                session.close(status);
            }
        } catch (IOException ex) {
            log.debug("Error closing WebSocket session {}: {}", session.getId(), ex.getMessage());
        }
    }

    private ProjectFile loadEditableFileOrThrow(UUID fileId) {
        ProjectFile file = projectFileRepository.findById(fileId)
            .orElseThrow(() -> new ResourceNotFoundException("File not found"));
        if (file.getNodeType() != FileNodeType.FILE) {
            throw new BadRequestException("Collaborative editing is only supported on files");
        }
        return file;
    }

    private final ConcurrentHashMap<UUID, Object> seedLocks = new ConcurrentHashMap<>();

    private Object getSeedLock(UUID fileId) {
        return seedLocks.computeIfAbsent(fileId, k -> new Object());
    }

    static final class DocumentRoom {
        final UUID fileId;
        final UUID projectId;
        final Set<WebSocketSession> sessions = ConcurrentHashMap.newKeySet();
        final Map<String, byte[]> sessionAwarenessFrames = new ConcurrentHashMap<>();
        final Map<String, Map<Long, Long>> sessionAwarenessClients = new ConcurrentHashMap<>();
        final List<byte[]> pendingUpdates = new ArrayList<>();
        UUID lastActorId;
        ScheduledFuture<?> flushTask;

        DocumentRoom(UUID fileId, UUID projectId) {
            this.fileId = fileId;
            this.projectId = projectId;
        }

        synchronized List<byte[]> pendingUpdatesSnapshot() {
            return List.copyOf(pendingUpdates);
        }
    }
}
