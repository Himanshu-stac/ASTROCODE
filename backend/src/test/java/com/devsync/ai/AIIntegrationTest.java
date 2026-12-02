package com.devsync.ai;

import com.devsync.ai.dto.AIChatResponse;
import com.devsync.ai.dto.AIConversationDetailDto;
import com.devsync.ai.dto.AIConversationSummaryDto;
import com.devsync.ai.dto.AIStatusDto;
import com.devsync.auth.dto.AuthResponse;
import com.devsync.common.config.AppProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class AIIntegrationTest {

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppProperties appProperties;

    private HttpServer mockLlmServer;

    @AfterEach
    void tearDown() {
        appProperties.getAi().setProvider("mock");
        appProperties.getAi().setApiKey("");
        appProperties.getAi().setApiUrl("");
        appProperties.getAi().setModel("");
        appProperties.getAi().setRequestTimeoutMs(30000);
        appProperties.getAi().setRateLimitPerMinute(15);
        if (mockLlmServer != null) {
            mockLlmServer.stop(0);
            mockLlmServer = null;
        }
    }

    @Test
    void handlesExplainDebugGenerateInvalidCredentialsAndProviderFailures() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String aliceToken = registerUser("aialice_" + suffix);
        String bobToken = registerUser("aibob_" + suffix);

        JsonNode project = createProject(aliceToken, "Private Secret Project " + suffix);

        // 1. Embedded configurable OpenAI-compatible mock HTTP provider
        AtomicReference<String> capturedUpstreamBody = new AtomicReference<>();
        AtomicReference<String> capturedAuthHeader = new AtomicReference<>();
        AtomicInteger upstreamMode = new AtomicInteger(200);

        mockLlmServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockLlmServer.createContext("/v1/chat/completions", exchange -> {
            byte[] reqBytes = exchange.getRequestBody().readAllBytes();
            capturedUpstreamBody.set(new String(reqBytes, StandardCharsets.UTF_8));
            capturedAuthHeader.set(exchange.getRequestHeaders().getFirst("Authorization"));

            int mode = upstreamMode.get();
            if (mode == 401) {
                byte[] err = "{\"error\":{\"message\":\"Incorrect API key\"}}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(401, err.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(err);
                }
                return;
            }
            if (mode == 500) {
                byte[] err = "{\"error\":{\"message\":\"Upstream overloaded\"}}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(500, err.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(err);
                }
                return;
            }
            if (mode == 504) {
                try {
                    Thread.sleep(2200);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                byte[] ok = "{}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, ok.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(ok);
                }
                return;
            }

            JsonNode reqJson = objectMapper.readTree(reqBytes);
            String userText = reqJson.path("messages").get(reqJson.path("messages").size() - 1).path("content").asText();
            String reply;
            if (userText.contains("Explain clearly")) {
                reply = "This recursive method computes factorial(n) in O(n) time and O(n) call-stack space.";
            } else if (userText.contains("Identify logic errors")) {
                reply = "Bug: NullPointerException risk when items list is null; add an empty/null guard.";
            } else {
                reply = "Generated binarySearch implementation:\n```java\nint binarySearch(int[] a, int target) { return -1; }\n```";
            }

            String payload = objectMapper.writeValueAsString(Map.of(
                "choices", List.of(Map.of("message", Map.of("role", "assistant", "content", reply)))
            ));
            byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        });
        mockLlmServer.start();

        String baseUrl = "http://localhost:" + mockLlmServer.getAddress().getPort() + "/v1";
        appProperties.getAi().setProvider("openai");
        appProperties.getAi().setApiKey("sk-secret-test-key-never-leak");
        appProperties.getAi().setApiUrl(baseUrl);
        appProperties.getAi().setModel("gpt-4o-mini");

        // Status endpoint never exposes API key
        ResponseEntity<AIStatusDto> statusRes = restTemplate.exchange(
            "/api/ai/status",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(aliceToken)),
            AIStatusDto.class
        );
        assertThat(statusRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(statusRes.getBody()).isNotNull();
        assertThat(statusRes.getBody().provider()).isEqualTo("openai");
        assertThat(statusRes.getBody().externalConfigured()).isTrue();

        // 2. Code explanation + verify no private project name / metadata / JWT leaked to external LLM
        ResponseEntity<AIChatResponse> explainRes = postAi(aliceToken, "/api/ai/explain", Map.of(
            "projectId", project.path("id").asText(),
            "actionType", "EXPLAIN_CODE",
            "prompt", "Explain what this recursion does",
            "language", "java",
            "fileName", "src/algo/MathOps.java",
            "selectedCode", "int fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }"
        ), AIChatResponse.class);
        assertThat(explainRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(explainRes.getBody()).isNotNull();
        assertThat(explainRes.getBody().assistantMessage().content()).contains("factorial(n)");
        assertThat(capturedAuthHeader.get()).isEqualTo("Bearer sk-secret-test-key-never-leak");
        assertThat(capturedUpstreamBody.get()).doesNotContain("Private Secret Project");
        assertThat(capturedUpstreamBody.get()).doesNotContain(aliceToken);
        assertThat(capturedUpstreamBody.get()).contains("MathOps.java");
        assertThat(capturedUpstreamBody.get()).doesNotContain("src/algo/");

        UUID conversationId = explainRes.getBody().conversationId();

        // 3. Debugging in the same conversation + Code generation
        ResponseEntity<AIChatResponse> debugRes = postAi(aliceToken, "/api/ai/chat", Map.of(
            "conversationId", conversationId,
            "actionType", "FIND_BUGS",
            "prompt", "Find bugs in this method",
            "language", "java",
            "fileName", "MathOps.java",
            "selectedCode", "int count(List<String> items) { return items.size(); }"
        ), AIChatResponse.class);
        assertThat(debugRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(debugRes.getBody().assistantMessage().content()).contains("NullPointerException");

        ResponseEntity<AIChatResponse> genRes = postAi(aliceToken, "/api/ai/chat", Map.of(
            "conversationId", conversationId,
            "actionType", "GENERATE_CODE",
            "prompt", "Write binary search in Java",
            "language", "java"
        ), AIChatResponse.class);
        assertThat(genRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(genRes.getBody().assistantMessage().content()).contains("binarySearch");

        // 4. Conversation history persisted & isolated from Bob (403)
        ResponseEntity<AIConversationDetailDto> detailRes = restTemplate.exchange(
            "/api/ai/conversations/" + conversationId,
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(aliceToken)),
            AIConversationDetailDto.class
        );
        assertThat(detailRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(detailRes.getBody().messages()).hasSize(6);

        ResponseEntity<String> bobAccess = restTemplate.exchange(
            "/api/ai/conversations/" + conversationId,
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(bobToken)),
            String.class
        );
        assertThat(bobAccess.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // 5. Invalid API credentials -> 503 without leaking API key
        upstreamMode.set(401);
        ResponseEntity<String> badCredsRes = postAi(aliceToken, "/api/ai/chat", Map.of(
            "actionType", "CHAT",
            "prompt", "Check my credentials"
        ), String.class);
        assertThat(badCredsRes.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(badCredsRes.getBody()).contains("rejected the configured API credentials");
        assertThat(badCredsRes.getBody()).doesNotContain("sk-secret-test-key-never-leak");

        // 6. Upstream provider failure (HTTP 500 -> 503) & timeout (-> 504)
        upstreamMode.set(500);
        ResponseEntity<String> failRes = postAi(aliceToken, "/api/ai/chat", Map.of(
            "actionType", "REVIEW_QUALITY",
            "selectedCode", "void ok() {}"
        ), String.class);
        assertThat(failRes.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(failRes.getBody()).contains("HTTP 500");

        appProperties.getAi().setRequestTimeoutMs(1000);
        upstreamMode.set(504);
        ResponseEntity<String> timeoutRes = postAi(aliceToken, "/api/ai/chat", Map.of(
            "actionType", "TIME_COMPLEXITY",
            "selectedCode", "for (int i = 0; i < n; i++) {}"
        ), String.class);
        assertThat(timeoutRes.getStatusCode()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);

        // 7. Empty input validation (400) & Per-user rate limit (429) on mock mode
        appProperties.getAi().setProvider("mock");
        appProperties.getAi().setRateLimitPerMinute(15);
        ResponseEntity<String> emptyRes = postAi(aliceToken, "/api/ai/chat", Map.of(
            "actionType", "CHAT",
            "prompt", "   "
        ), String.class);
        assertThat(emptyRes.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        ResponseEntity<AIChatResponse> mockComplexity = postAi(bobToken, "/api/ai/chat", Map.of(
            "actionType", "SPACE_COMPLEXITY",
            "language", "python",
            "fileName", "solver.py",
            "selectedCode", "arr = [i for i in range(n)]\nreturn arr"
        ), AIChatResponse.class);
        assertThat(mockComplexity.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mockComplexity.getBody().assistantMessage().provider()).isEqualTo("mock");

        appProperties.getAi().setRateLimitPerMinute(1);
        ResponseEntity<String> rateLimited = postAi(bobToken, "/api/ai/chat", Map.of(
            "actionType", "EXPLAIN_ERROR",
            "compilationError", "SyntaxError: invalid syntax"
        ), String.class);
        assertThat(rateLimited.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);

        // Conversation list check
        ResponseEntity<AIConversationSummaryDto[]> listRes = restTemplate.exchange(
            "/api/ai/conversations",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(aliceToken)),
            AIConversationSummaryDto[].class
        );
        assertThat(listRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(listRes.getBody()).isNotEmpty();
    }

    private String registerUser(String username) {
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
        return res.getBody().accessToken();
    }

    private JsonNode createProject(String token, String name) {
        ResponseEntity<JsonNode> res = restTemplate.exchange(
            "/api/projects",
            HttpMethod.POST,
            new HttpEntity<>(Map.of("name", name, "defaultLanguage", "java"), authHeaders(token)),
            JsonNode.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return res.getBody();
    }

    private <T> ResponseEntity<T> postAi(String token, String path, Object body, Class<T> responseType) {
        HttpHeaders headers = authHeaders(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return restTemplate.exchange(path, HttpMethod.POST, new HttpEntity<>(body, headers), responseType);
    }

    private HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }
}
