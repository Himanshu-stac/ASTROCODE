package com.devsync.collaboration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.collaboration.dto.CompactDocumentRequest;
import com.devsync.collaboration.dto.DocumentMetaResponse;
import com.devsync.collaboration.dto.SeedClaimResponse;
import com.devsync.collaboration.repository.DocumentUpdateRepository;
import com.devsync.collaboration.service.Lib0Codec;
import com.devsync.invitation.dto.CreateInvitationRequest;
import com.devsync.invitation.dto.InvitationResponse;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.project.model.ProjectRole;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.nio.ByteBuffer;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CollaborationIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private DocumentUpdateRepository documentUpdateRepository;

    @Test
    void enforcesRoomAuthRelaysYjsUpdatesAndBatchesPersistence() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String ownerToken = registerUser("ws_owner_" + suffix, "ws_owner_" + suffix + "@devsync.dev", "WS Owner");
        String editorToken = registerUser("ws_editor_" + suffix, "ws_editor_" + suffix + "@devsync.dev", "WS Editor");
        String viewerToken = registerUser("ws_viewer_" + suffix, "ws_viewer_" + suffix + "@devsync.dev", "WS Viewer");
        String outsiderToken = registerUser("ws_outsider_" + suffix, "ws_outsider_" + suffix + "@devsync.dev", "WS Outsider");

        ProjectResponse project = createProject(ownerToken, "Realtime Lab " + suffix);
        addMember(ownerToken, project.id(), editorToken, "ws_editor_" + suffix, ProjectRole.EDITOR);
        addMember(ownerToken, project.id(), viewerToken, "ws_viewer_" + suffix, ProjectRole.VIEWER);

        ProjectDetailResponse detail = getProjectDetail(ownerToken, project.id());
        UUID fileId = detail.files().stream()
            .filter(f -> f.name().equals("Main.java"))
            .findFirst()
            .orElseThrow()
            .id();

        // Seed claim succeeds once and rejects concurrent duplicate seeders
        SeedClaimResponse firstClaim = postForObject(
            ownerToken,
            "/api/documents/" + fileId + "/seed-claim",
            null,
            SeedClaimResponse.class
        );
        SeedClaimResponse secondClaim = postForObject(
            editorToken,
            "/api/documents/" + fileId + "/seed-claim",
            null,
            SeedClaimResponse.class
        );
        assertThat(firstClaim.shouldSeed()).isTrue();
        assertThat(secondClaim.shouldSeed()).isFalse();

        // Unauthenticated and non-member WebSocket handshakes are rejected
        StandardWebSocketClient client = new StandardWebSocketClient();
        assertThatThrownBy(() -> client.execute(
            new RecordingBinaryHandler(new LinkedBlockingQueue<>()),
            "ws://localhost:" + port + "/ws/yjs/" + fileId
        ).get(5, TimeUnit.SECONDS)).isInstanceOf(Exception.class);

        assertThatThrownBy(() -> client.execute(
            new RecordingBinaryHandler(new LinkedBlockingQueue<>()),
            "ws://localhost:" + port + "/ws/yjs/" + fileId + "?token=" + outsiderToken
        ).get(5, TimeUnit.SECONDS)).isInstanceOf(Exception.class);

        // Connect Owner, Editor, and Viewer sessions
        BlockingQueue<byte[]> ownerQueue = new LinkedBlockingQueue<>();
        BlockingQueue<byte[]> editorQueue = new LinkedBlockingQueue<>();
        BlockingQueue<byte[]> viewerQueue = new LinkedBlockingQueue<>();

        WebSocketSession ownerSession = client.execute(
            new RecordingBinaryHandler(ownerQueue),
            wsUrl(fileId, ownerToken)
        ).get(5, TimeUnit.SECONDS);
        WebSocketSession editorSession = client.execute(
            new RecordingBinaryHandler(editorQueue),
            wsUrl(fileId, editorToken)
        ).get(5, TimeUnit.SECONDS);
        WebSocketSession viewerSession = client.execute(
            new RecordingBinaryHandler(viewerQueue),
            wsUrl(fileId, viewerToken)
        ).get(5, TimeUnit.SECONDS);

        // Initial SyncStep2 + SyncStep1 frames received (SyncStep1 for writable sessions)
        assertThat(ownerQueue.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep2Frame());
        assertThat(ownerQueue.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep1Frame());
        assertThat(editorQueue.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep2Frame());
        assertThat(editorQueue.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep1Frame());
        assertThat(viewerQueue.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep2Frame());

        // Owner sends two rapid Yjs updates -> Editor and Viewer receive them immediately
        byte[] update1 = buildUpdateFrame(new byte[] { 1, 2, 3, 4 });
        byte[] update2 = buildUpdateFrame(new byte[] { 1, 5, 6, 7 });
        ownerSession.sendMessage(new BinaryMessage(update1));
        ownerSession.sendMessage(new BinaryMessage(update2));

        assertThat(editorQueue.poll(3, TimeUnit.SECONDS)).containsExactly(update1);
        assertThat(editorQueue.poll(3, TimeUnit.SECONDS)).containsExactly(update2);
        assertThat(viewerQueue.poll(3, TimeUnit.SECONDS)).containsExactly(update1);
        assertThat(viewerQueue.poll(3, TimeUnit.SECONDS)).containsExactly(update2);

        // Viewer attempt to send a Yjs write frame is blocked server-side (neither broadcast nor persisted)
        byte[] blockedViewerUpdate = buildUpdateFrame(new byte[] { 9, 9, 9 });
        viewerSession.sendMessage(new BinaryMessage(blockedViewerUpdate));
        assertThat(ownerQueue.poll(300, TimeUnit.MILLISECONDS)).isNull();

        // Editor sends awareness state -> Owner receives it; when Editor disconnects, Owner receives removal
        byte[] awarenessFrame = buildAwarenessFrame(987654L, 1L, "{\"user\":{\"name\":\"WS Editor\"}}");
        editorSession.sendMessage(new BinaryMessage(awarenessFrame));
        assertThat(ownerQueue.poll(3, TimeUnit.SECONDS)).containsExactly(awarenessFrame);

        editorSession.close();
        byte[] cleanupFrame = ownerQueue.poll(3, TimeUnit.SECONDS);
        assertThat(cleanupFrame).isNotNull();
        ByteBuffer cleanupBuf = ByteBuffer.wrap(cleanupFrame);
        assertThat(Lib0Codec.readVarUint(cleanupBuf)).isEqualTo(Lib0Codec.MSG_AWARENESS);
        byte[] cleanupPayload = Lib0Codec.readVarUint8Array(cleanupBuf);
        assertThat(Lib0Codec.extractAwarenessClients(cleanupPayload)).containsEntry(987654L, 2L);

        // Close remaining sessions -> flushes batched updates into 1 DB row (not 2 per-keystroke rows)
        viewerSession.close();
        ownerSession.close();

        // Wait briefly for close flush to complete
        for (int i = 0; i < 20 && documentUpdateRepository.countByFileId(fileId) == 0; i++) {
            Thread.sleep(100);
        }
        assertThat(documentUpdateRepository.countByFileId(fileId)).isEqualTo(1L);

        // New session connecting later replays both persisted updates
        BlockingQueue<byte[]> lateQueue = new LinkedBlockingQueue<>();
        WebSocketSession lateSession = client.execute(
            new RecordingBinaryHandler(lateQueue),
            wsUrl(fileId, editorToken)
        ).get(5, TimeUnit.SECONDS);

        byte[] replay1 = lateQueue.poll(3, TimeUnit.SECONDS);
        byte[] replay2 = lateQueue.poll(3, TimeUnit.SECONDS);
        assertThat(replay1).containsExactly(Lib0Codec.buildSyncStep2Frame(new byte[] { 1, 2, 3, 4 }));
        assertThat(replay2).containsExactly(Lib0Codec.buildSyncStep2Frame(new byte[] { 1, 5, 6, 7 }));
        lateSession.close();

        // Compact endpoint stores single snapshot & updates file content
        String b64 = Base64.getEncoder().encodeToString(new byte[] { 1, 8, 8 });
        DocumentMetaResponse compacted = postForObject(
            ownerToken,
            "/api/documents/" + fileId + "/compact",
            new CompactDocumentRequest(b64, "public class Main { /* compacted */ }"),
            DocumentMetaResponse.class
        );
        assertThat(compacted.batchCount()).isEqualTo(1L);
        assertThat(getProjectDetail(ownerToken, project.id()).files().stream()
            .filter(f -> f.id().equals(fileId))
            .findFirst()
            .orElseThrow()
            .content()).isEqualTo("public class Main { /* compacted */ }");
    }

    private String wsUrl(UUID fileId, String token) {
        return "ws://localhost:" + port + "/ws/yjs/" + fileId + "?token=" + token;
    }

    private static byte[] buildUpdateFrame(byte[] payload) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Lib0Codec.writeVarUint(out, Lib0Codec.MSG_SYNC);
        Lib0Codec.writeVarUint(out, Lib0Codec.SYNC_UPDATE);
        Lib0Codec.writeVarUint8Array(out, payload);
        return out.toByteArray();
    }

    private static byte[] buildAwarenessFrame(long clientId, long clock, String json) {
        ByteArrayOutputStream inner = new ByteArrayOutputStream();
        Lib0Codec.writeVarUint(inner, 1);
        Lib0Codec.writeVarUint(inner, clientId);
        Lib0Codec.writeVarUint(inner, clock);
        Lib0Codec.writeVarString(inner, json);
        ByteArrayOutputStream outer = new ByteArrayOutputStream();
        Lib0Codec.writeVarUint(outer, Lib0Codec.MSG_AWARENESS);
        Lib0Codec.writeVarUint8Array(outer, inner.toByteArray());
        return outer.toByteArray();
    }

    private String registerUser(String username, String email, String fullName) {
        ResponseEntity<AuthResponse> res = restTemplate.postForEntity(
            "/api/auth/register",
            new RegisterRequest(username, email, "StrongPass123", fullName),
            AuthResponse.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return res.getBody().accessToken();
    }

    private ProjectResponse createProject(String token, String name) {
        return postForObject(token, "/api/projects", new CreateProjectRequest(name, "Collab", "java"), ProjectResponse.class);
    }

    private void addMember(String ownerToken, UUID projectId, String recipientToken, String identifier, ProjectRole role) {
        InvitationResponse invite = postForObject(
            ownerToken,
            "/api/projects/" + projectId + "/invitations",
            new CreateInvitationRequest(identifier, role, null),
            InvitationResponse.class
        );
        HttpHeaders recipientHeaders = new HttpHeaders();
        recipientHeaders.setBearerAuth(recipientToken);
        ResponseEntity<String> acceptRes = restTemplate.exchange(
            "/api/invitations/" + invite.id() + "/accept",
            HttpMethod.POST,
            new HttpEntity<>(recipientHeaders),
            String.class
        );
        assertThat(acceptRes.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private ProjectDetailResponse getProjectDetail(String token, UUID projectId) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        ResponseEntity<ProjectDetailResponse> res = restTemplate.exchange(
            "/api/projects/" + projectId,
            HttpMethod.GET,
            new HttpEntity<>(headers),
            ProjectDetailResponse.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        return res.getBody();
    }

    private <T> T postForObject(String token, String path, Object body, Class<T> type) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        ResponseEntity<T> res = restTemplate.exchange(
            path,
            HttpMethod.POST,
            new HttpEntity<>(body, headers),
            type
        );
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
        return res.getBody();
    }

    private static final class RecordingBinaryHandler extends BinaryWebSocketHandler {
        private final BlockingQueue<byte[]> queue;

        RecordingBinaryHandler(BlockingQueue<byte[]> queue) {
            this.queue = queue;
        }

        @Override
        protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
            ByteBuffer buf = message.getPayload();
            byte[] bytes = new byte[buf.remaining()];
            buf.get(bytes);
            queue.add(bytes);
        }
    }
}
