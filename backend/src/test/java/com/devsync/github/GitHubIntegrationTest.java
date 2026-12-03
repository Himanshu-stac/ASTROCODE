package com.devsync.github;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.common.config.AppProperties;
import com.devsync.github.dto.GitHubAuthorizeUrlDto;
import com.devsync.github.dto.GitHubBranchDto;
import com.devsync.github.dto.GitHubFilePreviewDto;
import com.devsync.github.dto.GitHubProjectStateDto;
import com.devsync.github.dto.GitHubPushResponse;
import com.devsync.github.dto.GitHubRepoDto;
import com.devsync.github.dto.GitHubStatusDto;
import com.devsync.github.dto.GitHubTreeEntryDto;
import com.devsync.github.dto.ImportRepositoryResponse;
import com.devsync.github.model.GitHubConnection;
import com.devsync.github.model.GitHubConnectionStatus;
import com.devsync.github.repository.GitHubConnectionRepository;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectFileResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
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
import java.util.concurrent.atomic.AtomicBoolean;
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
class GitHubIntegrationTest {

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppProperties appProperties;

    @Autowired
    private GitHubConnectionRepository connectionRepository;

    private HttpServer mockGitHubServer;

    @AfterEach
    void tearDown() {
        appProperties.getGithub().setClientId("");
        appProperties.getGithub().setClientSecret("");
        appProperties.getGithub().setOauthBaseUrl("https://github.com");
        appProperties.getGithub().setApiBaseUrl("https://api.github.com");
        if (mockGitHubServer != null) {
            mockGitHubServer.stop(0);
            mockGitHubServer = null;
        }
    }

    @Test
    void supportsFullGitHubOAuthImportBrowsePushAndRevokedCredentialHandling() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        AuthResponse alice = registerUser("ghalice_" + suffix);
        AuthResponse bob = registerUser("ghbob_" + suffix);

        // 1. Unconfigured OAuth must NOT simulate success -> returns 503
        ResponseEntity<String> unconfiguredRes = restTemplate.exchange(
            "/api/github/oauth/authorize-url",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            String.class
        );
        assertThat(unconfiguredRes.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);

        // 2. Start embedded HTTP server modeling real GitHub OAuth & REST API v3 endpoints
        String expectedToken = "gho_live_secret_token_" + suffix;
        AtomicBoolean tokenRevoked = new AtomicBoolean(false);
        AtomicReference<String> pushedMessage = new AtomicReference<>();
        AtomicReference<String> pushedBlobContent = new AtomicReference<>();
        AtomicReference<String> currentHeadSha = new AtomicReference<>("1111111111111111111111111111111111111111");
        Map<String, String> repoFiles = new ConcurrentHashMap<>();
        repoFiles.put("README.md", "# ASTROCODE Sample Repo\nImported from GitHub.\n");
        repoFiles.put("src/App.java", "public class App {\n    public static int sum(int a, int b) { return a + b; }\n}\n");
        AtomicInteger commitSeq = new AtomicInteger(1);

        mockGitHubServer = HttpServer.create(new InetSocketAddress(0), 0);
        mockGitHubServer.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            String method = exchange.getRequestMethod();

            if ("POST".equals(method) && "/login/oauth/access_token".equals(path)) {
                String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                JsonNode json = objectMapper.readTree(reqBody);
                assertThat(json.path("client_id").asText()).isEqualTo("gh-client-test");
                assertThat(json.path("client_secret").asText()).isEqualTo("gh-secret-test");
                assertThat(json.path("code").asText()).isEqualTo("oauth-code-123");
                sendJson(exchange, 200, Map.of(
                    "access_token", expectedToken,
                    "scope", "repo",
                    "token_type", "bearer"
                ));
                return;
            }

            String authHeader = exchange.getRequestHeaders().getFirst("Authorization");
            if (!("Bearer " + expectedToken).equals(authHeader) || tokenRevoked.get()) {
                sendJson(exchange, 401, Map.of("message", "Bad credentials"));
                return;
            }

            if ("GET".equals(method) && "/user".equals(path)) {
                sendJson(exchange, 200, Map.of(
                    "id", 9001,
                    "login", "octo-dev",
                    "avatar_url", "https://avatars.example.com/u/9001",
                    "html_url", "https://github.com/octo-dev"
                ));
            } else if ("GET".equals(method) && "/user/repos".equals(path)) {
                sendJson(exchange, 200, List.of(Map.of(
                    "id", 7701,
                    "name", "algo-kit",
                    "full_name", "octo-dev/algo-kit",
                    "owner", Map.of("login", "octo-dev"),
                    "description", "Algorithms toolkit",
                    "private", false,
                    "default_branch", "main",
                    "language", "Java",
                    "html_url", "https://github.com/octo-dev/algo-kit",
                    "updated_at", "2026-12-02T10:00:00Z"
                )));
            } else if ("GET".equals(method) && "/repos/octo-dev/algo-kit".equals(path)) {
                sendJson(exchange, 200, Map.of(
                    "id", 7701,
                    "name", "algo-kit",
                    "full_name", "octo-dev/algo-kit",
                    "owner", Map.of("login", "octo-dev"),
                    "description", "Algorithms toolkit",
                    "private", false,
                    "default_branch", "main",
                    "language", "Java",
                    "html_url", "https://github.com/octo-dev/algo-kit",
                    "updated_at", "2026-12-02T10:00:00Z"
                ));
            } else if ("GET".equals(method) && "/repos/octo-dev/algo-kit/branches".equals(path)) {
                sendJson(exchange, 200, List.of(
                    Map.of("name", "main", "commit", Map.of("sha", currentHeadSha.get()), "protected", false),
                    Map.of("name", "feature/tests", "commit", Map.of("sha", "2222222222222222222222222222222222222222"), "protected", false)
                ));
            } else if ("GET".equals(method) && path.startsWith("/repos/octo-dev/algo-kit/git/trees/")) {
                sendJson(exchange, 200, Map.of(
                    "tree", List.of(
                        Map.of("path", "src", "type", "tree", "size", 0, "sha", "tree-src"),
                        Map.of("path", "README.md", "type", "blob", "size", repoFiles.get("README.md").length(), "sha", "blob-readme"),
                        Map.of("path", "src/App.java", "type", "blob", "size", repoFiles.get("src/App.java").length(), "sha", "blob-app")
                    )
                ));
            } else if ("GET".equals(method) && path.startsWith("/repos/octo-dev/algo-kit/contents/")) {
                String filePath = path.substring("/repos/octo-dev/algo-kit/contents/".length());
                String content = repoFiles.getOrDefault(filePath, "");
                String b64 = Base64.getEncoder().encodeToString(content.getBytes(StandardCharsets.UTF_8));
                sendJson(exchange, 200, Map.of(
                    "path", filePath,
                    "sha", "blob-" + filePath.hashCode(),
                    "size", content.length(),
                    "encoding", "base64",
                    "content", b64
                ));
            } else if ("GET".equals(method) && "/repos/octo-dev/algo-kit/commits".equals(path)) {
                sendJson(exchange, 200, List.of(Map.of(
                    "sha", currentHeadSha.get(),
                    "html_url", "https://github.com/octo-dev/algo-kit/commit/" + currentHeadSha.get(),
                    "commit", Map.of(
                        "message", pushedMessage.get() != null ? pushedMessage.get() : "Initial commit",
                        "author", Map.of("name", "Octo Dev", "date", "2026-12-02T11:00:00Z")
                    ),
                    "author", Map.of("login", "octo-dev")
                )));
            } else if ("GET".equals(method) && path.startsWith("/repos/octo-dev/algo-kit/git/ref/heads/")) {
                sendJson(exchange, 200, Map.of("object", Map.of("sha", currentHeadSha.get())));
            } else if ("GET".equals(method) && path.startsWith("/repos/octo-dev/algo-kit/git/commits/")) {
                sendJson(exchange, 200, Map.of("sha", currentHeadSha.get(), "tree", Map.of("sha", "basetree-1")));
            } else if ("POST".equals(method) && "/repos/octo-dev/algo-kit/git/blobs".equals(path)) {
                JsonNode body = objectMapper.readTree(exchange.getRequestBody().readAllBytes());
                pushedBlobContent.set(body.path("content").asText());
                sendJson(exchange, 201, Map.of("sha", "newblob-" + commitSeq.get()));
            } else if ("POST".equals(method) && "/repos/octo-dev/algo-kit/git/trees".equals(path)) {
                sendJson(exchange, 201, Map.of("sha", "newtree-" + commitSeq.get()));
            } else if ("POST".equals(method) && "/repos/octo-dev/algo-kit/git/commits".equals(path)) {
                JsonNode body = objectMapper.readTree(exchange.getRequestBody().readAllBytes());
                pushedMessage.set(body.path("message").asText());
                String nextSha = "999999999999999999999999999999999999990" + commitSeq.incrementAndGet();
                currentHeadSha.set(nextSha);
                sendJson(exchange, 201, Map.of(
                    "sha", nextSha,
                    "html_url", "https://github.com/octo-dev/algo-kit/commit/" + nextSha
                ));
            } else if ("PATCH".equals(method) && path.startsWith("/repos/octo-dev/algo-kit/git/refs/heads/")) {
                sendJson(exchange, 200, Map.of("ref", "refs/heads/main", "object", Map.of("sha", currentHeadSha.get())));
            } else {
                sendJson(exchange, 404, Map.of("message", "Not found: " + method + " " + path));
            }
        });
        mockGitHubServer.start();

        String mockBase = "http://localhost:" + mockGitHubServer.getAddress().getPort();
        appProperties.getGithub().setClientId("gh-client-test");
        appProperties.getGithub().setClientSecret("gh-secret-test");
        appProperties.getGithub().setOauthBaseUrl(mockBase);
        appProperties.getGithub().setApiBaseUrl(mockBase);

        // 3. OAuth authorize URL & state CSRF protection
        ResponseEntity<GitHubAuthorizeUrlDto> authUrlRes = restTemplate.exchange(
            "/api/github/oauth/authorize-url",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            GitHubAuthorizeUrlDto.class
        );
        assertThat(authUrlRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        String state = authUrlRes.getBody().state();
        assertThat(authUrlRes.getBody().authorizeUrl()).contains("client_id=gh-client-test");

        // Bob cannot redeem Alice's state
        ResponseEntity<String> bobHijack = restTemplate.exchange(
            "/api/github/oauth/callback",
            HttpMethod.POST,
            jsonEntity(bob.accessToken(), Map.of("code", "oauth-code-123", "state", state)),
            String.class
        );
        assertThat(bobHijack.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Alice completes OAuth callback; response never exposes token & DB stores AES-GCM encrypted ciphertext
        ResponseEntity<String> callbackRaw = restTemplate.exchange(
            "/api/github/oauth/callback",
            HttpMethod.POST,
            jsonEntity(alice.accessToken(), Map.of("code", "oauth-code-123", "state", state)),
            String.class
        );
        assertThat(callbackRaw.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(callbackRaw.getBody()).doesNotContain(expectedToken);
        GitHubStatusDto connStatus = objectMapper.readValue(callbackRaw.getBody(), GitHubStatusDto.class);
        assertThat(connStatus.connected()).isTrue();
        assertThat(connStatus.githubUsername()).isEqualTo("octo-dev");

        GitHubConnection stored = connectionRepository.findByUserId(alice.user().id()).orElseThrow();
        assertThat(stored.getEncryptedAccessToken()).doesNotContain(expectedToken);

        // 4. List repos, browse tree & preview file
        ResponseEntity<GitHubRepoDto[]> reposRes = restTemplate.exchange(
            "/api/github/repositories",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            GitHubRepoDto[].class
        );
        assertThat(reposRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(reposRes.getBody()).extracting(GitHubRepoDto::fullName).containsExactly("octo-dev/algo-kit");

        ResponseEntity<GitHubTreeEntryDto[]> treeRes = restTemplate.exchange(
            "/api/github/repositories/octo-dev/algo-kit/tree?branch=main",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            GitHubTreeEntryDto[].class
        );
        assertThat(treeRes.getBody()).extracting(GitHubTreeEntryDto::path).contains("README.md", "src/App.java");

        ResponseEntity<GitHubFilePreviewDto> previewRes = restTemplate.exchange(
            "/api/github/repositories/octo-dev/algo-kit/file?path=src/App.java&branch=main",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            GitHubFilePreviewDto.class
        );
        assertThat(previewRes.getBody().content()).contains("public class App");

        // 5. Import repository into ASTROCODE project
        ResponseEntity<ImportRepositoryResponse> importRes = restTemplate.exchange(
            "/api/github/repositories/import",
            HttpMethod.POST,
            jsonEntity(alice.accessToken(), Map.of(
                "owner", "octo-dev",
                "repo", "algo-kit",
                "branch", "main",
                "projectName", "Algo Kit ASTROCODE"
            )),
            ImportRepositoryResponse.class
        );
        assertThat(importRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(importRes.getBody().importedFiles()).isEqualTo(2);
        UUID projectId = importRes.getBody().project().id();

        ResponseEntity<ProjectDetailResponse> projDetail = restTemplate.exchange(
            "/api/projects/" + projectId,
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            ProjectDetailResponse.class
        );
        List<ProjectFileResponse> files = projDetail.getBody().files();
        ProjectFileResponse appJava = files.stream()
            .filter(f -> "App.java".equals(f.name()))
            .findFirst()
            .orElseThrow();

        // 6. Modify App.java in ASTROCODE & switch branch -> commit & push to GitHub
        ResponseEntity<ProjectFileResponse> updateRes = restTemplate.exchange(
            "/api/files/" + appJava.id(),
            HttpMethod.PUT,
            jsonEntity(alice.accessToken(), Map.of("content", "public class App { int v = 2; }\n")),
            ProjectFileResponse.class
        );
        assertThat(updateRes.getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<GitHubProjectStateDto> branchRes = restTemplate.exchange(
            "/api/github/projects/" + projectId + "/branch",
            HttpMethod.PUT,
            jsonEntity(alice.accessToken(), Map.of("branch", "feature/tests", "pullFiles", false)),
            GitHubProjectStateDto.class
        );
        assertThat(branchRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(branchRes.getBody().link().activeBranch()).isEqualTo("feature/tests");
        assertThat(branchRes.getBody().branches()).extracting(GitHubBranchDto::name).contains("main", "feature/tests");

        ResponseEntity<GitHubPushResponse> pushRes = restTemplate.exchange(
            "/api/github/projects/" + projectId + "/push",
            HttpMethod.POST,
            jsonEntity(alice.accessToken(), Map.of(
                "message", "feat: update App to v2 from ASTROCODE",
                "branch", "feature/tests",
                "fileIds", List.of(appJava.id())
            )),
            GitHubPushResponse.class
        );
        assertThat(pushRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(pushRes.getBody().filesCommitted()).isEqualTo(1);
        assertThat(pushedMessage.get()).isEqualTo("feat: update App to v2 from ASTROCODE");
        assertThat(pushedBlobContent.get()).contains("int v = 2;");

        // 7. Revoked GitHub token detection marks connection REVOKED and returns 401
        tokenRevoked.set(true);
        ResponseEntity<String> revokedRes = restTemplate.exchange(
            "/api/github/repositories",
            HttpMethod.GET,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            String.class
        );
        assertThat(revokedRes.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        GitHubConnection revokedConn = connectionRepository.findByUserId(alice.user().id()).orElseThrow();
        assertThat(revokedConn.getStatus()).isEqualTo(GitHubConnectionStatus.REVOKED);

        // 8. Disconnect deletes stored GitHub connection
        ResponseEntity<Void> disconnectRes = restTemplate.exchange(
            "/api/github/connection",
            HttpMethod.DELETE,
            new HttpEntity<>(authHeaders(alice.accessToken())),
            Void.class
        );
        assertThat(disconnectRes.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(connectionRepository.findByUserId(alice.user().id())).isEmpty();
    }

    private AuthResponse registerUser(String username) {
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
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }

    private HttpEntity<Object> jsonEntity(String token, Object body) {
        HttpHeaders headers = authHeaders(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return new HttpEntity<>(body, headers);
    }

    private void sendJson(HttpExchange exchange, int status, Object payload) throws IOException {
        byte[] bytes = objectMapper.writeValueAsString(payload).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }
}
