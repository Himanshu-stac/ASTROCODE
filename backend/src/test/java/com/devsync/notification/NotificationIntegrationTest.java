package com.devsync.notification;

import static org.assertj.core.api.Assertions.assertThat;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.invitation.dto.CreateInvitationRequest;
import com.devsync.invitation.dto.InvitationResponse;
import com.devsync.notification.dto.NotificationDto;
import com.devsync.notification.dto.NotificationPageResponse;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.project.model.ProjectRole;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
class NotificationIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void deliversRealTimeNotificationsUpdatesReadCountsAndIsolatesUsers() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String ownerToken = register("notif_own_" + suffix);
        String recipientToken = register("notif_rec_" + suffix);

        // Recipient opens real-time notifications WebSocket
        BlockingQueue<String> wsMessages = new LinkedBlockingQueue<>();
        StandardWebSocketClient client = new StandardWebSocketClient();
        WebSocketSession session = client.execute(
            new TextWebSocketHandler() {
                @Override
                protected void handleTextMessage(WebSocketSession session, TextMessage message) {
                    wsMessages.offer(message.getPayload());
                }
            },
            "ws://localhost:" + port + "/ws/notifications?token=" + recipientToken
        ).get(5, TimeUnit.SECONDS);
        assertThat(session.isOpen()).isTrue();

        // Initial UNREAD_COUNT frame arrives
        String initialFrame = wsMessages.poll(3, TimeUnit.SECONDS);
        assertThat(initialFrame).contains("UNREAD_COUNT");

        // Owner creates project and invites recipient -> triggers notification + real-time WS push
        ProjectResponse project = exchange(
            ownerToken, HttpMethod.POST, "/api/projects",
            new CreateProjectRequest("Notif Repo " + suffix, "Realtime alerts", "typescript"), ProjectResponse.class
        ).getBody();

        InvitationResponse invite = exchange(
            ownerToken, HttpMethod.POST, "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest("notif_rec_" + suffix, ProjectRole.EDITOR, "Need help"), InvitationResponse.class
        ).getBody();

        String pushFrame = wsMessages.poll(5, TimeUnit.SECONDS);
        assertThat(pushFrame).isNotNull();
        JsonNode pushJson = objectMapper.readTree(pushFrame);
        assertThat(pushJson.path("type").asText()).isEqualTo("NOTIFICATION_CREATED");
        assertThat(pushJson.path("unreadCount").asLong()).isGreaterThanOrEqualTo(1L);

        // REST notifications fetch + unread count match
        NotificationPageResponse page = exchange(
            recipientToken, HttpMethod.GET, "/api/notifications", null, NotificationPageResponse.class
        ).getBody();
        assertThat(page.unreadCount()).isGreaterThanOrEqualTo(1L);
        NotificationDto inviteNotif = page.items().stream()
            .filter(n -> invite.id().equals(n.relatedInvitationId()))
            .findFirst().orElseThrow();
        assertThat(inviteNotif.read()).isFalse();

        // Cross-user isolation: owner cannot mark or delete recipient's notification
        ResponseEntity<JsonNode> crossRead = exchange(
            ownerToken, HttpMethod.PATCH, "/api/notifications/" + inviteNotif.id() + "/read", null, JsonNode.class
        );
        assertThat(crossRead.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        ResponseEntity<JsonNode> crossDelete = exchange(
            ownerToken, HttpMethod.DELETE, "/api/notifications/" + inviteNotif.id(), null, JsonNode.class
        );
        assertThat(crossDelete.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        // Recipient marks notification as read -> invitation still stays PENDING (reading doesn't accept)
        NotificationDto marked = exchange(
            recipientToken, HttpMethod.PATCH, "/api/notifications/" + inviteNotif.id() + "/read", null, NotificationDto.class
        ).getBody();
        assertThat(marked.read()).isTrue();
        InvitationResponse stillPending = exchange(
            recipientToken, HttpMethod.GET, "/api/invitations/" + invite.id(), null, InvitationResponse.class
        ).getBody();
        assertThat(stillPending.status().name()).isEqualTo("PENDING");

        // Mark all read & delete notification
        Map<?, ?> unreadAfterRead = exchange(
            recipientToken, HttpMethod.PATCH, "/api/notifications/read-all", null, Map.class
        ).getBody();
        assertThat(((Number) unreadAfterRead.get("unreadCount")).longValue()).isZero();

        ResponseEntity<Void> deleted = exchange(
            recipientToken, HttpMethod.DELETE, "/api/notifications/" + inviteNotif.id(), null, Void.class
        );
        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

        session.close();
    }

    private String register(String username) {
        AuthResponse res = restTemplate.postForEntity(
            "/api/auth/register",
            new RegisterRequest(username, username + "@astrocode.test", "Pass1234!", username),
            AuthResponse.class
        ).getBody();
        return res.accessToken();
    }

    private <T> ResponseEntity<T> exchange(String token, HttpMethod method, String path, Object body, Class<T> type) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return restTemplate.exchange(path, method, new HttpEntity<>(body, headers), type);
    }
}
