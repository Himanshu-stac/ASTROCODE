package com.devsync.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.collaboration.service.Lib0Codec;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.project.dto.UpdateFileRequest;
import com.devsync.room.dto.AddRoomMemberRequest;
import com.devsync.room.dto.ChatMessageResponse;
import com.devsync.room.dto.CreateInvitationRequest;
import com.devsync.room.dto.CreateRoomRequest;
import com.devsync.room.dto.JoinRoomRequest;
import com.devsync.room.dto.RoomDetailResponse;
import com.devsync.room.dto.RoomInvitationResponse;
import com.devsync.room.dto.RoomMemberResponse;
import com.devsync.room.dto.RoomResponse;
import com.devsync.room.dto.UpdateRoomMemberRoleRequest;
import com.devsync.room.model.ChatMessageType;
import com.devsync.room.model.RoomRole;
import com.devsync.room.model.RoomStatus;
import com.devsync.room.model.RoomVisibility;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RoomIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void enforcesRoomSecurityRolesRealTimeChatAndLifecycle() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String ownerToken = registerUser("rm_owner_" + suffix, "rm_owner_" + suffix + "@devsync.dev", "Room Owner");
        String editorToken = registerUser("rm_editor_" + suffix, "rm_editor_" + suffix + "@devsync.dev", "Room Editor");
        String viewerToken = registerUser("rm_viewer_" + suffix, "rm_viewer_" + suffix + "@devsync.dev", "Room Viewer");
        String interviewerToken = registerUser("rm_int_" + suffix, "rm_int_" + suffix + "@devsync.dev", "Room Interviewer");
        String outsiderToken = registerUser("rm_out_" + suffix, "rm_out_" + suffix + "@devsync.dev", "Room Outsider");

        ProjectResponse project = postForObject(
            ownerToken,
            "/api/projects",
            new CreateProjectRequest("Pair Room App " + suffix, "Room verification", "java"),
            ProjectResponse.class
        );
        ProjectDetailResponse projectDetail = getForObject(
            ownerToken,
            "/api/projects/" + project.id(),
            ProjectDetailResponse.class
        );
        UUID mainFileId = projectDetail.files().stream()
            .filter(f -> f.name().equals("Main.java"))
            .findFirst()
            .orElseThrow()
            .id();

        // 1. Create PRIVATE and PUBLIC rooms
        RoomResponse privateRoom = postForObject(
            ownerToken,
            "/api/rooms",
            new CreateRoomRequest(project.id(), "Private Session " + suffix, "Core sprint", RoomVisibility.PRIVATE),
            RoomResponse.class
        );
        assertThat(privateRoom.roomCode()).startsWith("DS-");
        assertThat(privateRoom.status()).isEqualTo(RoomStatus.ACTIVE);
        assertThat(privateRoom.currentUserRole()).isEqualTo(RoomRole.OWNER);

        RoomResponse publicRoom = postForObject(
            ownerToken,
            "/api/rooms",
            new CreateRoomRequest(project.id(), "Public Lobby " + suffix, "Open pair lobby", RoomVisibility.PUBLIC),
            RoomResponse.class
        );

        // Outsider can join PUBLIC room using its room code (defaults to least-privilege VIEWER)
        RoomDetailResponse publicJoined = postForObject(
            outsiderToken,
            "/api/rooms/join",
            new JoinRoomRequest(publicRoom.roomCode(), null),
            RoomDetailResponse.class
        );
        assertThat(publicJoined.room().currentUserRole()).isEqualTo(RoomRole.VIEWER);

        // Outsider is blocked from accessing or joining PRIVATE room without invite
        ResponseEntity<String> unauthorizedGet = exchangeRaw(
            outsiderToken,
            "/api/rooms/" + privateRoom.roomCode(),
            HttpMethod.GET,
            null
        );
        assertThat(unauthorizedGet.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        ResponseEntity<String> unauthorizedJoin = exchangeRaw(
            outsiderToken,
            "/api/rooms/join",
            HttpMethod.POST,
            new JoinRoomRequest(privateRoom.roomCode(), null)
        );
        assertThat(unauthorizedJoin.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        assertThatThrownBy(() -> wsClient.execute(
            new RecordingTextHandler(new LinkedBlockingQueue<>(), new LinkedBlockingQueue<>()),
            roomWsUrl(privateRoom.id(), outsiderToken)
        ).get(5, TimeUnit.SECONDS)).isInstanceOf(Exception.class);

        // 2. Owner generates open VIEWER invite & targeted INTERVIEWER invite, and adds EDITOR directly
        RoomInvitationResponse viewerInvite = postForObject(
            ownerToken,
            "/api/rooms/" + privateRoom.id() + "/invitations",
            new CreateInvitationRequest(null, RoomRole.VIEWER, 24),
            RoomInvitationResponse.class
        );
        assertThat(viewerInvite.invitePath()).isEqualTo("/rooms/join/" + viewerInvite.token());

        RoomInvitationResponse interviewerInvite = postForObject(
            ownerToken,
            "/api/rooms/" + privateRoom.id() + "/invitations",
            new CreateInvitationRequest("rm_int_" + suffix, RoomRole.INTERVIEWER, 12),
            RoomInvitationResponse.class
        );

        // Outsider cannot redeem an invitation targeted to interviewer
        ResponseEntity<String> wrongTargetJoin = exchangeRaw(
            outsiderToken,
            "/api/rooms/join",
            HttpMethod.POST,
            new JoinRoomRequest(null, interviewerInvite.token())
        );
        assertThat(wrongTargetJoin.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // Viewer joins via open invite token
        RoomDetailResponse viewerJoined = postForObject(
            viewerToken,
            "/api/rooms/join",
            new JoinRoomRequest(null, viewerInvite.token()),
            RoomDetailResponse.class
        );
        assertThat(viewerJoined.room().currentUserRole()).isEqualTo(RoomRole.VIEWER);

        // Interviewer joins via targeted invite token
        RoomDetailResponse interviewerJoined = postForObject(
            interviewerToken,
            "/api/rooms/join",
            new JoinRoomRequest(null, interviewerInvite.token()),
            RoomDetailResponse.class
        );
        assertThat(interviewerJoined.room().currentUserRole()).isEqualTo(RoomRole.INTERVIEWER);

        // Owner adds editor directly
        RoomMemberResponse addedEditor = postForObject(
            ownerToken,
            "/api/rooms/" + privateRoom.id() + "/members",
            new AddRoomMemberRequest("rm_editor_" + suffix, RoomRole.EDITOR),
            RoomMemberResponse.class
        );
        assertThat(addedEditor.role()).isEqualTo(RoomRole.EDITOR);

        // Non-owner (editor) cannot invite or manage room members
        ResponseEntity<String> editorInviteForbidden = exchangeRaw(
            editorToken,
            "/api/rooms/" + privateRoom.id() + "/invitations",
            HttpMethod.POST,
            new CreateInvitationRequest(null, RoomRole.VIEWER, 24)
        );
        assertThat(editorInviteForbidden.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // 3. Server-side permission enforcement for file REST + Yjs WebSocket
        ResponseEntity<String> viewerFileEdit = exchangeRaw(
            viewerToken,
            "/api/files/" + mainFileId,
            HttpMethod.PUT,
            new UpdateFileRequest(null, "hacked by viewer", null, null, null)
        );
        assertThat(viewerFileEdit.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        ResponseEntity<String> interviewerFileEdit = exchangeRaw(
            interviewerToken,
            "/api/files/" + mainFileId,
            HttpMethod.PUT,
            new UpdateFileRequest(null, "hacked by interviewer", null, null, null)
        );
        assertThat(interviewerFileEdit.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        ResponseEntity<String> editorFileEdit = exchangeRaw(
            editorToken,
            "/api/files/" + mainFileId,
            HttpMethod.PUT,
            new UpdateFileRequest(null, "public class Main { /* editor ok */ }", null, null, null)
        );
        assertThat(editorFileEdit.getStatusCode()).isEqualTo(HttpStatus.OK);

        // Yjs WebSocket scoped to room: viewer cannot inject writes, editor can
        BlockingQueue<byte[]> ownerYjsFrames = new LinkedBlockingQueue<>();
        BlockingQueue<byte[]> viewerYjsFrames = new LinkedBlockingQueue<>();
        BlockingQueue<byte[]> editorYjsFrames = new LinkedBlockingQueue<>();
        BlockingQueue<CloseStatus> editorYjsCloses = new LinkedBlockingQueue<>();

        WebSocketSession ownerYjs = wsClient.execute(
            new RecordingBinaryHandler(ownerYjsFrames, new LinkedBlockingQueue<>()),
            yjsRoomWsUrl(mainFileId, privateRoom.id(), ownerToken)
        ).get(5, TimeUnit.SECONDS);
        WebSocketSession viewerYjs = wsClient.execute(
            new RecordingBinaryHandler(viewerYjsFrames, new LinkedBlockingQueue<>()),
            yjsRoomWsUrl(mainFileId, privateRoom.id(), viewerToken)
        ).get(5, TimeUnit.SECONDS);
        WebSocketSession editorYjs = wsClient.execute(
            new RecordingBinaryHandler(editorYjsFrames, editorYjsCloses),
            yjsRoomWsUrl(mainFileId, privateRoom.id(), editorToken)
        ).get(5, TimeUnit.SECONDS);

        // Drain initial Yjs sync handshake frames (SyncStep2 + SyncStep1)
        assertThat(ownerYjsFrames.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep2Frame());
        assertThat(ownerYjsFrames.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep1Frame());
        assertThat(editorYjsFrames.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep2Frame());
        assertThat(editorYjsFrames.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep1Frame());
        assertThat(viewerYjsFrames.poll(3, TimeUnit.SECONDS)).containsExactly(Lib0Codec.buildEmptySyncStep2Frame());

        byte[] viewerBlockedUpdate = buildUpdateFrame(new byte[]{1, 1, 9, 9});
        viewerYjs.sendMessage(new BinaryMessage(viewerBlockedUpdate));
        assertThat(ownerYjsFrames.poll(400, TimeUnit.MILLISECONDS)).isNull();

        byte[] editorAllowedUpdate = buildUpdateFrame(new byte[]{1, 1, 7, 7});
        editorYjs.sendMessage(new BinaryMessage(editorAllowedUpdate));
        assertThat(ownerYjsFrames.poll(5, TimeUnit.SECONDS)).containsExactly(editorAllowedUpdate);

        // 4. Real-time room WebSocket chat, typing indicators, online status, and persistence
        BlockingQueue<JsonNode> ownerRoomEvents = new LinkedBlockingQueue<>();
        BlockingQueue<JsonNode> viewerRoomEvents = new LinkedBlockingQueue<>();
        BlockingQueue<CloseStatus> viewerRoomCloses = new LinkedBlockingQueue<>();

        WebSocketSession ownerChatWs = wsClient.execute(
            new RecordingTextHandler(ownerRoomEvents, new LinkedBlockingQueue<>()),
            roomWsUrl(privateRoom.id(), ownerToken)
        ).get(5, TimeUnit.SECONDS);
        WebSocketSession viewerChatWs = wsClient.execute(
            new RecordingTextHandler(viewerRoomEvents, viewerRoomCloses),
            roomWsUrl(privateRoom.id(), viewerToken)
        ).get(5, TimeUnit.SECONDS);

        JsonNode presenceSeenByOwner = pollUntilType(ownerRoomEvents, "PRESENCE_UPDATE");
        assertThat(presenceSeenByOwner).isNotNull();

        RoomDetailResponse detailWithOnline = getForObject(
            ownerToken,
            "/api/rooms/" + privateRoom.id(),
            RoomDetailResponse.class
        );
        assertThat(detailWithOnline.room().onlineCount()).isGreaterThanOrEqualTo(2L);
        assertThat(detailWithOnline.participants())
            .anyMatch(p -> p.username().equals("rm_viewer_" + suffix) && p.online());

        // Typing indicator broadcast
        ownerChatWs.sendMessage(new TextMessage("{\"type\":\"TYPING\",\"typing\":true}"));
        JsonNode typingEvent = pollUntilType(viewerRoomEvents, "TYPING");
        assertThat(typingEvent).isNotNull();
        assertThat(typingEvent.path("typing").asBoolean()).isTrue();
        assertThat(typingEvent.path("username").asText()).isEqualTo("rm_owner_" + suffix);

        // Chat send -> delivered in real time + persisted to PostgreSQL
        ownerChatWs.sendMessage(new TextMessage("{\"type\":\"CHAT_SEND\",\"content\":\"Hello from room owner!\"}"));
        JsonNode ownerMsgEvent = pollUntilChatContent(viewerRoomEvents, "Hello from room owner!");
        assertThat(ownerMsgEvent).isNotNull();
        assertThat(ownerMsgEvent.path("message").path("senderName").asText()).isEqualTo("Room Owner");

        viewerChatWs.sendMessage(new TextMessage("{\"type\":\"CHAT_SEND\",\"content\":\"Viewer checking in\"}"));
        JsonNode viewerMsgEvent = pollUntilChatContent(ownerRoomEvents, "Viewer checking in");
        assertThat(viewerMsgEvent).isNotNull();
        assertThat(viewerMsgEvent.path("message").path("senderName").asText()).isEqualTo("Room Viewer");

        ResponseEntity<List<ChatMessageResponse>> historyRes = restTemplate.exchange(
            "/api/rooms/" + privateRoom.id() + "/messages",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(ownerToken)),
            new ParameterizedTypeReference<>() {}
        );
        assertThat(historyRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<ChatMessageResponse> history = historyRes.getBody();
        assertThat(history).isNotNull();
        assertThat(history).anyMatch(m ->
            m.messageType() == ChatMessageType.CHAT && m.content().equals("Hello from room owner!")
        );
        assertThat(history).anyMatch(m ->
            m.messageType() == ChatMessageType.CHAT && m.content().equals("Viewer checking in")
        );
        assertThat(history).anyMatch(m ->
            m.messageType() == ChatMessageType.SYSTEM && m.content().contains("joined the room")
        );

        // 5. Downgrading editor to VIEWER evicts active Yjs session
        RoomMemberResponse downgraded = exchangeObject(
            ownerToken,
            "/api/rooms/" + privateRoom.id() + "/members/" + addedEditor.id() + "/role",
            HttpMethod.PUT,
            new UpdateRoomMemberRoleRequest(RoomRole.VIEWER),
            RoomMemberResponse.class
        );
        assertThat(downgraded.role()).isEqualTo(RoomRole.VIEWER);
        CloseStatus revokedYjsStatus = editorYjsCloses.poll(5, TimeUnit.SECONDS);
        assertThat(revokedYjsStatus).isNotNull();
        assertThat(revokedYjsStatus.getCode()).isEqualTo(4403);

        // 6. Viewer leaves room -> WS evicted & subsequent REST blocked
        ResponseEntity<Void> leaveRes = restTemplate.exchange(
            "/api/rooms/" + privateRoom.id() + "/leave",
            HttpMethod.POST,
            new HttpEntity<>(authHeaders(viewerToken)),
            Void.class
        );
        assertThat(leaveRes.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        CloseStatus viewerClosed = viewerRoomCloses.poll(5, TimeUnit.SECONDS);
        assertThat(viewerClosed).isNotNull();
        assertThat(exchangeRaw(viewerToken, "/api/rooms/" + privateRoom.id(), HttpMethod.GET, null).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);

        // 7. Owner closes room -> remaining sessions evicted & messages blocked
        RoomResponse closedRoom = postForObject(
            ownerToken,
            "/api/rooms/" + privateRoom.id() + "/close",
            null,
            RoomResponse.class
        );
        assertThat(closedRoom.status()).isEqualTo(RoomStatus.CLOSED);
        assertThat(exchangeRaw(
            ownerToken,
            "/api/rooms/" + privateRoom.id() + "/messages",
            HttpMethod.POST,
            java.util.Map.of("content", "After close")
        ).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        ownerYjs.close();
        viewerYjs.close();
        if (ownerChatWs.isOpen()) {
            ownerChatWs.close();
        }
    }

    private JsonNode pollUntilType(BlockingQueue<JsonNode> queue, String expectedType) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5_000L;
        while (System.currentTimeMillis() < deadline) {
            long remaining = Math.max(50L, deadline - System.currentTimeMillis());
            JsonNode next = queue.poll(remaining, TimeUnit.MILLISECONDS);
            if (next == null) {
                return null;
            }
            if (expectedType.equals(next.path("type").asText())) {
                return next;
            }
        }
        return null;
    }

    private JsonNode pollUntilChatContent(BlockingQueue<JsonNode> queue, String expectedContent)
        throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5_000L;
        while (System.currentTimeMillis() < deadline) {
            long remaining = Math.max(50L, deadline - System.currentTimeMillis());
            JsonNode next = queue.poll(remaining, TimeUnit.MILLISECONDS);
            if (next == null) {
                return null;
            }
            if ("CHAT_MESSAGE".equals(next.path("type").asText())
                && expectedContent.equals(next.path("message").path("content").asText())) {
                return next;
            }
        }
        return null;
    }

    private String roomWsUrl(UUID roomId, String token) {
        return "ws://localhost:" + port + "/ws/rooms/" + roomId + "?token=" + token;
    }

    private String yjsRoomWsUrl(UUID fileId, UUID roomId, String token) {
        return "ws://localhost:" + port + "/ws/yjs/" + fileId + "?token=" + token + "&roomId=" + roomId;
    }

    private static byte[] buildUpdateFrame(byte[] payload) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Lib0Codec.writeVarUint(out, Lib0Codec.MSG_SYNC);
        Lib0Codec.writeVarUint(out, Lib0Codec.SYNC_UPDATE);
        Lib0Codec.writeVarUint8Array(out, payload);
        return out.toByteArray();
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

    private HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }

    private <T> T getForObject(String token, String path, Class<T> type) {
        ResponseEntity<T> res = restTemplate.exchange(
            path,
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(token)),
            type
        );
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
        return res.getBody();
    }

    private <T> T postForObject(String token, String path, Object body, Class<T> type) {
        return exchangeObject(token, path, HttpMethod.POST, body, type);
    }

    private <T> T exchangeObject(String token, String path, HttpMethod method, Object body, Class<T> type) {
        ResponseEntity<T> res = restTemplate.exchange(
            path,
            method,
            new HttpEntity<>(body, authHeaders(token)),
            type
        );
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
        return res.getBody();
    }

    private ResponseEntity<String> exchangeRaw(String token, String path, HttpMethod method, Object body) {
        return restTemplate.exchange(
            path,
            method,
            new HttpEntity<>(body, authHeaders(token)),
            String.class
        );
    }

    private final class RecordingTextHandler extends TextWebSocketHandler {
        private final BlockingQueue<JsonNode> messages;
        private final BlockingQueue<CloseStatus> closes;

        RecordingTextHandler(BlockingQueue<JsonNode> messages, BlockingQueue<CloseStatus> closes) {
            this.messages = messages;
            this.closes = closes;
        }

        @Override
        protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
            messages.add(objectMapper.readTree(message.getPayload()));
        }

        @Override
        public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
            closes.add(status);
        }
    }

    private static final class RecordingBinaryHandler extends BinaryWebSocketHandler {
        private final BlockingQueue<byte[]> frames;
        private final BlockingQueue<CloseStatus> closes;

        RecordingBinaryHandler(BlockingQueue<byte[]> frames, BlockingQueue<CloseStatus> closes) {
            this.frames = frames;
            this.closes = closes;
        }

        @Override
        protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
            ByteBuffer buf = message.getPayload();
            byte[] bytes = new byte[buf.remaining()];
            buf.get(bytes);
            frames.add(bytes);
        }

        @Override
        public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
            closes.add(status);
        }
    }
}
