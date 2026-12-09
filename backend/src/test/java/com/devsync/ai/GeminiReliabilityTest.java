package com.devsync.ai;

import com.devsync.ai.dto.AIChatResponse;
import com.devsync.ai.dto.AIMetricsDto;
import com.devsync.ai.dto.AIStatusDto;
import com.devsync.ai.provider.GeminiLLMProvider;
import com.devsync.ai.service.AiCircuitBreakerRegistry;
import com.devsync.ai.service.AiMetricsRegistry;
import com.devsync.ai.service.AiQuotaManager;
import com.devsync.auth.dto.AuthResponse;
import com.devsync.common.config.AppProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
class GeminiReliabilityTest {

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppProperties appProperties;

    @Autowired
    private AiCircuitBreakerRegistry circuitBreakerRegistry;

    @Autowired
    private AiQuotaManager quotaManager;

    @Autowired
    private AiMetricsRegistry metricsRegistry;

    @Autowired
    private GeminiLLMProvider geminiLLMProvider;

    private HttpServer mockGeminiServer;

    @BeforeEach
    void setUp() {
        circuitBreakerRegistry.reset();
        quotaManager.reset();
        metricsRegistry.reset();
        geminiLLMProvider.clearModelCatalogCache();
    }

    @AfterEach
    void tearDown() {
        appProperties.getAi().setProvider("mock");
        appProperties.getAi().setApiKey("");
        appProperties.getAi().setApiUrl("");
        appProperties.getAi().setModel("");
        appProperties.getAi().setFallbackModels("gemini-3.1-flash-lite,gemini-3.6-flash");
        appProperties.getAi().setFreeTierModels(
            "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.6-flash,gemini-3-flash-preview,gemini-4-hydrogen,gemma-4"
        );
        appProperties.getAi().setVerifyFallbackModels(true);
        appProperties.getAi().setConnectTimeoutMs(5000);
        appProperties.getAi().setRequestTimeoutMs(25000);
        appProperties.getAi().setMaxRetries(2);
        appProperties.getAi().setRetryBaseDelayMs(400L);
        appProperties.getAi().setRetryMaxDelayMs(5000L);
        appProperties.getAi().setCircuitBreakerFailureThreshold(4);
        appProperties.getAi().setCircuitBreakerCooldownMs(30000L);
        appProperties.getAi().setMaxCodeBytes(32768);
        appProperties.getAi().setMaxPromptBytes(8192);
        appProperties.getAi().setMaxContextBytes(32768);
        appProperties.getAi().setMaxOutputTokens(1024);
        appProperties.getAi().setRateLimitPerMinute(10);
        appProperties.getAi().setPerUserDailyLimit(100);
        appProperties.getAi().setGlobalRateLimitPerMinute(12);
        appProperties.getAi().setGlobalDailyLimit(900);
        appProperties.getAi().setMaxConcurrentRequests(4);
        if (mockGeminiServer != null) {
            mockGeminiServer.stop(0);
            mockGeminiServer = null;
        }
    }

    @Test
    void primaryModelRetryAfterFreeTierFallbackAndMetrics() throws Exception {
        String token = registerUser("gem_fb_" + UUID.randomUUID().toString().substring(0, 8));
        List<String> requestedPaths = new CopyOnWriteArrayList<>();
        AtomicInteger primaryCalls = new AtomicInteger(0);
        AtomicInteger fallbackCalls = new AtomicInteger(0);

        mockGeminiServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockGeminiServer.createContext("/v1beta/models", exchange -> {
            String path = exchange.getRequestURI().getPath();
            requestedPaths.add(path);

            if ("GET".equals(exchange.getRequestMethod()) && path.equals("/v1beta/models")) {
                String catalog = objectMapper.writeValueAsString(Map.of(
                    "models", List.of(
                        Map.of("name", "models/gemini-3.5-flash-lite", "supportedGenerationMethods", List.of("generateContent")),
                        Map.of("name", "models/gemini-3.1-flash-lite", "supportedGenerationMethods", List.of("generateContent")),
                        Map.of("name", "models/gemini-3.6-flash", "supportedGenerationMethods", List.of("generateContent"))
                    )
                ));
                writeJson(exchange, 200, catalog, null);
                return;
            }

            if (path.contains("gemini-3.5-flash-lite:generateContent")) {
                int call = primaryCalls.incrementAndGet();
                if (call == 1) {
                    writeJson(exchange, 503, "{\"error\":{\"message\":\"Service unavailable\"}}", "1");
                    return;
                }
                if (call == 2) {
                    writeJson(exchange, 200, geminiPayload("Primary recovered after backoff", 18, 22, 40), null);
                    return;
                }
                writeJson(exchange, 503, "{\"error\":{\"message\":\"Persistent 503 overload\"}}", null);
                return;
            }

            if (path.contains("gemini-3.1-flash-lite:generateContent")) {
                fallbackCalls.incrementAndGet();
                writeJson(exchange, 200, geminiPayload("Fallback free-tier response", 20, 30, 50), null);
                return;
            }

            writeJson(exchange, 500, "{\"error\":{\"message\":\"Unexpected model path\"}}", null);
        });
        mockGeminiServer.start();

        String baseUrl = "http://localhost:" + mockGeminiServer.getAddress().getPort() + "/v1beta";
        configureGemini(baseUrl);
        appProperties.getAi().setModel("");
        // Include gemini-3.8-flash & paid gemini-4-argon to confirm free-tier allowlist filters them out
        appProperties.getAi().setFallbackModels("gemini-3.8-flash,gemini-4-argon,gemini-3.1-flash-lite");
        appProperties.getAi().setMaxRetries(1);
        appProperties.getAi().setRetryBaseDelayMs(60L);
        appProperties.getAi().setRetryMaxDelayMs(150L);

        // 1. Verify status preserves gemini-3.5-flash-lite & shows remaining quotas
        ResponseEntity<AIStatusDto> statusRes = restTemplate.exchange(
            "/api/ai/status",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(token)),
            AIStatusDto.class
        );
        assertThat(statusRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(statusRes.getBody()).isNotNull();
        assertThat(statusRes.getBody().model()).isEqualTo("gemini-3.5-flash-lite");
        assertThat(statusRes.getBody().fallbackModels()).containsExactly("gemini-3.1-flash-lite");

        // 2. Primary gets transient 503 + Retry-After, retries and succeeds on primary model
        long startMs = System.currentTimeMillis();
        ResponseEntity<AIChatResponse> retrySuccessRes = postAi(token, Map.of(
            "actionType", "CHAT",
            "prompt", "CONFIDENTIAL_PROMPT_Check_backoff",
            "selectedCode", "int secretComputation() { return 42; }"
        ), AIChatResponse.class);
        long elapsedMs = System.currentTimeMillis() - startMs;

        assertThat(retrySuccessRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(retrySuccessRes.getBody()).isNotNull();
        assertThat(retrySuccessRes.getBody().assistantMessage().model()).isEqualTo("gemini-3.5-flash-lite");
        assertThat(retrySuccessRes.getBody().fallbackUsed()).isFalse();
        assertThat(retrySuccessRes.getBody().retryCount()).isEqualTo(1);
        assertThat(retrySuccessRes.getBody().totalTokens()).isEqualTo(40);
        assertThat(elapsedMs).isGreaterThanOrEqualTo(50L);

        // 3. Primary fails permanently with 503 (calls 3 & 4) -> falls back to verified free-tier gemini-3.1-flash-lite ONLY
        ResponseEntity<AIChatResponse> fallbackRes = postAi(token, Map.of(
            "actionType", "EXPLAIN_CODE",
            "selectedCode", "void helper() { System.out.println(1); }"
        ), AIChatResponse.class);

        assertThat(fallbackRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(fallbackRes.getBody()).isNotNull();
        assertThat(fallbackRes.getBody().assistantMessage().model()).isEqualTo("gemini-3.1-flash-lite");
        assertThat(fallbackRes.getBody().fallbackUsed()).isTrue();
        assertThat(fallbackCalls.get()).isEqualTo(1);
        assertThat(requestedPaths).noneMatch(p -> p.contains("gemini-3.8-flash") || p.contains("gemini-4-argon"));

        // 4. Verify sanitized metrics (no API key, no prompt/source code)
        ResponseEntity<String> rawMetrics = restTemplate.exchange(
            "/api/ai/metrics",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(token)),
            String.class
        );
        assertThat(rawMetrics.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(rawMetrics.getBody()).doesNotContain("gem-secret-key-never-log");
        assertThat(rawMetrics.getBody()).doesNotContain("CONFIDENTIAL_PROMPT_Check_backoff");
        assertThat(rawMetrics.getBody()).doesNotContain("secretComputation");

        AIMetricsDto metricsDto = objectMapper.readValue(rawMetrics.getBody(), AIMetricsDto.class);
        assertThat(metricsDto.metrics().totalRequests()).isEqualTo(2);
        assertThat(metricsDto.metrics().successfulRequests()).isEqualTo(2);
        assertThat(metricsDto.metrics().retryAttempts()).isGreaterThanOrEqualTo(2);
        assertThat(metricsDto.metrics().fallbackAttempts()).isEqualTo(1);
        assertThat(metricsDto.metrics().totalTokensTotal()).isEqualTo(90);
    }

    @Test
    void circuitBreakerOpensAfterRepeatedFailuresSkipsUpstreamAndRecoversAfterCooldown() throws Exception {
        String token = registerUser("gem_cb_" + UUID.randomUUID().toString().substring(0, 8));
        AtomicInteger upstreamHits = new AtomicInteger(0);
        AtomicInteger responseCode = new AtomicInteger(503);

        mockGeminiServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockGeminiServer.createContext("/v1beta/models", exchange -> {
            upstreamHits.incrementAndGet();
            if (responseCode.get() == 503) {
                writeJson(exchange, 503, "{\"error\":{\"message\":\"Overloaded\"}}", null);
            } else {
                writeJson(exchange, 200, geminiPayload("Recovered after circuit cooldown", 10, 15, 25), null);
            }
        });
        mockGeminiServer.start();

        String baseUrl = "http://localhost:" + mockGeminiServer.getAddress().getPort() + "/v1beta";
        configureGemini(baseUrl);
        appProperties.getAi().setModel("gemini-3.5-flash-lite");
        appProperties.getAi().setFallbackModels("");
        appProperties.getAi().setVerifyFallbackModels(false);
        appProperties.getAi().setMaxRetries(0);
        appProperties.getAi().setCircuitBreakerFailureThreshold(2);
        appProperties.getAi().setCircuitBreakerCooldownMs(1100L);

        // Two failures trip threshold (2) -> circuit opens
        assertThat(postAi(token, Map.of("actionType", "CHAT", "prompt", "Attempt 1"), String.class).getStatusCode())
            .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(postAi(token, Map.of("actionType", "CHAT", "prompt", "Attempt 2"), String.class).getStatusCode())
            .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(upstreamHits.get()).isEqualTo(2);
        assertThat(circuitBreakerRegistry.getEffectiveState("gemini:gemini-3.5-flash-lite"))
            .isEqualTo(AiCircuitBreakerRegistry.State.OPEN);

        // Next call while OPEN must NOT hit upstream server at all
        ResponseEntity<String> openRejected = postAi(token, Map.of("actionType", "CHAT", "prompt", "Attempt 3"), String.class);
        assertThat(openRejected.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(openRejected.getHeaders().getFirst("Retry-After")).isNotBlank();
        assertThat(upstreamHits.get()).isEqualTo(2);

        // Wait past 1100ms cooldown -> HALF_OPEN probe succeeds and closes circuit
        Thread.sleep(1250L);
        responseCode.set(200);

        ResponseEntity<AIChatResponse> recovered = postAi(token, Map.of("actionType", "CHAT", "prompt", "Attempt 4"), AIChatResponse.class);
        assertThat(recovered.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(recovered.getBody()).isNotNull();
        assertThat(recovered.getBody().assistantMessage().content()).contains("Recovered after circuit cooldown");
        assertThat(circuitBreakerRegistry.getEffectiveState("gemini:gemini-3.5-flash-lite"))
            .isEqualTo(AiCircuitBreakerRegistry.State.CLOSED);
    }

    @Test
    void handlesUpstream429TimeoutsConcurrencyGlobalQuotasAndDuplicates() throws Exception {
        String user1 = registerUser("gem_q1_" + UUID.randomUUID().toString().substring(0, 8));
        String user2 = registerUser("gem_q2_" + UUID.randomUUID().toString().substring(0, 8));

        AtomicInteger stubMode = new AtomicInteger(429);
        CountDownLatch slowStarted = new CountDownLatch(1);
        CountDownLatch releaseSlow = new CountDownLatch(1);

        mockGeminiServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockGeminiServer.createContext("/v1beta/models", exchange -> {
            int mode = stubMode.get();
            if (mode == 429) {
                writeJson(exchange, 429, "{\"error\":{\"message\":\"RESOURCE_EXHAUSTED\"}}", "12");
                return;
            }
            if (mode == 504) {
                try {
                    Thread.sleep(1500L);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                writeJson(exchange, 200, geminiPayload("Late response", 1, 1, 2), null);
                return;
            }
            if (mode == 202) {
                slowStarted.countDown();
                try {
                    releaseSlow.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                writeJson(exchange, 200, geminiPayload("Slow call completed", 5, 5, 10), null);
                return;
            }
            writeJson(exchange, 200, geminiPayload("OK", 5, 5, 10), null);
        });
        mockGeminiServer.start();

        String baseUrl = "http://localhost:" + mockGeminiServer.getAddress().getPort() + "/v1beta";
        configureGemini(baseUrl);
        appProperties.getAi().setModel("gemini-3.5-flash-lite");
        appProperties.getAi().setFallbackModels("");
        appProperties.getAi().setVerifyFallbackModels(false);
        appProperties.getAi().setMaxRetries(0);

        // 1. Upstream HTTP 429 returns 429 + Retry-After header + sanitized message
        ResponseEntity<String> upstream429 = postAi(user1, Map.of("actionType", "CHAT", "prompt", "Hit 429"), String.class);
        assertThat(upstream429.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(upstream429.getHeaders().getFirst("Retry-After")).isEqualTo("12");
        assertThat(upstream429.getBody()).doesNotContain("gem-secret-key-never-log");

        // 2. Socket timeout returns 504 and records timeout metric
        appProperties.getAi().setRequestTimeoutMs(1000);
        stubMode.set(504);
        ResponseEntity<String> timeoutRes = postAi(user1, Map.of("actionType", "CHAT", "prompt", "Trigger timeout"), String.class);
        assertThat(timeoutRes.getStatusCode()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
        assertThat(metricsRegistry.snapshot().timeoutFailures()).isGreaterThanOrEqualTo(1);

        // 3. Concurrency cap & in-flight duplicate submission rejection
        appProperties.getAi().setRequestTimeoutMs(10000);
        appProperties.getAi().setMaxConcurrentRequests(1);
        stubMode.set(202);

        var executor = Executors.newFixedThreadPool(2);
        try {
            Future<ResponseEntity<AIChatResponse>> firstFuture = executor.submit(() ->
                postAi(user1, Map.of("actionType", "CHAT", "prompt", "Same slow question"), AIChatResponse.class)
            );
            assertThat(slowStarted.await(5, TimeUnit.SECONDS)).isTrue();

            // Duplicate identical in-flight prompt by user1 -> 429
            ResponseEntity<String> dupRes = postAi(user1, Map.of("actionType", "CHAT", "prompt", "Same slow question"), String.class);
            assertThat(dupRes.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
            assertThat(dupRes.getBody()).contains("already in progress");

            // Second concurrent user blocked by maxConcurrentRequests=1 -> 429
            ResponseEntity<String> concRes = postAi(user2, Map.of("actionType", "CHAT", "prompt", "Another question"), String.class);
            assertThat(concRes.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
            assertThat(concRes.getBody()).contains("maximum concurrent requests");

            releaseSlow.countDown();
            assertThat(firstFuture.get(5, TimeUnit.SECONDS).getStatusCode()).isEqualTo(HttpStatus.OK);
        } finally {
            releaseSlow.countDown();
            executor.shutdownNow();
        }

        // 4. Global daily limit & per-user daily limit enforcement
        stubMode.set(200);
        appProperties.getAi().setMaxConcurrentRequests(4);
        appProperties.getAi().setRateLimitPerMinute(50);
        appProperties.getAi().setGlobalRateLimitPerMinute(50);
        appProperties.getAi().setPerUserDailyLimit(2);
        appProperties.getAi().setGlobalDailyLimit(50);
        quotaManager.reset();

        assertThat(postAi(user1, Map.of("actionType", "CHAT", "prompt", "Daily 1"), AIChatResponse.class).getStatusCode())
            .isEqualTo(HttpStatus.OK);
        assertThat(postAi(user1, Map.of("actionType", "CHAT", "prompt", "Daily 2"), AIChatResponse.class).getStatusCode())
            .isEqualTo(HttpStatus.OK);
        ResponseEntity<String> dailyBlocked = postAi(user1, Map.of("actionType", "CHAT", "prompt", "Daily 3"), String.class);
        assertThat(dailyBlocked.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(dailyBlocked.getBody()).contains("Daily AI request limit reached");

        // Context size guard
        String hugeCode = "x".repeat(40_000);
        ResponseEntity<String> contextRejected = postAi(user2, Map.of(
            "actionType", "EXPLAIN_CODE",
            "selectedCode", hugeCode
        ), String.class);
        assertThat(contextRejected.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    private void configureGemini(String baseUrl) {
        appProperties.getAi().setProvider("gemini");
        appProperties.getAi().setApiKey("gem-secret-key-never-log");
        appProperties.getAi().setApiUrl(baseUrl);
    }

    private String geminiPayload(String text, int promptTokens, int completionTokens, int totalTokens) {
        try {
            return objectMapper.writeValueAsString(Map.of(
                "candidates", List.of(Map.of(
                    "content", Map.of("parts", List.of(Map.of("text", text)))
                )),
                "usageMetadata", Map.of(
                    "promptTokenCount", promptTokens,
                    "candidatesTokenCount", completionTokens,
                    "totalTokenCount", totalTokens
                )
            ));
        } catch (Exception ex) {
            throw new RuntimeException(ex);
        }
    }

    private void writeJson(com.sun.net.httpserver.HttpExchange exchange, int status, String json, String retryAfter)
        throws java.io.IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        if (retryAfter != null) {
            exchange.getResponseHeaders().set("Retry-After", retryAfter);
        }
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private String registerUser(String username) {
        ResponseEntity<AuthResponse> res = restTemplate.postForEntity(
            "/api/auth/register",
            Map.of(
                "username", username,
                "email", username + "@astrocode.dev",
                "password", "Password123!",
                "fullName", username
            ),
            AuthResponse.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return res.getBody().accessToken();
    }

    private <T> ResponseEntity<T> postAi(String token, Object body, Class<T> responseType) {
        HttpHeaders headers = authHeaders(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return restTemplate.exchange("/api/ai/chat", HttpMethod.POST, new HttpEntity<>(body, headers), responseType);
    }

    private HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }
}
