package com.devsync.execution.client;

import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.BadRequestException;
import com.devsync.execution.dto.ExecutionProviderResult;
import com.devsync.execution.exception.ExecutionTimeoutException;
import com.devsync.execution.exception.ExecutionUnavailableException;
import com.fasterxml.jackson.databind.JsonNode;
import java.net.SocketTimeoutException;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

@Component
public class OnlineCompilerClient {

    private static final Logger log = LoggerFactory.getLogger(OnlineCompilerClient.class);

    private final AppProperties appProperties;
    private final RestClient.Builder restClientBuilder;

    public OnlineCompilerClient(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        this.appProperties = appProperties;
        this.restClientBuilder = restClientBuilder;
    }

    public ExecutionProviderResult execute(String normalizedLanguage, String sourceCode, String stdin) {
        AppProperties.OnlineCompiler cfg = appProperties.getOnlineCompiler();
        String baseUrl = normalizeBaseUrl(cfg.getApiUrl());
        if (baseUrl.isBlank()) {
            throw new ExecutionUnavailableException("Code execution service is temporarily unavailable.");
        }
        if (cfg.getApiKey() == null || cfg.getApiKey().isBlank()) {
            throw new ExecutionUnavailableException(
                "OnlineCompiler.io API key is not configured. Set ONLINECOMPILER_API_KEY."
            );
        }

        String compilerId = resolveCompilerId(normalizedLanguage, cfg);
        RestClient client = buildClient(baseUrl, cfg);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("compiler", compilerId);
        body.put("code", sourceCode);
        body.put("input", stdin != null ? stdin : "");

        JsonNode result;
        try {
            result = client.post()
                .uri("/api/run-code-sync/")
                .header("Authorization", cfg.getApiKey().trim())
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JsonNode.class);
        } catch (RestClientResponseException ex) {
            int code = ex.getStatusCode().value();
            log.warn("OnlineCompiler.io rejected request with HTTP status {}", code);
            if (code == 401 || code == 403) {
                throw new ExecutionUnavailableException(
                    "Code execution service authentication failed. Verify ONLINECOMPILER_API_KEY.",
                    ex
                );
            }
            if (code == 408 || code == 504) {
                throw new ExecutionTimeoutException("Timed out waiting for OnlineCompiler.io execution result", ex);
            }
            throw new ExecutionUnavailableException("Code execution service is temporarily unavailable.", ex);
        } catch (RestClientException ex) {
            if (isTimeoutException(ex)) {
                throw new ExecutionTimeoutException("Timed out waiting for OnlineCompiler.io execution result", ex);
            }
            log.warn("OnlineCompiler.io connection failure: {}", ex.getMessage());
            throw new ExecutionUnavailableException("Code execution service is temporarily unavailable.", ex);
        }

        if (result == null || !result.isObject()) {
            throw new ExecutionUnavailableException("Code execution service returned an invalid response.");
        }

        String stdout = result.hasNonNull("output") ? result.get("output").asText("") : "";
        String errorText = result.hasNonNull("error") ? result.get("error").asText("") : "";
        String rawStatus = result.hasNonNull("status") ? result.get("status").asText("") : "";
        Integer exitCode = result.hasNonNull("exit_code") ? result.get("exit_code").asInt() : null;
        String signal = result.hasNonNull("signal") ? result.get("signal").asText("") : "";
        String time = result.hasNonNull("time") ? result.get("time").asText() : null;
        Integer memoryKb = parseMemoryKb(result.get("memory"));

        String lowerStatus = rawStatus.toLowerCase(Locale.ROOT);
        String lowerError = errorText.toLowerCase(Locale.ROOT);
        boolean timedOut = lowerStatus.contains("time")
            || lowerError.contains("time limit")
            || "sigxcpu".equalsIgnoreCase(signal);

        int statusId;
        String statusDescription;
        String stderr = null;
        String compileOutput = null;

        if (timedOut) {
            statusId = 5;
            statusDescription = "Time Limit Exceeded";
            stderr = !errorText.isBlank() ? errorText : "Execution timed out in sandbox";
        } else if (exitCode != null && exitCode == 0 && !lowerStatus.contains("error")) {
            statusId = 3;
            statusDescription = "Accepted";
            if (!errorText.isBlank()) {
                stderr = errorText;
            }
        } else if (isCompilationError(lowerStatus, lowerError)) {
            statusId = 6;
            statusDescription = "Compilation Error";
            compileOutput = errorText;
        } else {
            statusId = 11;
            statusDescription = !rawStatus.isBlank() && !"error".equalsIgnoreCase(rawStatus)
                ? rawStatus
                : (exitCode != null ? "Runtime Error (exit " + exitCode + ")" : "Runtime Error");
            stderr = errorText;
        }

        return new ExecutionProviderResult(
            null,
            statusId,
            statusDescription,
            stdout,
            stderr,
            compileOutput,
            time,
            memoryKb,
            exitCode,
            timedOut
        );
    }

    private static boolean isCompilationError(String lowerStatus, String lowerError) {
        if (lowerStatus.contains("compile") || lowerStatus.contains("syntax")) {
            return true;
        }
        if (lowerError.contains("syntaxerror:") || lowerError.contains("indentationerror:")) {
            return true;
        }
        return lowerError.contains("error:")
            && (lowerError.contains(".java:") || lowerError.contains(".c:") || lowerError.contains(".cpp:"));
    }

    private static String resolveCompilerId(String normalizedLanguage, AppProperties.OnlineCompiler cfg) {
        return switch (normalizedLanguage) {
            case "java" -> cfg.getJavaCompiler();
            case "python" -> cfg.getPythonCompiler();
            case "c" -> cfg.getCCompiler();
            case "cpp" -> cfg.getCppCompiler();
            default -> throw new BadRequestException("Unsupported execution language: " + normalizedLanguage);
        };
    }

    private RestClient buildClient(String baseUrl, AppProperties.OnlineCompiler cfg) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Math.max(500, cfg.getConnectTimeoutMs()));
        factory.setReadTimeout(Math.max(1000, cfg.getRequestTimeoutMs()));
        return restClientBuilder.clone()
            .baseUrl(baseUrl)
            .requestFactory(factory)
            .build();
    }

    private static String normalizeBaseUrl(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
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

    private static Integer parseMemoryKb(JsonNode node) {
        if (node == null || node.isNull()) return null;
        if (node.isNumber()) return node.asInt();
        String text = node.asText("").replaceAll("[^0-9]", "");
        if (text.isEmpty()) return null;
        try {
            return Integer.parseInt(text);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
