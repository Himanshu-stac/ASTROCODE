package com.devsync.github.client;

import com.devsync.common.config.AppProperties;
import com.devsync.github.dto.GitHubBranchDto;
import com.devsync.github.dto.GitHubCommitDto;
import com.devsync.github.dto.GitHubFilePreviewDto;
import com.devsync.github.dto.GitHubPushResponse;
import com.devsync.github.dto.GitHubRepoDto;
import com.devsync.github.dto.GitHubTreeEntryDto;
import com.devsync.github.exception.GitHubIntegrationException;
import com.devsync.project.service.ProjectFileService;
import com.fasterxml.jackson.databind.JsonNode;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Component
public class GitHubApiClient {

    private static final Logger log = LoggerFactory.getLogger(GitHubApiClient.class);

    public record GitHubOAuthToken(String accessToken, String scope, String tokenType) {}

    public record GitHubUserProfile(long id, String login, String avatarUrl, String htmlUrl) {}

    public static class GitHubTokenUnauthorizedException extends RuntimeException {
        public GitHubTokenUnauthorizedException(String message) {
            super(message);
        }
    }

    private final AppProperties appProperties;
    private final RestClient.Builder restClientBuilder;

    public GitHubApiClient(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        this.appProperties = appProperties;
        this.restClientBuilder = restClientBuilder;
    }

    public GitHubOAuthToken exchangeCodeForToken(String code, String redirectUri) {
        AppProperties.GitHub cfg = appProperties.getGithub();
        if (!isOAuthConfigured()) {
            throw new GitHubIntegrationException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "GitHub OAuth is not configured on the backend (set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET)."
            );
        }

        String url = normalizeBaseUrl(cfg.getOauthBaseUrl()) + "/login/oauth/access_token";
        Map<String, String> body = new LinkedHashMap<>();
        body.put("client_id", cfg.getClientId().trim());
        body.put("client_secret", cfg.getClientSecret().trim());
        body.put("code", code);
        body.put("redirect_uri", redirectUri);

        RestClient client = createClient();
        JsonNode json = executeSafely(() ->
            client.post()
                .uri(url)
                .contentType(MediaType.APPLICATION_JSON)
                .header("Accept", "application/json")
                .body(body)
                .retrieve()
                .body(JsonNode.class)
        );

        if (json == null || json.hasNonNull("error")) {
            String errDesc = json != null
                ? json.path("error_description").asText(json.path("error").asText("GitHub OAuth failed"))
                : "Empty response from GitHub OAuth endpoint";
            throw new GitHubIntegrationException(HttpStatus.BAD_REQUEST, "GitHub OAuth error: " + errDesc);
        }

        String accessToken = json.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new GitHubIntegrationException(
                HttpStatus.BAD_GATEWAY,
                "GitHub OAuth response did not include an access token."
            );
        }
        return new GitHubOAuthToken(
            accessToken,
            json.path("scope").asText(cfg.getScopes()),
            json.path("token_type").asText("bearer")
        );
    }

    public GitHubUserProfile getAuthenticatedUser(String token) {
        JsonNode node = getJson(token, "/user");
        return new GitHubUserProfile(
            node.path("id").asLong(),
            node.path("login").asText(),
            node.path("avatar_url").asText(null),
            node.path("html_url").asText(null)
        );
    }

    public List<GitHubRepoDto> listUserRepositories(String token, String query) {
        JsonNode array = getJson(token, "/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator");
        List<GitHubRepoDto> repos = new ArrayList<>();
        if (array != null && array.isArray()) {
            String needle = query != null ? query.trim().toLowerCase() : "";
            for (JsonNode r : array) {
                GitHubRepoDto dto = toRepoDto(r);
                if (needle.isEmpty()
                    || dto.fullName().toLowerCase().contains(needle)
                    || (dto.description() != null && dto.description().toLowerCase().contains(needle))) {
                    repos.add(dto);
                }
            }
        }
        return repos;
    }

    public GitHubRepoDto getRepository(String token, String owner, String repo) {
        JsonNode r = getJson(token, "/repos/" + encodeSegment(owner) + "/" + encodeSegment(repo));
        return toRepoDto(r);
    }

    public List<GitHubBranchDto> listBranches(String token, String owner, String repo) {
        JsonNode array = getJson(
            token,
            "/repos/" + encodeSegment(owner) + "/" + encodeSegment(repo) + "/branches?per_page=100"
        );
        List<GitHubBranchDto> branches = new ArrayList<>();
        if (array != null && array.isArray()) {
            for (JsonNode b : array) {
                branches.add(new GitHubBranchDto(
                    b.path("name").asText(),
                    b.path("commit").path("sha").asText(""),
                    b.path("protected").asBoolean(false)
                ));
            }
        }
        return branches;
    }

    public List<GitHubTreeEntryDto> getRecursiveTree(String token, String owner, String repo, String branch) {
        JsonNode root = getJson(
            token,
            "/repos/" + encodeSegment(owner) + "/" + encodeSegment(repo)
                + "/git/trees/" + encodeSegment(branch) + "?recursive=1"
        );
        List<GitHubTreeEntryDto> entries = new ArrayList<>();
        JsonNode tree = root != null ? root.path("tree") : null;
        if (tree != null && tree.isArray()) {
            for (JsonNode item : tree) {
                entries.add(new GitHubTreeEntryDto(
                    item.path("path").asText(),
                    item.path("type").asText(),
                    item.path("size").asLong(0L),
                    item.path("sha").asText("")
                ));
            }
        }
        return entries;
    }

    public GitHubFilePreviewDto getFileContent(String token, String owner, String repo, String filePath, String branch) {
        String encodedPath = encodePathSegments(filePath);
        String refQuery = (branch != null && !branch.isBlank()) ? "?ref=" + encodeQuery(branch) : "";
        JsonNode node = getJson(
            token,
            "/repos/" + encodeSegment(owner) + "/" + encodeSegment(repo) + "/contents/" + encodedPath + refQuery
        );

        String encoding = node.path("encoding").asText("");
        String rawContent = node.path("content").asText("");
        String decoded;
        if ("base64".equalsIgnoreCase(encoding) && !rawContent.isBlank()) {
            String cleaned = rawContent.replace("\n", "").replace("\r", "");
            byte[] bytes = Base64.getDecoder().decode(cleaned);
            decoded = new String(bytes, StandardCharsets.UTF_8);
        } else {
            decoded = rawContent;
        }
        String fileName = filePath.contains("/") ? filePath.substring(filePath.lastIndexOf('/') + 1) : filePath;
        return new GitHubFilePreviewDto(
            filePath,
            branch,
            node.path("sha").asText(""),
            node.path("size").asLong(decoded.getBytes(StandardCharsets.UTF_8).length),
            decoded,
            ProjectFileService.inferLanguageFromFilename(fileName)
        );
    }

    public List<GitHubCommitDto> listCommits(String token, String owner, String repo, String branch) {
        String refQuery = (branch != null && !branch.isBlank()) ? "?sha=" + encodeQuery(branch) + "&per_page=20" : "?per_page=20";
        JsonNode array = getJson(
            token,
            "/repos/" + encodeSegment(owner) + "/" + encodeSegment(repo) + "/commits" + refQuery
        );
        List<GitHubCommitDto> commits = new ArrayList<>();
        if (array != null && array.isArray()) {
            for (JsonNode item : array) {
                String sha = item.path("sha").asText("");
                String shortSha = sha.length() >= 7 ? sha.substring(0, 7) : sha;
                JsonNode commitNode = item.path("commit");
                JsonNode authorNode = commitNode.path("author");
                commits.add(new GitHubCommitDto(
                    sha,
                    shortSha,
                    commitNode.path("message").asText(""),
                    authorNode.path("name").asText("GitHub User"),
                    item.path("author").path("login").asText(null),
                    authorNode.path("date").asText(null),
                    item.path("html_url").asText(null)
                ));
            }
        }
        return commits;
    }

    public GitHubPushResponse commitAndPushFiles(
        String token,
        String owner,
        String repo,
        String branch,
        String commitMessage,
        Map<String, String> filesByPath
    ) {
        String repoBase = "/repos/" + encodeSegment(owner) + "/" + encodeSegment(repo);

        // 1. Resolve current branch HEAD commit + base tree
        JsonNode refNode = getJson(token, repoBase + "/git/ref/heads/" + encodePathSegments(branch));
        String headCommitSha = refNode.path("object").path("sha").asText("");
        if (headCommitSha.isBlank()) {
            throw new GitHubIntegrationException(
                HttpStatus.NOT_FOUND,
                "Target branch '" + branch + "' does not exist or has no commits yet."
            );
        }
        JsonNode headCommit = getJson(token, repoBase + "/git/commits/" + headCommitSha);
        String baseTreeSha = headCommit.path("tree").path("sha").asText("");

        // 2. Create Git blobs for each file in the commit
        List<Map<String, Object>> treeItems = new ArrayList<>();
        for (Map.Entry<String, String> entry : filesByPath.entrySet()) {
            JsonNode blobRes = postJson(
                token,
                repoBase + "/git/blobs",
                Map.of("content", entry.getValue(), "encoding", "utf-8")
            );
            String blobSha = blobRes.path("sha").asText("");
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("path", entry.getKey());
            item.put("mode", "100644");
            item.put("type", "blob");
            item.put("sha", blobSha);
            treeItems.add(item);
        }

        // 3. Create new tree based on current branch tree
        Map<String, Object> treeBody = new LinkedHashMap<>();
        treeBody.put("base_tree", baseTreeSha);
        treeBody.put("tree", treeItems);
        JsonNode newTree = postJson(token, repoBase + "/git/trees", treeBody);
        String newTreeSha = newTree.path("sha").asText("");

        // 4. Create commit object
        JsonNode newCommit = postJson(
            token,
            repoBase + "/git/commits",
            Map.of(
                "message", commitMessage,
                "tree", newTreeSha,
                "parents", List.of(headCommitSha)
            )
        );
        String newCommitSha = newCommit.path("sha").asText("");
        String htmlUrl = newCommit.path("html_url").asText(
            "https://github.com/" + owner + "/" + repo + "/commit/" + newCommitSha
        );

        // 5. Fast-forward branch ref
        patchJson(
            token,
            repoBase + "/git/refs/heads/" + encodePathSegments(branch),
            Map.of("sha", newCommitSha, "force", false)
        );

        String shortSha = newCommitSha.length() >= 7 ? newCommitSha.substring(0, 7) : newCommitSha;
        return new GitHubPushResponse(
            newCommitSha,
            shortSha,
            branch,
            commitMessage,
            htmlUrl,
            filesByPath.size()
        );
    }

    public boolean isOAuthConfigured() {
        AppProperties.GitHub cfg = appProperties.getGithub();
        return cfg.getClientId() != null && !cfg.getClientId().isBlank()
            && cfg.getClientSecret() != null && !cfg.getClientSecret().isBlank();
    }

    private JsonNode getJson(String token, String pathAndQuery) {
        String uri = normalizeBaseUrl(appProperties.getGithub().getApiBaseUrl()) + pathAndQuery;
        RestClient client = createClient();
        return executeSafely(() ->
            client.get()
                .uri(URI.create(uri))
                .header("Authorization", "Bearer " + token)
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .retrieve()
                .body(JsonNode.class)
        );
    }

    private JsonNode postJson(String token, String path, Object body) {
        String uri = normalizeBaseUrl(appProperties.getGithub().getApiBaseUrl()) + path;
        RestClient client = createClient();
        return executeSafely(() ->
            client.post()
                .uri(URI.create(uri))
                .contentType(MediaType.APPLICATION_JSON)
                .header("Authorization", "Bearer " + token)
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .body(body)
                .retrieve()
                .body(JsonNode.class)
        );
    }

    private JsonNode patchJson(String token, String path, Object body) {
        String uri = normalizeBaseUrl(appProperties.getGithub().getApiBaseUrl()) + path;
        RestClient client = createClient();
        return executeSafely(() ->
            client.patch()
                .uri(URI.create(uri))
                .contentType(MediaType.APPLICATION_JSON)
                .header("Authorization", "Bearer " + token)
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .body(body)
                .retrieve()
                .body(JsonNode.class)
        );
    }

    private RestClient createClient() {
        AppProperties.GitHub cfg = appProperties.getGithub();
        java.net.http.HttpClient httpClient = java.net.http.HttpClient.newBuilder()
            .connectTimeout(java.time.Duration.ofMillis(Math.max(500, cfg.getConnectTimeoutMs())))
            .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(java.time.Duration.ofMillis(Math.max(1000, cfg.getRequestTimeoutMs())));
        return restClientBuilder.requestFactory(factory).build();
    }

    private <T> T executeSafely(Supplier<T> call) {
        try {
            return call.get();
        } catch (GitHubIntegrationException | GitHubTokenUnauthorizedException ex) {
            throw ex;
        } catch (RestClientResponseException ex) {
            int code = ex.getStatusCode().value();
            log.warn("GitHub API rejected request with HTTP status {}", code);
            if (code == 401) {
                throw new GitHubTokenUnauthorizedException(
                    "GitHub access token has expired or been revoked. Reconnect your GitHub account."
                );
            }
            if (code == 403) {
                throw new GitHubIntegrationException(
                    HttpStatus.FORBIDDEN,
                    "GitHub API denied permission (insufficient OAuth scope or API rate limit exceeded)."
                );
            }
            if (code == 404) {
                throw new GitHubIntegrationException(
                    HttpStatus.NOT_FOUND,
                    "GitHub repository, branch, or file was not found."
                );
            }
            if (code == 409 || code == 422) {
                throw new GitHubIntegrationException(
                    HttpStatus.CONFLICT,
                    "GitHub rejected the push or update (branch out of date or invalid ref)."
                );
            }
            throw new GitHubIntegrationException(
                HttpStatus.BAD_GATEWAY,
                "GitHub API returned an unexpected error (HTTP " + code + ")."
            );
        } catch (RestClientException ex) {
            if (isTimeout(ex)) {
                throw new GitHubIntegrationException(
                    HttpStatus.GATEWAY_TIMEOUT,
                    "GitHub API request timed out."
                );
            }
            log.warn("GitHub API unreachable: {}", ex.getClass().getSimpleName());
            throw new GitHubIntegrationException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "GitHub API is currently unreachable. Check backend network connectivity."
            );
        }
    }

    private boolean isTimeout(Throwable ex) {
        Throwable cursor = ex;
        while (cursor != null) {
            if (cursor instanceof SocketTimeoutException || cursor instanceof HttpTimeoutException) {
                return true;
            }
            cursor = cursor.getCause();
        }
        return false;
    }

    private GitHubRepoDto toRepoDto(JsonNode r) {
        return new GitHubRepoDto(
            r.path("id").asLong(),
            r.path("name").asText(""),
            r.path("full_name").asText(""),
            r.path("owner").path("login").asText(""),
            r.path("description").asText(null),
            r.path("private").asBoolean(false),
            r.path("default_branch").asText("main"),
            r.path("language").asText(null),
            r.path("html_url").asText(null),
            r.path("updated_at").asText(null)
        );
    }

    private String normalizeBaseUrl(String raw) {
        String trimmed = raw != null ? raw.trim() : "";
        return trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
    }

    private String encodeSegment(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private String encodePathSegments(String path) {
        String[] parts = path.split("/");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) sb.append("/");
            sb.append(encodeSegment(parts[i]));
        }
        return sb.toString();
    }

    private String encodeQuery(String q) {
        return URLEncoder.encode(q, StandardCharsets.UTF_8);
    }
}
