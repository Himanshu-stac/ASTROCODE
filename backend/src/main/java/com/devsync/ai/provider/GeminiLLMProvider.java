package com.devsync.ai.provider;

import com.devsync.ai.exception.AiProviderTimeoutException;
import com.devsync.ai.exception.AiProviderUnavailableException;
import com.devsync.ai.service.AiCircuitBreakerRegistry;
import com.devsync.ai.service.AiMetricsRegistry;
import com.devsync.common.config.AppProperties;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * Resilient Google Gemini provider preserving gemini-3.5-flash-lite as primary model,
 * bounded exponential backoff with jitter + Retry-After support, circuit breaker integration,
 * and free-tier-verified fallback model routing.
 */
@Component
public class GeminiLLMProvider extends AbstractHttpLLMSupport {

    private static final Logger log = LoggerFactory.getLogger(GeminiLLMProvider.class);
    private static final String DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
    private static final String PRIMARY_DEFAULT_MODEL = "gemini-3.5-flash-lite";
    private static final long MODEL_CATALOG_TTL_MS = 300_000L;

    private record CachedCatalog(long fetchedAtMs, Set<String> availableGenerateModels) {}

    private final AiCircuitBreakerRegistry circuitBreakerRegistry;
    private final AiMetricsRegistry metricsRegistry;
    private final ConcurrentHashMap<String, CachedCatalog> catalogCache = new ConcurrentHashMap<>();

    public GeminiLLMProvider(
        AppProperties appProperties,
        RestClient.Builder restClientBuilder,
        AiCircuitBreakerRegistry circuitBreakerRegistry,
        AiMetricsRegistry metricsRegistry
    ) {
        super(appProperties, restClientBuilder);
        this.circuitBreakerRegistry = circuitBreakerRegistry;
        this.metricsRegistry = metricsRegistry;
    }

    @Override
    public String getName() {
        return "gemini";
    }

    @Override
    public String getDefaultModel() {
        return PRIMARY_DEFAULT_MODEL;
    }

    public void clearModelCatalogCache() {
        catalogCache.clear();
    }

    @Override
    public LLMResponse generate(LLMRequest request) {
        String apiKey = requireConfiguredApiKey("Gemini");
        String baseUrl = normalizeUrl(appProperties.getAi().getApiUrl(), DEFAULT_BASE_URL);
        boolean explicitSingleEndpoint = baseUrl.contains(":generateContent");

        String primaryModel = resolveModel();
        List<String> candidates = buildCandidateModels(primaryModel, explicitSingleEndpoint);

        Map<String, Object> body = buildRequestBody(request);
        RestClient client = createClient();

        int maxRetries = Math.max(0, Math.min(3, appProperties.getAi().getMaxRetries()));
        int totalRetryCount = 0;
        int attemptedModels = 0;
        RuntimeException lastError = null;
        int maxOpenCooldownSeconds = 0;

        for (int candidateIdx = 0; candidateIdx < candidates.size(); candidateIdx++) {
            String model = candidates.get(candidateIdx);
            boolean isFallback = candidateIdx > 0;

            if (isFallback) {
                if (!verifyFallbackAvailability(baseUrl, apiKey, model)) {
                    log.info("Skipping unavailable or non-generateContent Gemini fallback model {}", model);
                    continue;
                }
                metricsRegistry.recordFallback();
            }

            String cbKey = "gemini:" + model;
            if (!circuitBreakerRegistry.allowRequest(cbKey)) {
                metricsRegistry.recordCircuitBreakerRejection();
                maxOpenCooldownSeconds = Math.max(
                    maxOpenCooldownSeconds,
                    circuitBreakerRegistry.getRemainingCooldownSeconds(cbKey)
                );
                log.warn("Circuit breaker OPEN for Gemini model {}; skipping candidate", model);
                continue;
            }

            attemptedModels++;
            String endpoint = explicitSingleEndpoint
                ? baseUrl
                : baseUrl + "/models/" + model + ":generateContent";

            for (int attempt = 0; attempt <= maxRetries; attempt++) {
                long start = System.currentTimeMillis();
                try {
                    JsonNode response = client.post()
                        .uri(endpoint)
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("x-goog-api-key", apiKey)
                        .body(body)
                        .retrieve()
                        .body(JsonNode.class);
                    long latencyMs = System.currentTimeMillis() - start;

                    String reply = response != null
                        ? response.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("")
                        : "";
                    if (reply.isBlank()) {
                        circuitBreakerRegistry.recordTransientFailure(cbKey);
                        lastError = new AiProviderUnavailableException("Gemini returned an empty response payload.");
                        break;
                    }

                    circuitBreakerRegistry.recordSuccess(cbKey);
                    JsonNode usage = response.path("usageMetadata");
                    Integer promptTokens = usage.hasNonNull("promptTokenCount")
                        ? usage.get("promptTokenCount").asInt()
                        : null;
                    Integer completionTokens = usage.hasNonNull("candidatesTokenCount")
                        ? usage.get("candidatesTokenCount").asInt()
                        : null;
                    Integer totalTokens = usage.hasNonNull("totalTokenCount")
                        ? usage.get("totalTokenCount").asInt()
                        : null;

                    return new LLMResponse(
                        reply.trim(),
                        getName(),
                        model,
                        latencyMs,
                        promptTokens,
                        completionTokens,
                        totalTokens,
                        isFallback,
                        totalRetryCount
                    );
                } catch (RestClientResponseException ex) {
                    int code = ex.getStatusCode().value();
                    log.warn("Gemini model {} returned HTTP {} (attempt {}/{})", model, code, attempt + 1, maxRetries + 1);

                    // Non-retryable credential or client payload errors fail fast
                    if (code == 400 || code == 401 || code == 403 || code == 404) {
                        throw translateHttpException("Gemini", ex);
                    }

                    if (code == 504) {
                        circuitBreakerRegistry.recordTransientFailure(cbKey);
                        lastError = new AiProviderTimeoutException("Gemini timed out waiting for a completion.");
                        break;
                    }

                    if (isTransientHttpStatus(code) && attempt < maxRetries) {
                        long retryAfterMs = parseRetryAfterMs(ex.getResponseHeaders());
                        long delayMs = computeBackoffDelayMs(attempt, retryAfterMs);
                        totalRetryCount++;
                        metricsRegistry.recordRetry(cbKey);
                        pauseForRetry(delayMs);
                        continue;
                    }

                    circuitBreakerRegistry.recordTransientFailure(cbKey);
                    lastError = translateHttpException("Gemini", ex);
                    break;
                } catch (ResourceAccessException ex) {
                    if (isTimeoutCause(ex)) {
                        circuitBreakerRegistry.recordTransientFailure(cbKey);
                        lastError = new AiProviderTimeoutException(
                            "Gemini request timed out after " + appProperties.getAi().getRequestTimeoutMs() + " ms."
                        );
                        break;
                    }
                    if (attempt < maxRetries) {
                        long delayMs = computeBackoffDelayMs(attempt, -1L);
                        totalRetryCount++;
                        metricsRegistry.recordRetry(cbKey);
                        pauseForRetry(delayMs);
                        continue;
                    }
                    circuitBreakerRegistry.recordTransientFailure(cbKey);
                    lastError = new AiProviderUnavailableException(
                        "AI service is temporarily unreachable. Please try again shortly.",
                        10,
                        false
                    );
                    break;
                } catch (RestClientException ex) {
                    if (isTimeoutCause(ex)) {
                        circuitBreakerRegistry.recordTransientFailure(cbKey);
                        lastError = new AiProviderTimeoutException(
                            "Gemini request timed out after " + appProperties.getAi().getRequestTimeoutMs() + " ms."
                        );
                        break;
                    }
                    circuitBreakerRegistry.recordTransientFailure(cbKey);
                    lastError = new AiProviderUnavailableException(
                        "AI assistant encountered a temporary transport issue. Please retry shortly."
                    );
                    break;
                }
            }
        }

        if (attemptedModels == 0 && maxOpenCooldownSeconds > 0) {
            throw new AiProviderUnavailableException(
                "AI assistant is temporarily cooling down after repeated service interruptions. Please retry in "
                    + maxOpenCooldownSeconds + " seconds.",
                maxOpenCooldownSeconds,
                false
            );
        }

        if (lastError != null) {
            throw lastError;
        }
        throw new AiProviderUnavailableException("AI assistant could not generate a response right now. Please retry.");
    }

    private List<String> buildCandidateModels(String primaryModel, boolean explicitSingleEndpoint) {
        List<String> candidates = new ArrayList<>();
        candidates.add(primaryModel);
        if (explicitSingleEndpoint) {
            return candidates;
        }

        Set<String> freeTierAllowed = parseCsvSet(appProperties.getAi().getFreeTierModels());
        List<String> configuredFallbacks = parseCsvList(appProperties.getAi().getFallbackModels());

        for (String fallback : configuredFallbacks) {
            if (fallback.equalsIgnoreCase(primaryModel) || containsIgnoreCase(candidates, fallback)) {
                continue;
            }
            if (!freeTierAllowed.isEmpty() && !freeTierAllowed.contains(fallback.toLowerCase(Locale.ROOT))) {
                log.info("Excluding configured Gemini fallback model {} because it is not in the verified free-tier list", fallback);
                continue;
            }
            candidates.add(fallback);
        }
        return candidates;
    }

    private boolean verifyFallbackAvailability(String baseUrl, String apiKey, String candidateModel) {
        if (!appProperties.getAi().isVerifyFallbackModels()) {
            return true;
        }
        Set<String> freeTierAllowed = parseCsvSet(appProperties.getAi().getFreeTierModels());
        if (!freeTierAllowed.isEmpty() && !freeTierAllowed.contains(candidateModel.toLowerCase(Locale.ROOT))) {
            return false;
        }

        CachedCatalog cached = catalogCache.get(baseUrl);
        long now = System.currentTimeMillis();
        if (cached != null && (now - cached.fetchedAtMs()) < MODEL_CATALOG_TTL_MS) {
            return cached.availableGenerateModels().contains(candidateModel.toLowerCase(Locale.ROOT));
        }

        try {
            RestClient catalogClient = createClient(
                Math.min(3000, Math.max(500, appProperties.getAi().getConnectTimeoutMs())),
                Math.min(5000, Math.max(1000, appProperties.getAi().getRequestTimeoutMs()))
            );
            JsonNode payload = catalogClient.get()
                .uri(baseUrl + "/models?pageSize=100")
                .header("x-goog-api-key", apiKey)
                .retrieve()
                .body(JsonNode.class);

            JsonNode modelsArray = payload != null ? payload.path("models") : null;
            if (modelsArray == null || !modelsArray.isArray() || modelsArray.isEmpty()) {
                return true;
            }

            Set<String> available = new LinkedHashSet<>();
            for (JsonNode entry : modelsArray) {
                String rawName = entry.path("name").asText("");
                String shortName = rawName.startsWith("models/") ? rawName.substring("models/".length()) : rawName;
                boolean supportsGenerate = false;
                JsonNode methods = entry.path("supportedGenerationMethods");
                if (methods.isArray()) {
                    for (JsonNode method : methods) {
                        if ("generateContent".equalsIgnoreCase(method.asText(""))) {
                            supportsGenerate = true;
                            break;
                        }
                    }
                }
                if (supportsGenerate && !shortName.isBlank()) {
                    available.add(shortName.toLowerCase(Locale.ROOT));
                }
            }
            if (!available.isEmpty()) {
                catalogCache.put(baseUrl, new CachedCatalog(now, Set.copyOf(available)));
                return available.contains(candidateModel.toLowerCase(Locale.ROOT));
            }
        } catch (Exception ex) {
            // If a mock stub or proxy does not expose /models, degrade safely to the configured free-tier allowlist.
            log.debug("Gemini /models verification skipped ({}): using configured free-tier allowlist", ex.getClass().getSimpleName());
        }
        return true;
    }

    private Map<String, Object> buildRequestBody(LLMRequest request) {
        List<Map<String, Object>> contents = new ArrayList<>();
        if (request.history() != null) {
            for (LLMRequest.ConversationTurn turn : request.history()) {
                String role = "ASSISTANT".equalsIgnoreCase(turn.role()) ? "model" : "user";
                contents.add(Map.of("role", role, "parts", List.of(Map.of("text", turn.content()))));
            }
        }
        contents.add(Map.of(
            "role", "user",
            "parts", List.of(Map.of("text", PromptBuilder.buildUserPrompt(request)))
        ));

        Map<String, Object> generationConfig = new LinkedHashMap<>();
        generationConfig.put("temperature", 0.2);
        generationConfig.put("maxOutputTokens", boundedMaxOutputTokens());

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("systemInstruction", Map.of("parts", List.of(Map.of("text", PromptBuilder.systemInstruction()))));
        body.put("contents", contents);
        body.put("generationConfig", generationConfig);
        return body;
    }

    private List<String> parseCsvList(String csv) {
        if (csv == null || csv.isBlank()) {
            return List.of();
        }
        return Arrays.stream(csv.split(","))
            .map(String::trim)
            .filter(s -> !s.isBlank())
            .toList();
    }

    private Set<String> parseCsvSet(String csv) {
        return new LinkedHashSet<>(
            parseCsvList(csv).stream()
                .map(s -> s.toLowerCase(Locale.ROOT))
                .toList()
        );
    }

    private boolean containsIgnoreCase(List<String> list, String value) {
        return list.stream().anyMatch(item -> item.equalsIgnoreCase(value));
    }
}
