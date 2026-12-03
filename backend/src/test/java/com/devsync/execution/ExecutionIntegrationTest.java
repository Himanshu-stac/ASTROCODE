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
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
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

    private static final HttpServer MOCK_ONLINE_COMPILER;
    private static final int MOCK_PORT;
    private static final ObjectMapper STATIC_MAPPER = new ObjectMapper();
    private static volatile String mockBehavior = "NORMAL"; // NORMAL | TIMEOUT | UNAVAILABLE

    static {
        try {
            MOCK_ONLINE_COMPILER = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            MOCK_PORT = MOCK_ONLINE_COMPILER.getAddress().getPort();
            MOCK_ONLINE_COMPILER.createContext("/api/run-code-sync/", exchange -> {
                if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                    exchange.sendResponseHeaders(405, -1);
                    return;
                }
                if ("UNAVAILABLE".equals(mockBehavior)) {
                    byte[] err = "{\"error\":\"Service down\"}".getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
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
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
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

                Map<String, Object> payload = evaluateOnlineCompiler(compiler, code, input);
                byte[] resp = STATIC_MAPPER.writeValueAsBytes(payload);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, resp.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(resp);
                }
            });
            MOCK_ONLINE_COMPILER.start();
        } catch (IOException ex) {
            throw new IllegalStateException("Failed starting test OnlineCompiler HTTP server", ex);
        }
    }

    @AfterAll
    static void stopMockOnlineCompiler() {
        MOCK_ONLINE_COMPILER.stop(0);
    }

    @DynamicPropertySource
    static void registerOnlineCompilerProperties(DynamicPropertyRegistry registry) {
        registry.add("app.execution.rate-limit-per-minute", () -> 40);
        registry.add("app.online-compiler.api-url", () -> "http://127.0.0.1:" + MOCK_PORT);
        registry.add("app.online-compiler.api-key", () -> "test-onlinecompiler-key");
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
        appProperties.getOnlineCompiler().setApiUrl("http://127.0.0.1:" + MOCK_PORT);
        appProperties.getOnlineCompiler().setApiKey("test-onlinecompiler-key");
    }

    @Test
    void executesAllLanguagesHandlesErrorsTimeoutsHistoryAndSecurity() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String ownerToken = registerUser("exec_own_" + suffix, "exec_own_" + suffix + "@astrocode.dev", "Exec Owner");
        String outsiderToken = registerUser("exec_out_" + suffix, "exec_out_" + suffix + "@astrocode.dev", "Exec Outsider");

        ProjectResponse project = postForObject(
            ownerToken,
            "/api/projects",
            new CreateProjectRequest("ASTROCODE Runner " + suffix, "Execution test project", "java"),
            ProjectResponse.class
        );
        ProjectDetailResponse detail = getForObject(ownerToken, "/api/projects/" + project.id(), ProjectDetailResponse.class);
        UUID mainFileId = detail.files().stream().filter(f -> f.name().equals("Main.java")).findFirst().orElseThrow().id();

        // 1. Valid Java program with stdin via /api/executions
        ExecutionResponse javaRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(
                project.id(),
                mainFileId,
                "java",
                "public class Main { public static void main(String[] args) { System.out.println(\"Hello ASTROCODE\"); } }",
                "Alice"
            ),
            ExecutionResponse.class
        );
        assertThat(javaRes.status()).isEqualTo("Accepted");
        assertThat(javaRes.statusId()).isEqualTo(3);
        assertThat(javaRes.stdout()).isEqualTo("java:Alice\n");
        assertThat(javaRes.executionTime()).isEqualTo("0.028");
        assertThat(javaRes.memoryUsageKb()).isEqualTo(14208);
        assertThat(javaRes.memory()).isEqualTo(14208);
        assertThat(javaRes.timedOut()).isFalse();

        // 2. Java compilation error (check both compileOutput and normalized compileError)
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
        assertThat(javaCompileErr.compileError()).contains("Main.java:1: error: ';' expected");

        // 3. Python program via provider-independent /api/execution/run alias
        ExecutionResponse pyRes = postForObject(
            ownerToken,
            "/api/execution/run",
            new ExecutionRequest(project.id(), null, "python", "name = input()\nprint(f'Py:{name}')", "ASTROCODE"),
            ExecutionResponse.class
        );
        assertThat(pyRes.language()).isEqualTo("python");
        assertThat(pyRes.status()).isEqualTo("Accepted");
        assertThat(pyRes.stdout()).isEqualTo("python:ASTROCODE\n");

        // 4. C program
        ExecutionResponse cRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "c", "#include <stdio.h>\nint main(){printf(\"C-OK\");return 0;}", "c-in"),
            ExecutionResponse.class
        );
        assertThat(cRes.language()).isEqualTo("c");
        assertThat(cRes.status()).isEqualTo("Accepted");
        assertThat(cRes.stdout()).isEqualTo("c:c-in\n");

        // 5. C++ program
        ExecutionResponse cppRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "cpp", "#include <iostream>\nint main(){std::cout<<\"CPP-OK\";}", "cpp-in"),
            ExecutionResponse.class
        );
        assertThat(cppRes.language()).isEqualTo("cpp");
        assertThat(cppRes.status()).isEqualTo("Accepted");
        assertThat(cppRes.stdout()).isEqualTo("cpp:cpp-in\n");

        // 6. Infinite loop / Time Limit Exceeded
        ExecutionResponse tleRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "python", "while True:\n    pass", ""),
            ExecutionResponse.class
        );
        assertThat(tleRes.status()).isEqualTo("Time Limit Exceeded");
        assertThat(tleRes.statusId()).isEqualTo(5);
        assertThat(tleRes.timedOut()).isTrue();

        // 7. Runtime error (Python ZeroDivisionError)
        ExecutionResponse runtimeErrRes = postForObject(
            ownerToken,
            "/api/executions",
            new ExecutionRequest(project.id(), null, "python", "RUNTIME_ERROR print(1/0)", ""),
            ExecutionResponse.class
        );
        assertThat(runtimeErrRes.status()).contains("Runtime Error");
        assertThat(runtimeErrRes.stderr()).contains("ZeroDivisionError");

        // 8. Invalid input: unsupported language + unauthorized project + outsider reading history + empty code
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
        assertThat(historyRes.getBody()).hasSize(7);

        // 10. Provider timeout -> 504 Gateway Timeout
        mockBehavior = "TIMEOUT";
        ResponseEntity<String> timeoutRes = exchangeRaw(
            ownerToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(null, null, "python", "print(123)", "")
        );
        assertThat(timeoutRes.getStatusCode()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);

        // 11. Provider unavailable -> 503 Service Unavailable (credentials never leaked)
        mockBehavior = "UNAVAILABLE";
        ResponseEntity<String> unavailableRes = exchangeRaw(
            ownerToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(null, null, "python", "print(123)", "")
        );
        assertThat(unavailableRes.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(unavailableRes.getBody()).doesNotContain("test-onlinecompiler-key");

        // 12. Invalid provider API key -> 503 Service Unavailable (credentials never leaked)
        mockBehavior = "NORMAL";
        appProperties.getOnlineCompiler().setApiKey("wrong-secret-key");
        ResponseEntity<String> authFailRes = exchangeRaw(
            ownerToken,
            "/api/executions",
            HttpMethod.POST,
            new ExecutionRequest(null, null, "python", "print(1)", "")
        );
        assertThat(authFailRes.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(authFailRes.getBody()).doesNotContain("wrong-secret-key");
    }

    @Test
    void handlesConcurrentOnlineCompilerExecutionsCleanly() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String token = registerUser("exec_conc_" + suffix, "exec_conc_" + suffix + "@astrocode.dev", "Concurrent User");

        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Callable<ExecutionResponse>> tasks = new ArrayList<>();
            for (int i = 0; i < 6; i++) {
                final int idx = i;
                tasks.add(() -> postForObject(
                    token,
                    "/api/executions",
                    new ExecutionRequest(null, null, "python", "print(" + idx + ")", "run-" + idx),
                    ExecutionResponse.class
                ));
            }
            List<Future<ExecutionResponse>> futures = pool.invokeAll(tasks);
            for (int i = 0; i < futures.size(); i++) {
                ExecutionResponse res = futures.get(i).get();
                assertThat(res.status()).isEqualTo("Accepted");
                assertThat(res.stdout()).isEqualTo("python:run-" + i + "\n");
            }
        } finally {
            pool.shutdownNow();
        }
    }

    private static Map<String, Object> evaluateOnlineCompiler(String compiler, String code, String input) {
        if (code.contains("COMPILER_ERROR")) {
            return Map.of(
                "output", "",
                "error", "Main.java:1: error: ';' expected\n",
                "status", "compile_error",
                "exit_code", 1,
                "time", "0.015",
                "memory", 11200
            );
        }
        if (code.contains("while True")) {
            return Map.of(
                "output", "",
                "error", "Time limit exceeded",
                "status", "time_limit_exceeded",
                "exit_code", 124,
                "time", "5.001",
                "memory", 16384
            );
        }
        if (code.contains("RUNTIME_ERROR")) {
            return Map.of(
                "output", "",
                "error", "Traceback (most recent call last):\nZeroDivisionError: division by zero\n",
                "status", "error",
                "exit_code", 1,
                "time", "0.022",
                "memory", 12800
            );
        }
        String label = switch (compiler) {
            case "openjdk-25" -> "java";
            case "python-3.14" -> "python";
            case "gcc-15" -> "c";
            case "g++-15-cpp20" -> "cpp";
            default -> compiler;
        };
        return Map.of(
            "output", label + ":" + (input == null ? "" : input) + "\n",
            "error", "",
            "status", "success",
            "exit_code", 0,
            "time", "0.028",
            "memory", 14208
        );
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
