package com.devsync.execution;

import static org.assertj.core.api.Assertions.assertThat;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.common.config.AppProperties;
import com.devsync.execution.dto.ExecutionRequest;
import com.devsync.execution.dto.ExecutionResponse;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ExecutionIntegrationTest {

    private static final HttpServer MOCK_JUDGE0;
    private static final int MOCK_PORT;
    private static final ObjectMapper STATIC_MAPPER = new ObjectMapper();
    private static final Map<String, Map<String, Object>> SUBMISSIONS = new ConcurrentHashMap<>();
    private static final Map<String, AtomicInteger> POLL_COUNTS = new ConcurrentHashMap<>();
    private static volatile String mockBehavior = "NORMAL"; // NORMAL | TIMEOUT | UNAVAILABLE

    static {
        try {
            MOCK_JUDGE0 = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            MOCK_PORT = MOCK_JUDGE0.getAddress().getPort();
            MOCK_JUDGE0.createContext("/submissions", exchange -> {
                String method = exchange.getRequestMethod();
                String path = exchange.getRequestURI().getPath();

                if ("UNAVAILABLE".equals(mockBehavior)) {
                    byte[] err = "{\"message\":\"Service unavailable\"}".getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    exchange.sendResponseHeaders(503, err.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(err);
                    }
                    return;
                }

                if ("POST".equalsIgnoreCase(method) && "/submissions".equals(path)) {
                    String rapidKey = exchange.getRequestHeaders().getFirst("X-RapidAPI-Key");
                    if (!"test-judge0-secret-key".equals(rapidKey)) {
                        byte[] err = "{\"message\":\"Invalid API key\"}".getBytes(StandardCharsets.UTF_8);
                        exchange.sendResponseHeaders(401, err.length);
                        try (OutputStream os = exchange.getResponseBody()) {
                            os.write(err);
                        }
                        return;
                    }

                    byte[] bodyBytes = exchange.getRequestBody().readAllBytes();
                    JsonNode req = STATIC_MAPPER.readTree(bodyBytes);
                    int langId = req.path("language_id").asInt();
                    String sourceCode = decodeBase64(req.path("source_code").asText(""));
                    String stdin = decodeBase64(req.path("stdin").asText(""));

                    String token = UUID.randomUUID().toString();
                    SUBMISSIONS.put(token, evaluateSimulatedJudge0(langId, sourceCode, stdin));
                    POLL_COUNTS.put(token, new AtomicInteger(0));

                    byte[] resp = STATIC_MAPPER.writeValueAsBytes(Map.of("token", token));
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    exchange.sendResponseHeaders(201, resp.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(resp);
                    }
                    return;
                }

                if ("GET".equalsIgnoreCase(method) && path.startsWith("/submissions/")) {
                    String token = path.substring("/submissions/".length());
                    if ("TIMEOUT".equals(mockBehavior)) {
                        try {
                            Thread.sleep(2000);
                        } catch (InterruptedException ignored) {
                            Thread.currentThread().interrupt();
                        }
                    }

                    Map<String, Object> result = SUBMISSIONS.get(token);
                    int poll = POLL_COUNTS.computeIfAbsent(token, ignored -> new AtomicInteger(0)).incrementAndGet();
                    Map<String, Object> payload = (poll == 1 && !"TIMEOUT".equals(mockBehavior))
                        ? Map.of(
                            "token", token,
                            "status", Map.of("id", 2, "description", "Processing")
                        )
                        : buildCompletedPayload(token, result);

                    byte[] resp = STATIC_MAPPER.writeValueAsBytes(payload);
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    exchange.sendResponseHeaders(200, resp.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(resp);
                    }
                    return;
                }

                exchange.sendResponseHeaders(404, -1);
            });

            MOCK_JUDGE0.createContext("/api/run-code-sync/", exchange -> {
                if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                    exchange.sendResponseHeaders(405, -1);
                    return;
                }
                if ("UNAVAILABLE".equals(mockBehavior)) {
                    byte[] err = "{\"error\":\"Service down\"}".getBytes(StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(503, err.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(err);
                    }
                    return;
                }
                if ("TIMEOUT".equals(mockBehavior)) {
                    try {
                        Thread.sleep(2000);
                    } catch (InterruptedException ignored) {
                        Thread.currentThread().interrupt();
                    }
                }

                String auth = exchange.getRequestHeaders().getFirst("Authorization");
                if (!"test-onlinecompiler-key".equals(auth)) {
                    byte[] err = "{\"error\":\"Unauthorized\"}".getBytes(StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(401, err.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(err);
                    }
                    return;
                }

                JsonNode req = STATIC_MAPPER.readTree(exchange.getRequestBody().readAllBytes());
                String compiler = req.path("compiler").asText("");
                String code = req.path("code").asText("");
                String input = req.path("input").asText("");

                Map<String, Object> payload;
                if (code.contains("COMPILER_ERROR")) {
                    payload = Map.of(
                        "output", "",
                        "error", "Main.java:1: error: ';' expected\n",
                        "status", "compile_error",
                        "exit_code", 1,
                        "time", "0.015",
                        "memory", 11200
                    );
                } else {
                    payload = Map.of(
                        "output", compiler + ":" + input + "\n",
                        "error", "",
                        "status", "success",
                        "exit_code", 0,
                        "time", "0.028",
                        "memory", 14208
                    );
                }

                byte[] resp = STATIC_MAPPER.writeValueAsBytes(payload);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, resp.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(resp);
                }
            });
            MOCK_JUDGE0.start();
        } catch (IOException ex) {
            throw new IllegalStateException("Failed starting test Judge0 HTTP server", ex);
        }
    }

    @AfterAll
    static void stopMockJudge0() {
        MOCK_JUDGE0.stop(0);
    }

    @DynamicPropertySource
    static void registerJudge0Properties(DynamicPropertyRegistry registry) {
        registry.add("app.execution.provider", () -> "auto");
        registry.add("app.judge0.api-url", () -> "http://127.0.0.1:" + MOCK_PORT);
        registry.add("app.judge0.api-key", () -> "test-judge0-secret-key");
        registry.add("app.judge0.connect-timeout-ms", () -> 1500);
        registry.add("app.judge0.request-timeout-ms", () -> 1100);
        registry.add("app.judge0.poll-interval-ms", () -> 40);
        registry.add("app.judge0.rate-limit-per-minute", () -> 30);
        registry.add("app.online-compiler.api-url", () -> "http://127.0.0.1:" + MOCK_PORT);
        registry.add("app.online-compiler.api-key", () -> "");
        registry.add("app.online-compiler.connect-timeout-ms", () -> 1500);
        registry.add("app.online-compiler.request-timeout-ms", () -> 1100);
    }

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private AppProperties appProperties;

    @BeforeEach
    void resetMode() {
        mockBehavior = "NORMAL";
        SUBMISSIONS.clear();
        POLL_COUNTS.clear();
        appProperties.getExecution().setProvider("auto");
        appProperties.getJudge0().setApiUrl("http://127.0.0.1:" + MOCK_PORT);
        appProperties.getOnlineCompiler().setApiUrl("http://127.0.0.1:" + MOCK_PORT);
        appProperties.getOnlineCompiler().setApiKey("");
    }

    @Test
    void executesAllLanguagesHandlesErrorsTimeoutsHistoryAndSecurity() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String ownerToken = registerUser("exec_own_" + suffix, "exec_own_" + suffix + "@devsync.dev", "Exec Owner");
        String outsiderToken = registerUser("exec_out_" + suffix, "exec_out_" + suffix + "@devsync.dev", "Exec Outsider");

        ProjectResponse project = postForObject(
            ownerToken,
            "/api/projects",
            new CreateProjectRequest("Judge0 Runner " + suffix, "Phase 7 project", "java"),
            ProjectResponse.class
        );
        ProjectDetailResponse detail = getForObject(ownerToken, "/api/projects/" + project.id(), ProjectDetailResponse.class);
        UUID mainFileId = detail.files().stream().filter(f -> f.name().equals("Main.java")).findFirst().orElseThrow().id();

        // 1. Valid Java program with custom input
        ExecutionResponse javaRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(
                project.id(),
                mainFileId,
                "java",
                "public class Main { public static void main(String[] args) { System.out.println(\"Hello \" + args.length); } }",
                "Alice"
            ),
            ExecutionResponse.class
        );
        assertThat(javaRes.status()).isEqualTo("Accepted");
        assertThat(javaRes.statusId()).isEqualTo(3);
        assertThat(javaRes.stdout()).isEqualTo("Hello Alice\n");
        assertThat(javaRes.executionTime()).isEqualTo("0.042");
        assertThat(javaRes.memoryUsageKb()).isEqualTo(18432);
        assertThat(javaRes.timedOut()).isFalse();

        // 2. Java compilation error
        ExecutionResponse javaCompileErr = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(
                project.id(),
                null,
                "java",
                "public class Main { COMPILER_ERROR missing semicolon }",
                null
            ),
            ExecutionResponse.class
        );
        assertThat(javaCompileErr.status()).isEqualTo("Compilation Error");
        assertThat(javaCompileErr.statusId()).isEqualTo(6);
        assertThat(javaCompileErr.compileOutput()).contains("Main.java:1: error: ';' expected");

        // 3. Python program
        ExecutionResponse pyRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "python", "name = input()\nprint(f'Py:{name}')", "DevSync"),
            ExecutionResponse.class
        );
        assertThat(pyRes.language()).isEqualTo("python");
        assertThat(pyRes.status()).isEqualTo("Accepted");
        assertThat(pyRes.stdout()).isEqualTo("Py:DevSync\n");

        // 4. C program
        ExecutionResponse cRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "c", "#include <stdio.h>\nint main(){printf(\"C-OK\");return 0;}", ""),
            ExecutionResponse.class
        );
        assertThat(cRes.language()).isEqualTo("c");
        assertThat(cRes.status()).isEqualTo("Accepted");
        assertThat(cRes.stdout()).isEqualTo("C-OK");

        // 5. C++ program
        ExecutionResponse cppRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "cpp", "#include <iostream>\nint main(){std::cout<<\"CPP-OK\";}", ""),
            ExecutionResponse.class
        );
        assertThat(cppRes.language()).isEqualTo("cpp");
        assertThat(cppRes.status()).isEqualTo("Accepted");
        assertThat(cppRes.stdout()).isEqualTo("CPP-OK");

        // 6. Infinite loop -> Time Limit Exceeded
        ExecutionResponse infiniteRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "python", "while True:\n    pass", ""),
            ExecutionResponse.class
        );
        assertThat(infiniteRes.status()).isEqualTo("Time Limit Exceeded");
        assertThat(infiniteRes.statusId()).isEqualTo(5);
        assertThat(infiniteRes.timedOut()).isTrue();
        assertThat(infiniteRes.stderr()).contains("Time limit exceeded");

        // 7. Invalid input: unsupported language + unauthorized project + outsider accessing execution record
        ResponseEntity<String> badLang = exchangeRaw(
            ownerToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(project.id(), null, "cobol", "DISPLAY 'HI'.", "")
        );
        assertThat(badLang.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        ResponseEntity<String> outsiderProjectExec = exchangeRaw(
            outsiderToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(project.id(), null, "python", "print(1)", "")
        );
        assertThat(outsiderProjectExec.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        ResponseEntity<String> outsiderHistoryRead = exchangeRaw(
            outsiderToken,
            "/api/executions/" + javaRes.id(),
            HttpMethod.GET,
            null
        );
        assertThat(outsiderHistoryRead.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // 8. Empty source code -> 400 validation failed
        ResponseEntity<String> emptySource = exchangeRaw(
            ownerToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(project.id(), null, "java", "   ", "")
        );
        assertThat(emptySource.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(emptySource.getBody()).contains("Source code must not be empty");

        // 9. Execution history persisted in PostgreSQL
        ResponseEntity<List<ExecutionResponse>> historyRes = restTemplate.exchange(
            "/api/executions/history?projectId=" + project.id(),
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(ownerToken)),
            new ParameterizedTypeReference<>() {}
        );
        assertThat(historyRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(historyRes.getBody()).hasSize(6);

        // 10. API timeout -> 504 Gateway Timeout
        mockBehavior = "TIMEOUT";
        ResponseEntity<String> timeoutRes = exchangeRaw(
            ownerToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(null, null, "python", "print(123)", "")
        );
        assertThat(timeoutRes.getStatusCode()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);

        // 11. Judge0 unavailable -> 503 Service Unavailable (credentials never leaked)
        mockBehavior = "UNAVAILABLE";
        ResponseEntity<String> unavailableRes = exchangeRaw(
            ownerToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(null, null, "python", "print(123)", "")
        );
        assertThat(unavailableRes.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(unavailableRes.getBody()).doesNotContain("test-judge0-secret-key");
    }

    @Test
    void executesViaOnlineCompilerProviderAndHandlesErrors() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String userToken = registerUser("oc_user_" + suffix, "oc_user_" + suffix + "@devsync.dev", "OC User");

        appProperties.getExecution().setProvider("onlinecompiler");
        appProperties.getOnlineCompiler().setApiKey("test-onlinecompiler-key");

        ExecutionResponse javaRes = postForObject(
            userToken,
            "/api/executions",
            new ExecutionRequest(null, null, "java", "public class Main { public static void main(String[] a){} }", "World"),
            ExecutionResponse.class
        );
        assertThat(javaRes.status()).isEqualTo("Accepted");
        assertThat(javaRes.statusId()).isEqualTo(3);
        assertThat(javaRes.stdout()).isEqualTo("openjdk-25:World\n");
        assertThat(javaRes.executionTime()).isEqualTo("0.028");
        assertThat(javaRes.memoryUsageKb()).isEqualTo(14208);

        ExecutionResponse compileErr = postForObject(
            userToken,
            "/api/executions",
            new ExecutionRequest(null, null, "java", "public class Main { COMPILER_ERROR }", ""),
            ExecutionResponse.class
        );
        assertThat(compileErr.status()).isEqualTo("Compilation Error");
        assertThat(compileErr.statusId()).isEqualTo(6);
        assertThat(compileErr.compileOutput()).contains("Main.java:1: error");

        mockBehavior = "TIMEOUT";
        ResponseEntity<String> timeoutRes = exchangeRaw(
            userToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(null, null, "python", "print(1)", "")
        );
        assertThat(timeoutRes.getStatusCode()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);

        mockBehavior = "NORMAL";
        appProperties.getOnlineCompiler().setApiKey("wrong-key");
        ResponseEntity<String> authFailRes = exchangeRaw(
            userToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(null, null, "python", "print(1)", "")
        );
        assertThat(authFailRes.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(authFailRes.getBody()).doesNotContain("wrong-key");
    }

    private static Map<String, Object> evaluateSimulatedJudge0(int langId, String code, String stdin) {
        if (code.contains("COMPILER_ERROR")) {
            return Map.of(
                "statusId", 6,
                "statusDesc", "Compilation Error",
                "compileOutput", "Main.java:1: error: ';' expected\n",
                "stderr", "",
                "stdout", "",
                "time", "0.010",
                "memory", 10240
            );
        }
        if (code.contains("while True")) {
            return Map.of(
                "statusId", 5,
                "statusDesc", "Time Limit Exceeded",
                "compileOutput", "",
                "stderr", "Time limit exceeded (wall time 10.0s)",
                "stdout", "",
                "time", "5.001",
                "memory", 16384
            );
        }
        String out = switch (langId) {
            case 91 -> "Hello " + (stdin == null ? "" : stdin) + "\n";
            case 100 -> "Py:" + (stdin == null ? "" : stdin) + "\n";
            case 103 -> "C-OK";
            case 105 -> "CPP-OK";
            default -> "";
        };
        return Map.of(
            "statusId", 3,
            "statusDesc", "Accepted",
            "compileOutput", "",
            "stderr", "",
            "stdout", out,
            "time", "0.042",
            "memory", 18432
        );
    }

    private static Map<String, Object> buildCompletedPayload(String token, Map<String, Object> res) {
        return Map.of(
            "token", token,
            "stdout", encodeBase64((String) res.get("stdout")),
            "stderr", encodeBase64((String) res.get("stderr")),
            "compile_output", encodeBase64((String) res.get("compileOutput")),
            "time", res.get("time"),
            "memory", res.get("memory"),
            "status", Map.of("id", res.get("statusId"), "description", res.get("statusDesc"))
        );
    }

    private static String encodeBase64(String raw) {
        return Base64.getEncoder().encodeToString((raw != null ? raw : "").getBytes(StandardCharsets.UTF_8));
    }

    private static String decodeBase64(String encoded) {
        if (encoded == null || encoded.isBlank()) return "";
        return new String(Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8);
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
        ResponseEntity<T> res = restTemplate.exchange(
            path,
            HttpMethod.POST,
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
}
