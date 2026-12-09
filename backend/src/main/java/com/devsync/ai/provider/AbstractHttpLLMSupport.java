package com.devsync.ai.provider;

import com.devsync.ai.exception.AiProviderTimeoutException;
import com.devsync.ai.exception.AiProviderUnavailableException;
import com.devsync.common.config.AppProperties;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

public abstract class AbstractHttpLLMSupport implements LLMProvider {

    private static final Logger log = LoggerFactory.getLogger(AbstractHttpLLMSupport.class);

    protected final AppProperties appProperties;
    private final RestClient.Builder restClientBuilder;

    protected AbstractHttpLLMSupport(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        this.appProperties = appProperties;
        this.restClientBuilder = restClientBuilder;
    }

    protected RestClient createClient() {
        AppProperties.Ai cfg = appProperties.getAi();
        return createClient(Math.max(500, cfg.getConnectTimeoutMs()), Math.max(1000, cfg.getRequestTimeoutMs()));
    }

    protected RestClient createClient(int connectTimeoutMs, int readTimeoutMs) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Math.max(500, connectTimeoutMs));
        factory.setReadTimeout(Math.max(1000, readTimeoutMs));
        return restClientBuilder.requestFactory(factory).build();
    }

    protected String requireConfiguredApiKey(String providerLabel) {
        String key = appProperties.getAi().getApiKey();
        if (key == null || key.isBlank()) {
            throw new AiProviderUnavailableException(
                providerLabel + " API key is not configured. Set AI_API_KEY on the backend or use AI_PROVIDER=mock."
            );
        }
        return key.trim();
    }

    protected String resolveModel() {
        String configured = appProperties.getAi().getModel();
        return configured != null && !configured.isBlank() ? configured.trim() : getDefaultModel();
    }

    protected String normalizeUrl(String configuredUrl, String fallbackUrl) {
        String raw = configuredUrl != null && !configuredUrl.isBlank() ? configuredUrl.trim() : fallbackUrl;
        return raw.endsWith("/") ? raw.substring(0, raw.length() - 1) : raw;
    }

    protected int boundedMaxOutputTokens() {
        int configured = appProperties.getAi().getMaxOutputTokens();
        return Math.max(128, Math.min(4096, configured));
    }

    protected boolean isTransientHttpStatus(int status) {
        return status == 429 || status == 502 || status == 503;
    }

    protected long parseRetryAfterMs(HttpHeaders headers) {
        if (headers == null) {
            return -1L;
        }
        String raw = headers.getFirst(HttpHeaders.RETRY_AFTER);
        if (raw == null || raw.isBlank()) {
            return -1L;
        }
        String trimmed = raw.trim();
        try {
            long seconds = Long.parseLong(trimmed);
            return Math.max(0L, seconds * 1000L);
        } catch (NumberFormatException ignored) {
            try {
                ZonedDateTime target = ZonedDateTime.parse(trimmed, DateTimeFormatter.RFC_1123_DATE_TIME);
                long millis = ChronoUnit.MILLIS.between(ZonedDateTime.now(), target);
                return Math.max(0L, millis);
            } catch (Exception ignoredDate) {
                return -1L;
            }
        }
    }

    protected long computeBackoffDelayMs(int attemptIndex, long retryAfterMs) {
        AppProperties.Ai cfg = appProperties.getAi();
        long base = Math.max(50L, cfg.getRetryBaseDelayMs());
        long max = Math.max(base, Math.min(15_000L, cfg.getRetryMaxDelayMs()));
        if (retryAfterMs > 0L) {
            return Math.min(max, Math.max(base, retryAfterMs));
        }
        long exp = base * (1L << Math.min(attemptIndex, 5));
        double jitterFactor = 0.75 + (ThreadLocalRandom.current().nextDouble() * 0.5);
        long withJitter = Math.round(exp * jitterFactor);
        return Math.min(max, Math.max(base, withJitter));
    }

    protected void pauseForRetry(long delayMs) {
        if (delayMs <= 0L) {
            return;
        }
        try {
            Thread.sleep(delayMs);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new AiProviderUnavailableException("AI request interrupted while waiting to retry.");
        }
    }

    protected <T> T executeSafely(String providerLabel, Supplier<T> call) {
        try {
            return call.get();
        } catch (AiProviderUnavailableException | AiProviderTimeoutException ex) {
            throw ex;
        } catch (RestClientResponseException ex) {
            throw translateHttpException(providerLabel, ex);
        } catch (ResourceAccessException ex) {
            if (isTimeoutCause(ex)) {
                throw new AiProviderTimeoutException(
                    providerLabel + " request timed out after " + appProperties.getAi().getRequestTimeoutMs() + " ms."
                );
            }
            log.warn("{} unreachable: {}", providerLabel, ex.getClass().getSimpleName());
            throw new AiProviderUnavailableException(
                providerLabel + " is currently unreachable. Check backend network connectivity or switch AI_PROVIDER=mock."
            );
        } catch (RestClientException ex) {
            if (isTimeoutCause(ex)) {
                throw new AiProviderTimeoutException(
                    providerLabel + " request timed out after " + appProperties.getAi().getRequestTimeoutMs() + " ms."
                );
            }
            log.warn("{} transport error: {}", providerLabel, ex.getClass().getSimpleName());
            throw new AiProviderUnavailableException(
                providerLabel + " could not process the request right now. Please try again later."
            );
        }
    }

    protected AiProviderUnavailableException translateHttpException(
        String providerLabel,
        RestClientResponseException ex
    ) {
        int code = ex.getStatusCode().value();
        log.warn("{} returned HTTP status {}", providerLabel, code);
        if (code == 401 || code == 403) {
            return new AiProviderUnavailableException(
                providerLabel + " rejected the configured API credentials (HTTP " + code
                    + "). Verify AI_API_KEY on the backend."
            );
        }
        if (code == 429) {
            long retryMs = parseRetryAfterMs(ex.getResponseHeaders());
            int retrySec = retryMs > 0L ? (int) Math.max(1L, (retryMs + 999L) / 1000L) : 15;
            return new AiProviderUnavailableException(
                "AI assistant is temporarily rate-limited on the free tier. Please retry in " + retrySec + " seconds.",
                retrySec,
                true
            );
        }
        if (code == 504) {
            throw new AiProviderTimeoutException(providerLabel + " timed out waiting for a completion.");
        }
        if (code == 503 || code == 502) {
            return new AiProviderUnavailableException(
                "AI service is temporarily overloaded right now. Please retry shortly.",
                10,
                false
            );
        }
        return new AiProviderUnavailableException(
            providerLabel + " failed to complete the request (HTTP " + code + ")."
        );
    }

    protected boolean isTimeoutCause(Throwable ex) {
        Throwable cursor = ex;
        while (cursor != null) {
            if (cursor instanceof SocketTimeoutException || cursor instanceof HttpTimeoutException) {
                return true;
            }
            cursor = cursor.getCause();
        }
        return false;
    }
}
