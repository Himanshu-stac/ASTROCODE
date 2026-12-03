package com.devsync.security;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.interview.dto.InterviewDetailDto;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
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
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SystemSecurityAuditIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    void enforcesAuthenticationAuthorizationWebSocketSecurityAndZeroSecretExposure() {
        // 1. Unauthenticated access must fail with 401 across all protected API namespaces
        List<String> protectedPaths = List.of(
            "/api/users/me",
            "/api/projects",
            "/api/rooms",
            "/api/interviews",
            "/api/ai/status",
            "/api/github/status",
            "/api/execution/history"
        );
        for (String path : protectedPaths) {
            ResponseEntity<String> res = restTemplate.getForEntity(path, String.class);
            assertThat(res.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }

        // 2. Register victim and attacker accounts
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        AuthResponse owner = register("audit_owner_" + suffix, "owner_" + suffix + "@devsync.dev");
        AuthResponse attacker = register("audit_attk_" + suffix, "attk_" + suffix + "@devsync.dev");

        // Create SQLi / XSS-looking payload to verify JPA parameterization & inert persistence
        ResponseEntity<ProjectResponse> projectRes = restTemplate.exchange(
            "/api/projects",
            HttpMethod.POST,
            jsonEntity(owner.accessToken(), Map.of(
                "name", "AuditProj'; DROP TABLE users; -- <script>alert(1)</script>",
                "description", "Parameterized security check",
                "defaultLanguage", "java"
            )),
            ProjectResponse.class
        );
        assertThat(projectRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        UUID projectId = projectRes.getBody().id();

        ResponseEntity<ProjectDetailResponse> detailRes = restTemplate.exchange(
            "/api/projects/" + projectId,
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(owner.accessToken())),
            ProjectDetailResponse.class
        );
        UUID fileId = detailRes.getBody().files().stream()
            .filter(f -> "FILE".equals(f.nodeType().name()))
            .findFirst()
            .orElseThrow()
            .id();

        ResponseEntity<InterviewDetailDto> interviewRes = restTemplate.exchange(
            "/api/interviews",
            HttpMethod.POST,
            jsonEntity(owner.accessToken(), Map.of(
                "title", "Audit Interview",
                "problemTitle", "Reverse List",
                "problemDescription", "Reverse a linked list cleanly.",
                "defaultLanguage", "java"
            )),
            InterviewDetailDto.class
        );
        assertThat(interviewRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        UUID interviewId = interviewRes.getBody().id();

        // 3. Cross-tenant authorization (403) across REST resources
        assertThat(getWithToken(attacker.accessToken(), "/api/projects/" + projectId).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(getWithToken(attacker.accessToken(), "/api/projects/" + projectId + "/versions").getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(getWithToken(attacker.accessToken(), "/api/interviews/" + interviewId).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(getWithToken(attacker.accessToken(), "/api/interviews/" + interviewId + "/notes").getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);

        // 4. WebSocket handshake rejection without token or for non-members
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        List<String> unauthorizedWsUrls = List.of(
            "ws://localhost:" + port + "/ws/yjs/" + fileId,
            "ws://localhost:" + port + "/ws/yjs/" + fileId + "?token=" + attacker.accessToken(),
            "ws://localhost:" + port + "/ws/interviews/" + interviewId,
            "ws://localhost:" + port + "/ws/interviews/" + interviewId + "?token=" + attacker.accessToken()
        );
        for (String wsUrl : unauthorizedWsUrls) {
            assertThatThrownBy(() ->
                wsClient.execute(new AbstractWebSocketHandler() {}, wsUrl).get(3, TimeUnit.SECONDS)
            ).isInstanceOf(ExecutionException.class);
        }

        // 5. Verify status & public endpoints never expose secrets or hashes
        List<String> inspectionBodies = List.of(
            restTemplate.getForEntity("/api/health", String.class).getBody(),
            getWithToken(owner.accessToken(), "/api/ai/status").getBody(),
            getWithToken(owner.accessToken(), "/api/github/status").getBody()
        );
        for (String body : inspectionBodies) {
            assertThat(body).doesNotContain("passwordHash");
            assertThat(body).doesNotContain("encryptedAccessToken");
            assertThat(body).doesNotContain("clientSecret");
            assertThat(body).doesNotContain("apiKey");
            assertThat(body).doesNotContain("devsync-local-dev-secret-key");
        }
    }

    private AuthResponse register(String username, String email) {
        ResponseEntity<AuthResponse> res = restTemplate.postForEntity(
            "/api/auth/register",
            Map.of(
                "username", username,
                "email", email,
                "password", "Password123!",
                "fullName", username
            ),
            AuthResponse.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return res.getBody();
    }

    private HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }

    private HttpEntity<Object> jsonEntity(String token, Object body) {
        return new HttpEntity<>(body, authHeaders(token));
    }

    private ResponseEntity<String> getWithToken(String token, String path) {
        return restTemplate.exchange(path, HttpMethod.GET, new HttpEntity<>(authHeaders(token)), String.class);
    }
}
