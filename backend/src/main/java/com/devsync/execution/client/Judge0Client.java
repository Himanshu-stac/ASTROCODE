package com.devsync.execution.client;

import com.devsync.common.config.AppProperties;
import com.devsync.execution.exception.Judge0TimeoutException;
import com.devsync.execution.exception.Judge0UnavailableException;
import com.fasterxml.jackson.databind.JsonNode;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Component
public class Judge0Client {

    private static final Logger log = LoggerFactory.getLogger(Judge0Client.class);

    public record Judge0Result(
        String token,
        Integer statusId,
        String statusDescription,
        String stdout,
        String stderr,
        String compileOutput,
        String executionTime,
        Integer memoryUsageKb,
        boolean timedOut
    ) {}

    private final AppProperties appProperties;
    private final RestClient.Builder restClientBuilder;

    public Judge0Client(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        this.appProperties = appProperties;
        this.restClientBuilder = restClientBuilder;
    }

    public Judge0Result submitAndAwait(int languageId, String sourceCode, String stdin) {
        AppProperties.Judge0 cfg = appProperties.getJudge0();
        String baseUrl = normalizeBaseUrl(cfg.getApiUrl());
        if (baseUrl.isBlank()) {
            throw new Judge0UnavailableException("Judge0 API URL is not configured");
        }
        if (baseUrl.contains("rapidapi.com") && (cfg.getApiKey() == null || cfg.getApiKey().isBlank())) {
            throw new Judge0UnavailableException(
                "Judge0 RapidAPI key is not configured. Set JUDGE0_API_KEY or configure a self-hosted JUDGE0_API_URL."
            );
        }

        RestClient client = buildClient(baseUrl, cfg);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("language_id", languageId);
        body.put("source_code", encodeBase64(sourceCode));
        body.put("stdin", encodeBase64(stdin != null ? stdin : ""));
        body.put("cpu_time_limit", cfg.getCpuTimeLimitSeconds());
        body.put("wall_time_limit", cfg.getWallTimeLimitSeconds());
        body.put("memory_limit", cfg.getMemoryLimitKb());

        String token;
        try {
            JsonNode submission = client.post()
                .uri("/submissions?base64_encoded=true&wait=false")
                .headers(headers -> applyAuthHeaders(headers, baseUrl, cfg))
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

            token = submission != null ? submission.path("token").asText("") : "";
            if (token.isBlank()) {
                throw new Judge0UnavailableException("Judge0 did not return a submission token");
            }
        } catch (RestClientResponseException ex) {
            log.warn("Judge0 submission rejected with HTTP status {}", ex.getStatusCode().value());
            throw new Judge0UnavailableException(
                "Judge0 execution service returned HTTP " + ex.getStatusCode().value(),
                ex
            );
        } catch (RestClientException ex) {
            if (isTimeoutException(ex)) {
                throw new Judge0TimeoutException("Timed out connecting to Judge0 execution service", ex);
            }
            throw new Judge0UnavailableException("Judge0 execution service is unreachable", ex);
        }

        long deadlineNanos = System.nanoTime() + cfg.getRequestTimeoutMs() * 1_000_000L;
        int pollIntervalMs = Math.max(50, cfg.getPollIntervalMs());

        while (true) {
            JsonNode result;
            try {
                result = client.get()
                    .uri(
                        "/submissions/{token}?base64_encoded=true&fields=token,stdout,stderr,compile_output,message,time,memory,status",
                        token
                    )
                    .headers(headers -> applyAuthHeaders(headers, baseUrl, cfg))
                    .retrieve()
                    .body(JsonNode.class);
            } catch (RestClientResponseException ex) {
                log.warn("Judge0 poll rejected with HTTP status {}", ex.getStatusCode().value());
                throw new Judge0UnavailableException(
                    "Judge0 execution service returned HTTP " + ex.getStatusCode().value(),
                    ex
                );
            } catch (RestClientException ex) {
                if (isTimeoutException(ex)) {
                    throw new Judge0TimeoutException("Timed out waiting for Judge0 execution result", ex);
                }
                throw new Judge0UnavailableException("Lost connection to Judge0 while polling result", ex);
            }

            if (result != null) {
                int statusId = result.path("status").path("id").asInt(0);
                // Status 1 = In Queue, Status 2 = Processing
                if (statusId >= 3) {
                    String statusDesc = result.path("status").path("description").asText("Completed");
                    String stdout = decodeBase64Nullable(result.get("stdout"));
                    String stderr = decodeBase64Nullable(result.get("stderr"));
                    String compileOutput = decodeBase64Nullable(result.get("compile_output"));
                    String message = decodeBase64Nullable(result.get("message"));

                    if ((stderr == null || stderr.isBlank()) && message != null && !message.isBlank()) {
                        stderr = message;
                    }

                    String time = result.hasNonNull("time") ? result.get("time").asText() : null;
                    Integer memory = result.hasNonNull("memory") ? result.get("memory").asInt() : null;
                    boolean timedOut = statusId == 5 || statusDesc.toLowerCase().contains("time limit");

                    return new Judge0Result(
                        token,
                        statusId,
                        statusDesc,
                        stdout,
                        stderr,
                        compileOutput,
                        time,
                        memory,
                        timedOut
                    );
                }
            }

            if (System.nanoTime() >= deadlineNanos) {
                throw new Judge0TimeoutException(
                    "Execution timed out after " + cfg.getRequestTimeoutMs() + " ms waiting for Judge0"
                );
            }

            try {
                Thread.sleep(pollIntervalMs);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new Judge0TimeoutException("Execution polling interrupted", ex);
            }
        }
    }

    private RestClient buildClient(String baseUrl, AppProperties.Judge0 cfg) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Math.max(500, cfg.getConnectTimeoutMs()));
        factory.setReadTimeout(Math.max(1000, cfg.getRequestTimeoutMs()));
        return restClientBuilder.clone()
            .baseUrl(baseUrl)
            .requestFactory(factory)
            .build();
    }

    private static void applyAuthHeaders(HttpHeaders headers, String baseUrl, AppProperties.Judge0 cfg) {
        if (cfg.getApiKey() != null && !cfg.getApiKey().isBlank()) {
            headers.set("X-RapidAPI-Key", cfg.getApiKey().trim());
            String host = (cfg.getApiHost() != null && !cfg.getApiHost().isBlank())
                ? cfg.getApiHost().trim()
                : extractHost(baseUrl);
            if (!host.isBlank()) {
                headers.set("X-RapidAPI-Host", host);
            }
        }
        if (cfg.getAuthToken() != null && !cfg.getAuthToken().isBlank()) {
            headers.set("X-Auth-Token", cfg.getAuthToken().trim());
        }
    }

    private static String normalizeBaseUrl(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }

    private static String extractHost(String baseUrl) {
        try {
            String host = URI.create(baseUrl).getHost();
            return host != null ? host : "";
        } catch (IllegalArgumentException ex) {
            return "";
        }
    }

    private static boolean isTimeoutException(Throwable ex) {
        Throwable curr = ex;
        while (curr != null) {
            if (curr instanceof SocketTimeoutException) {
                return true;
            }
            curr = curr.getCause();
        }
        return false;
    }

    private static String encodeBase64(String raw) {
        return Base64.getEncoder().encodeToString((raw != null ? raw : "").getBytes(StandardCharsets.UTF_8));
    }

    private static String decodeBase64Nullable(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        String value = node.asText();
        if (value == null || value.isEmpty()) {
            return "";
        }
        try {
            byte[] decoded = Base64.getMimeDecoder().decode(value.trim());
            return new String(decoded, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException ex) {
            return value;
        }
    }
}
