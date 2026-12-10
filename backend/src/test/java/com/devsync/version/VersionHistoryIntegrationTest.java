package com.devsync.version;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.collaboration.repository.DocumentUpdateRepository;
import com.devsync.collaboration.service.Lib0Codec;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectFileResponse;
import com.devsync.version.dto.CreateVersionResponse;
import com.devsync.version.dto.RestoreVersionResponse;
import com.devsync.version.dto.VersionComparisonDto;
import com.devsync.version.dto.VersionSummaryDto;
import com.devsync.version.model.FileChangeType;
import com.devsync.version.model.SnapshotType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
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
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class VersionHistoryIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DocumentUpdateRepository documentUpdateRepository;

    @Test
    void createsIncrementalAndFullSnapshotsComparesRestoresAndSyncsCollaboratorsDuringConcurrentEdits() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        AuthResponse owner = register("vhown_" + suffix);
        AuthResponse editor = register("vhedt_" + suffix);
        AuthResponse viewer = register("vhvwr_" + suffix);
        AuthResponse outsider = register("vhout_" + suffix);

        // 1. Create project, add EDITOR & VIEWER, create a Coding Room on the project
        JsonNode project = postJson(owner.accessToken(), "/api/projects", Map.of(
            "name", "Version History Lab " + suffix,
            "defaultLanguage", "java"
        ), JsonNode.class).getBody();
        UUID projectId = UUID.fromString(project.path("id").asText());

        JsonNode editorInvite = postJson(owner.accessToken(), "/api/projects/" + projectId + "/invitations", Map.of(
            "recipient", editor.user().username(),
            "requestedRole", "EDITOR"
        ), JsonNode.class).getBody();
        postJson(editor.accessToken(), "/api/invitations/" + editorInvite.path("id").asText() + "/accept", Map.of(), String.class);

        JsonNode viewerInvite = postJson(owner.accessToken(), "/api/projects/" + projectId + "/invitations", Map.of(
            "recipient", viewer.user().username(),
            "requestedRole", "VIEWER"
        ), JsonNode.class).getBody();
        postJson(viewer.accessToken(), "/api/invitations/" + viewerInvite.path("id").asText() + "/accept", Map.of(), String.class);

        JsonNode room = postJson(owner.accessToken(), "/api/rooms", Map.of(
            "projectId", projectId,
            "name", "Version Sync Room",
            "visibility", "PRIVATE"
        ), JsonNode.class).getBody();
        UUID roomId = UUID.fromString(room.path("id").asText());
        postJson(owner.accessToken(), "/api/rooms/" + roomId + "/members", Map.of(
            "identifier", editor.user().username(),
            "role", "EDITOR"
        ), String.class);

        ProjectDetailResponse detail1 = getFor(owner.accessToken(), "/api/projects/" + projectId, ProjectDetailResponse.class);
        ProjectFileResponse mainJava = detail1.files().stream()
            .filter(f -> "Main.java".equals(f.name()))
            .findFirst()
            .orElseThrow();

        // 2. Snapshot v1 (full snapshot baseline)
        CreateVersionResponse v1 = postJson(owner.accessToken(), "/api/projects/" + projectId + "/versions", Map.of(
            "description", "Initial baseline",
            "checkpoint", false
        ), CreateVersionResponse.class).getBody();
        assertThat(v1.created()).isTrue();
        assertThat(v1.version().versionNumber()).isEqualTo(1);
        assertThat(v1.version().fullSnapshot()).isTrue();
        assertThat(v1.version().contributorUsername()).isEqualTo(owner.user().username());

        // Auto-checkpoint when nothing changed must be skipped (no keystroke/empty spam)
        CreateVersionResponse noOpAuto = postJson(owner.accessToken(), "/api/projects/" + projectId + "/versions", Map.of(
            "description", "Auto checkpoint",
            "checkpoint", true
        ), CreateVersionResponse.class).getBody();
        assertThat(noOpAuto.created()).isFalse();

        // 3. Editor modifies Main.java & adds helper.py -> creates incremental snapshots v2..v6 (v6 must rotate back to full snapshot!)
        putJson(editor.accessToken(), "/api/files/" + mainJava.id(), Map.of(
            "content", "public class Main {\n    public static void main(String[] args) {\n        System.out.println(\"v2\");\n    }\n}\n"
        ));
        ProjectFileResponse helperFile = postJson(editor.accessToken(), "/api/projects/" + projectId + "/files", Map.of(
            "name", "helper.py",
            "nodeType", "FILE",
            "language", "python",
            "content", "def greet():\n    return 'hi'\n"
        ), ProjectFileResponse.class).getBody();

        CreateVersionResponse v2 = postJson(editor.accessToken(), "/api/projects/" + projectId + "/versions", Map.of(
            "description", "Update Main and add helper.py",
            "checkpoint", false
        ), CreateVersionResponse.class).getBody();
        assertThat(v2.created()).isTrue();
        assertThat(v2.version().versionNumber()).isEqualTo(2);
        assertThat(v2.version().fullSnapshot()).isFalse();
        assertThat(v2.version().contributorUsername()).isEqualTo(editor.user().username());
        assertThat(v2.version().changedFiles()).extracting(f -> f.changeType())
            .contains(FileChangeType.MODIFIED, FileChangeType.ADDED);

        for (int ver = 3; ver <= 6; ver++) {
            putJson(owner.accessToken(), "/api/files/" + mainJava.id(), Map.of(
                "content", "public class Main { int rev = " + ver + "; }\n"
            ));
            CreateVersionResponse vNext = postJson(owner.accessToken(), "/api/projects/" + projectId + "/versions", Map.of(
                "description", "Iteration v" + ver,
                "checkpoint", false
            ), CreateVersionResponse.class).getBody();
            assertThat(vNext.version().versionNumber()).isEqualTo(ver);
            assertThat(vNext.version().fullSnapshot()).isEqualTo(ver == 6);
        }

        // 4. Version listing & Comparison (v1 vs v2)
        VersionSummaryDto[] list = getFor(viewer.accessToken(), "/api/projects/" + projectId + "/versions", VersionSummaryDto[].class);
        assertThat(list).hasSize(6);
        assertThat(list[0].versionNumber()).isEqualTo(6);

        VersionComparisonDto diff = getFor(
            viewer.accessToken(),
            "/api/projects/" + projectId + "/versions/compare?baseVersionId=" + v1.version().id() + "&targetVersionId=" + v2.version().id(),
            VersionComparisonDto.class
        );
        assertThat(diff.baseVersionNumber()).isEqualTo(1);
        assertThat(diff.targetVersionNumber()).isEqualTo(2);
        assertThat(diff.files()).extracting(f -> f.filePath()).contains("src/Main.java", "helper.py");
        assertThat(diff.totalAdditions()).isGreaterThan(0);

        // 5. Security: VIEWER and OUTSIDER cannot create or restore snapshots
        ResponseEntity<String> viewerRestore = postJson(
            viewer.accessToken(),
            "/api/projects/" + projectId + "/versions/" + v1.version().id() + "/restore",
            Map.of(),
            String.class
        );
        assertThat(viewerRestore.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        ResponseEntity<String> outsiderList = restTemplate.exchange(
            "/api/projects/" + projectId + "/versions",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(outsider.accessToken())),
            String.class
        );
        assertThat(outsiderList.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // 6. Collaborator opens Yjs WebSocket & Room WebSocket, sends concurrent edits while owner restores v1
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        BlockingQueue<CloseStatus> yjsCloses = new LinkedBlockingQueue<>();
        BlockingQueue<JsonNode> roomMessages = new LinkedBlockingQueue<>();

        WebSocketSession yjsSession = wsClient.execute(
            new AbstractWebSocketHandler() {
                @Override
                public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                    yjsCloses.add(status);
                }
            },
            "ws://localhost:" + port + "/ws/yjs/" + mainJava.id() + "?token=" + editor.accessToken()
        ).get(5, TimeUnit.SECONDS);

        WebSocketSession roomSession = wsClient.execute(
            new AbstractWebSocketHandler() {
                @Override
                protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
                    roomMessages.add(objectMapper.readTree(message.getPayload()));
                }
            },
            "ws://localhost:" + port + "/ws/rooms/" + roomId + "?token=" + editor.accessToken()
        ).get(5, TimeUnit.SECONDS);

        // Send valid Yjs SYNC_UPDATE frame to populate pending updates for mainJava
        byte[] dummyYjsUpdate = new byte[] { 0x01, 0x02, 0x03, 0x04 };
        ByteArrayOutputStream frameOut = new ByteArrayOutputStream();
        Lib0Codec.writeVarUint(frameOut, Lib0Codec.MSG_SYNC);
        Lib0Codec.writeVarUint(frameOut, Lib0Codec.SYNC_UPDATE);
        Lib0Codec.writeVarUint8Array(frameOut, dummyYjsUpdate);
        yjsSession.sendMessage(new BinaryMessage(frameOut.toByteArray()));

        // Concurrently fire REST edit & version restore to v1
        CompletableFuture<ResponseEntity<String>> concurrentEdit = CompletableFuture.supplyAsync(() ->
            restTemplate.exchange(
                "/api/files/" + mainJava.id(),
                HttpMethod.PUT,
                jsonEntity(editor.accessToken(), Map.of("content", "public class Main { int race = 999; }\n")),
                String.class
            )
        );
        Thread.sleep(60);
        RestoreVersionResponse restored = postJson(
            owner.accessToken(),
            "/api/projects/" + projectId + "/versions/" + v1.version().id() + "/restore",
            Map.of(),
            RestoreVersionResponse.class
        ).getBody();
        concurrentEdit.get(5, TimeUnit.SECONDS);

        assertThat(restored.restoredToVersionNumber()).isEqualTo(1);
        assertThat(restored.deletedFilesCount()).isEqualTo(1); // helper.py removed
        assertThat(restored.restoreSnapshot().snapshotType()).isEqualTo(SnapshotType.RESTORE);

        // Verify live workspace matches v1 cleanly, helper.py is gone, and document_updates were reset
        ProjectDetailResponse postRestore = getFor(owner.accessToken(), "/api/projects/" + projectId, ProjectDetailResponse.class);
        assertThat(postRestore.files()).noneMatch(f -> "helper.py".equals(f.name()));
        ProjectFileResponse restoredMain = postRestore.files().stream()
            .filter(f -> "Main.java".equals(f.name()))
            .findFirst()
            .orElseThrow();
        assertThat(restoredMain.content()).contains("Hello from ASTROCODE");
        assertThat(documentUpdateRepository.countByFileId(restoredMain.id())).isZero();

        // Connected collaborator's stale Yjs session closed with 4409 + Room notified VERSION_RESTORED
        CloseStatus closeStatus = yjsCloses.poll(5, TimeUnit.SECONDS);
        assertThat(closeStatus).isNotNull();
        assertThat(closeStatus.getCode()).isEqualTo(4409);

        JsonNode roomEvent = null;
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            JsonNode msg = roomMessages.poll(400, TimeUnit.MILLISECONDS);
            if (msg != null && "VERSION_RESTORED".equals(msg.path("type").asText())) {
                roomEvent = msg;
                break;
            }
        }
        assertThat(roomEvent).isNotNull();
        assertThat(roomEvent.path("versionNumber").asInt()).isEqualTo(1);

        if (roomSession.isOpen()) roomSession.close();
    }

    private AuthResponse register(String username) {
        ResponseEntity<AuthResponse> res = restTemplate.postForEntity(
            "/api/auth/register",
            Map.of(
                "username", username,
                "email", username + "@devsync.dev",
                "password", "Password123!",
                "fullName", username
            ),
            AuthResponse.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return res.getBody();
    }

    private HttpHeaders authHeaders(String token) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(token);
        return h;
    }

    private HttpEntity<Object> jsonEntity(String token, Object body) {
        HttpHeaders h = authHeaders(token);
        h.setContentType(MediaType.APPLICATION_JSON);
        return new HttpEntity<>(body, h);
    }

    private <T> ResponseEntity<T> postJson(String token, String path, Object body, Class<T> type) {
        return restTemplate.exchange(path, HttpMethod.POST, jsonEntity(token, body), type);
    }

    private void putJson(String token, String path, Object body) {
        ResponseEntity<String> res = restTemplate.exchange(path, HttpMethod.PUT, jsonEntity(token, body), String.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private <T> T getFor(String token, String path, Class<T> type) {
        ResponseEntity<T> res = restTemplate.exchange(path, HttpMethod.GET, new HttpEntity<>(authHeaders(token)), type);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        return res.getBody();
    }
}
