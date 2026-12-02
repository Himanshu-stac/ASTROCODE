package com.devsync.rtc;

import static org.assertj.core.api.Assertions.assertThat;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.room.dto.AddRoomMemberRequest;
import com.devsync.room.dto.CreateRoomRequest;
import com.devsync.room.dto.RoomResponse;
import com.devsync.room.model.RoomRole;
import com.devsync.room.model.RoomVisibility;
import com.devsync.rtc.dto.CallParticipantDto;
import com.devsync.rtc.dto.RtcConfigResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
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
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RtcSignalingIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void enforcesRoomAuthAndRelaysWebRtcSignalingForGroupCalls() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        AuthResult owner = registerUser("rtc_own_" + suffix, "RTC Owner");
        AuthResult editor = registerUser("rtc_edt_" + suffix, "RTC Editor");
        AuthResult viewer = registerUser("rtc_vwr_" + suffix, "RTC Viewer");
        AuthResult outsider = registerUser("rtc_out_" + suffix, "RTC Outsider");

        ProjectResponse project = postForObject(
            owner.token(),
            "/api/projects",
            new CreateProjectRequest("WebRTC Lab " + suffix, "Phase 8 meeting", "java"),
            ProjectResponse.class
        );
        RoomResponse room = postForObject(
            owner.token(),
            "/api/rooms",
            new CreateRoomRequest(project.id(), "Standup Room " + suffix, "Audio/Video", RoomVisibility.PRIVATE),
            RoomResponse.class
        );
        postForObject(owner.token(), "/api/rooms/" + room.id() + "/members", new AddRoomMemberRequest(editor.username(), RoomRole.EDITOR), Object.class);
        postForObject(owner.token(), "/api/rooms/" + room.id() + "/members", new AddRoomMemberRequest(viewer.username(), RoomRole.VIEWER), Object.class);

        // 1. Authorized member gets ICE/SFU config; outsider receives 403
        RtcConfigResponse rtcConfig = getForObject(owner.token(), "/api/rooms/" + room.id() + "/rtc/config", RtcConfigResponse.class);
        assertThat(rtcConfig.mode()).isEqualTo("mesh");
        assertThat(rtcConfig.maxMeshParticipants()).isEqualTo(6);
        assertThat(rtcConfig.iceServers()).isNotEmpty();
        assertThat(rtcConfig.iceServers().get(0).urls()).contains("stun:stun.l.google.com:19302");

        ResponseEntity<String> outsiderConfig = restTemplate.exchange(
            "/api/rooms/" + room.id() + "/rtc/config",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(outsider.token())),
            String.class
        );
        assertThat(outsiderConfig.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // 2. Connect 3 authorized members to room WebSocket signaling channel
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        BlockingQueue<JsonNode> ownerQueue = new LinkedBlockingQueue<>();
        BlockingQueue<JsonNode> editorQueue = new LinkedBlockingQueue<>();
        BlockingQueue<JsonNode> viewerQueue = new LinkedBlockingQueue<>();

        WebSocketSession ownerWs = wsClient.execute(new RecordingTextHandler(ownerQueue), roomWsUrl(room.id(), owner.token())).get(5, TimeUnit.SECONDS);
        WebSocketSession editorWs = wsClient.execute(new RecordingTextHandler(editorQueue), roomWsUrl(room.id(), editor.token())).get(5, TimeUnit.SECONDS);
        WebSocketSession viewerWs = wsClient.execute(new RecordingTextHandler(viewerQueue), roomWsUrl(room.id(), viewer.token())).get(5, TimeUnit.SECONDS);

        // 3. Owner, Editor, Viewer join video call (group call of 3)
        ownerWs.sendMessage(new TextMessage("{\"type\":\"CALL_JOIN\",\"audioEnabled\":true,\"videoEnabled\":true}"));
        JsonNode ownerState = pollUntil(ownerQueue, n -> "CALL_STATE".equals(n.path("type").asText()));
        assertThat(ownerState).isNotNull();
        assertThat(ownerState.path("participants")).hasSize(1);

        editorWs.sendMessage(new TextMessage("{\"type\":\"CALL_JOIN\",\"audioEnabled\":true,\"videoEnabled\":true}"));
        JsonNode editorState = pollUntil(editorQueue, n -> "CALL_STATE".equals(n.path("type").asText()) && n.path("participants").size() == 2);
        assertThat(editorState).isNotNull();

        viewerWs.sendMessage(new TextMessage("{\"type\":\"CALL_JOIN\",\"audioEnabled\":true,\"videoEnabled\":false}"));
        JsonNode viewerState = pollUntil(viewerQueue, n -> "CALL_STATE".equals(n.path("type").asText()) && n.path("participants").size() == 3);
        assertThat(viewerState).isNotNull();

        ownerQueue.clear();
        editorQueue.clear();
        viewerQueue.clear();

        // 4. Targeted WebRTC Offer -> Answer -> ICE Candidate exchange between Editor & Owner
        String offerMsg = objectMapper.writeValueAsString(Map.of(
            "type", "RTC_OFFER",
            "targetUserId", owner.id(),
            "sdp", Map.of("type", "offer", "sdp", "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n")
        ));
        editorWs.sendMessage(new TextMessage(offerMsg));

        JsonNode relayedOffer = pollUntil(ownerQueue, n -> "RTC_OFFER".equals(n.path("type").asText()));
        assertThat(relayedOffer).isNotNull();
        assertThat(relayedOffer.path("fromUserId").asText()).isEqualTo(editor.id().toString());
        assertThat(relayedOffer.path("sdp").path("type").asText()).isEqualTo("offer");
        // Targeted signaling must not leak to uninvolved third peer (viewer)
        assertThat(pollUntil(viewerQueue, n -> "RTC_OFFER".equals(n.path("type").asText()), 350)).isNull();

        String answerMsg = objectMapper.writeValueAsString(Map.of(
            "type", "RTC_ANSWER",
            "targetUserId", editor.id(),
            "sdp", Map.of("type", "answer", "sdp", "v=0\r\no=- 456 2 IN IP4 127.0.0.1\r\n")
        ));
        ownerWs.sendMessage(new TextMessage(answerMsg));

        JsonNode relayedAnswer = pollUntil(editorQueue, n -> "RTC_ANSWER".equals(n.path("type").asText()));
        assertThat(relayedAnswer).isNotNull();
        assertThat(relayedAnswer.path("fromUserId").asText()).isEqualTo(owner.id().toString());

        String iceMsg = objectMapper.writeValueAsString(Map.of(
            "type", "RTC_ICE_CANDIDATE",
            "targetUserId", owner.id(),
            "candidate", Map.of("candidate", "candidate:1 1 UDP 2122252543 192.0.2.1 54321 typ host", "sdpMid", "0", "sdpMLineIndex", 0)
        ));
        editorWs.sendMessage(new TextMessage(iceMsg));

        JsonNode relayedIce = pollUntil(ownerQueue, n -> "RTC_ICE_CANDIDATE".equals(n.path("type").asText()));
        assertThat(relayedIce).isNotNull();
        assertThat(relayedIce.path("fromUserId").asText()).isEqualTo(editor.id().toString());
        assertThat(relayedIce.path("candidate").path("sdpMid").asText()).isEqualTo("0");

        // Security: attempting to target an outsider not in the room is dropped
        String blockedOffer = objectMapper.writeValueAsString(Map.of(
            "type", "RTC_OFFER",
            "targetUserId", outsider.id(),
            "sdp", Map.of("type", "offer", "sdp", "v=0")
        ));
        ownerWs.sendMessage(new TextMessage(blockedOffer));

        // 5. Media mute & screen sharing state update broadcast + REST participants inspection
        editorWs.sendMessage(new TextMessage("{\"type\":\"CALL_MEDIA_STATE\",\"audioEnabled\":false,\"videoEnabled\":false,\"screenSharing\":true}"));
        JsonNode mediaEvent = pollUntil(ownerQueue, n -> "CALL_MEDIA_STATE".equals(n.path("type").asText()));
        assertThat(mediaEvent).isNotNull();
        assertThat(mediaEvent.path("participant").path("audioEnabled").asBoolean()).isFalse();
        assertThat(mediaEvent.path("participant").path("screenSharing").asBoolean()).isTrue();

        ResponseEntity<List<CallParticipantDto>> callParticipantsRes = restTemplate.exchange(
            "/api/rooms/" + room.id() + "/rtc/participants",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(owner.token())),
            new ParameterizedTypeReference<>() {}
        );
        assertThat(callParticipantsRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(callParticipantsRes.getBody()).hasSize(3);

        // 6. Disconnect viewer WS -> automatic CALL_PEER_LEFT; editor sends CALL_LEAVE -> CALL_PEER_LEFT
        viewerWs.close();
        JsonNode viewerLeft = pollUntil(ownerQueue, n ->
            "CALL_PEER_LEFT".equals(n.path("type").asText()) && viewer.id().toString().equals(n.path("userId").asText())
        );
        assertThat(viewerLeft).isNotNull();

        editorWs.sendMessage(new TextMessage("{\"type\":\"CALL_LEAVE\"}"));
        JsonNode editorLeft = pollUntil(ownerQueue, n ->
            "CALL_PEER_LEFT".equals(n.path("type").asText()) && editor.id().toString().equals(n.path("userId").asText())
        );
        assertThat(editorLeft).isNotNull();

        ownerWs.close();
        editorWs.close();
    }

    private JsonNode pollUntil(BlockingQueue<JsonNode> queue, java.util.function.Predicate<JsonNode> predicate)
        throws InterruptedException {
        return pollUntil(queue, predicate, 5_000L);
    }

    private JsonNode pollUntil(
        BlockingQueue<JsonNode> queue,
        java.util.function.Predicate<JsonNode> predicate,
        long timeoutMs
    ) throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            long rem = Math.max(40L, deadline - System.currentTimeMillis());
            JsonNode next = queue.poll(rem, TimeUnit.MILLISECONDS);
            if (next == null) return null;
            if (predicate.test(next)) return next;
        }
        return null;
    }

    private String roomWsUrl(UUID roomId, String token) {
        return "ws://localhost:" + port + "/ws/rooms/" + roomId + "?token=" + token;
    }

    private record AuthResult(UUID id, String username, String token) {}

    private AuthResult registerUser(String username, String fullName) {
        ResponseEntity<AuthResponse> res = restTemplate.postForEntity(
            "/api/auth/register",
            new RegisterRequest(username, username + "@devsync.dev", "StrongPass123", fullName),
            AuthResponse.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return new AuthResult(res.getBody().user().id(), username, res.getBody().accessToken());
    }

    private HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }

    private <T> T getForObject(String token, String path, Class<T> type) {
        ResponseEntity<T> res = restTemplate.exchange(path, HttpMethod.GET, new HttpEntity<>(authHeaders(token)), type);
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
        return res.getBody();
    }

    private <T> T postForObject(String token, String path, Object body, Class<T> type) {
        ResponseEntity<T> res = restTemplate.exchange(path, HttpMethod.POST, new HttpEntity<>(body, authHeaders(token)), type);
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
        return res.getBody();
    }

    private final class RecordingTextHandler extends TextWebSocketHandler {
        private final BlockingQueue<JsonNode> messages;

        RecordingTextHandler(BlockingQueue<JsonNode> messages) {
            this.messages = messages;
        }

        @Override
        protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
            messages.add(objectMapper.readTree(message.getPayload()));
        }
    }
}
